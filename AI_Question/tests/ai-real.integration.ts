// 明示指定でだけ実AIを1回呼ぶ。架空の質問を保存・再取得した後、その試験行だけ削除する。
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { pool } from '../../db';
import { loadAiLocalEnvironment } from '../src/apps/ai/aiConfig';
import { createAiRouter } from '../src/apps/ai/aiRouter';
import { createHistoryReader, createHistoryWriter } from '../src/apps/ai/aiModel';
import { createGeminiAnswer } from '../src/apps/ai/aiService';
import type { AiHistoryItem } from '../src/apps/ai/aiTypes';

let generationCalls = 0;
let providerStatus: number | undefined;
let appStatus: number | undefined;
let cleaned = 0;

async function main() {
  if (!process.argv.includes('--run-real')) throw new Error('REAL_TEST_REQUIRES_EXPLICIT_FLAG');
  loadAiLocalEnvironment();
  if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL) throw new Error('AI_NOT_CONFIGURED');
  const prompt = `動作確認です。「接続OK」とだけ回答してください。架空の試験ID: ${randomUUID()}`;
  const client = await pool.connect();
  const query = (text: string, values?: unknown[]) => {
    const config = { text, values, query_timeout: 6_000 };
    return client.query(config);
  };
  const app = express();
  app.use('/api/ai', createAiRouter({
    isDemoEnabled: () => true,
    listHistory: createHistoryReader(() => pool.connect()),
    saveHistory: createHistoryWriter(() => pool.connect()),
    generateAnswer: createGeminiAnswer({ fetch: async (input, init) => {
      generationCalls++;
      const response = await fetch(input, init);
      providerStatus = response.status;
      return response;
    } }),
    log: (entry) => console.log(JSON.stringify({ diagnostic: entry })),
  }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let before = 0;
  let item: AiHistoryItem | undefined;
  let elapsedMs = 0;
  try {
    await query("SET statement_timeout = '5s'");
    const target = (await query('SELECT current_database() AS name')).rows[0].name;
    assert.equal(target, 'neondb');
    before = Number((await query('SELECT count(*) AS count FROM public.ai_qa_logs')).rows[0].count);
    const started = Date.now();
    const response = await fetch(base + '/api/ai/ask', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt }), signal: AbortSignal.timeout(45_000) });
    appStatus = response.status;
    elapsedMs = Date.now() - started;
    const body = await response.json();
    assert.equal(response.status, 201);
    assert.equal(body.success, true);
    item = body.item;
    assert.ok(item && item.response.trim());
    assert.equal(item.prompt, prompt);
    assert.equal(generationCalls, 1);
    const row = (await query('SELECT id, prompt, response_text, created_at FROM public.ai_qa_logs WHERE id=$1', [item.id])).rows[0];
    assert.deepEqual({ id: row.id, prompt: row.prompt, response: row.response_text, createdAt: row.created_at.toISOString() }, item);
    const history = await fetch(base + '/api/ai/history');
    assert.equal(history.status, 200);
    assert.deepEqual((await history.json()).items.find((saved: AiHistoryItem) => saved.id === item!.id), item);
  } finally {
    // HTTPが終わるまで待ち、遅れて保存された場合も試験UUIDで対象を限定して片付ける。
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      cleaned = (await query('DELETE FROM public.ai_qa_logs WHERE prompt=$1', [prompt])).rowCount ?? 0;
      assert.ok(cleaned <= 1);
    } finally { client.release(true); }
  }
  assert.equal(cleaned, 1);
  const after = Number((await pool.query('SELECT count(*) AS count FROM public.ai_qa_logs')).rows[0].count);
  assert.equal(after, before);
  console.log(JSON.stringify({ test: 'real Gemini -> Express 201 -> DB -> history', passed: true,
    model: process.env.GEMINI_MODEL, generationCalls, providerStatus, appStatus, elapsedMs,
    answer: item!.response, savedId: item!.id, createdAt: item!.createdAt,
    syntheticRowsRemoved: cleaned, rowsBefore: before, rowsAfter: after }));
}

main().catch((error: unknown) => {
  const code = error instanceof Error && ['REAL_TEST_REQUIRES_EXPLICIT_FLAG', 'AI_NOT_CONFIGURED'].includes(error.message)
    ? error.message : 'REAL_AI_CHECK_FAILED';
  console.error(JSON.stringify({ code, generationCalls, providerStatus, appStatus, syntheticRowsRemoved: cleaned }));
  process.exitCode = 1;
}).finally(() => pool.end());
