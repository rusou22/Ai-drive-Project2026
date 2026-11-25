// 実DBへ合成データ1件をコミットし、再起動後に取得してから、その1件だけを削除する。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { pool } from '../../db';
import { MOCK_RESPONSE } from '../src/apps/ai/aiService';
import type { AiHistoryItem } from '../src/apps/ai/aiTypes';

async function withMock(run: (base: string) => Promise<void>) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'AI_Question/scripts/ai-local-mock.ts'], {
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', AI_DEMO_ENABLED: 'true' },
  });
  // SDK/DBの警告も生のまま再出力しない。
  child.stderr.on('data', () => {});
  try {
    const base = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('LOCAL_START_TIMEOUT')), 15_000);
      child.stdout.on('data', (chunk) => {
        const match = /LOCAL_MOCK_READY (http:\/\/127\.0\.0\.1:\d+)/.exec(String(chunk));
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
      child.once('error', () => { clearTimeout(timer); reject(new Error('LOCAL_START_FAILED')); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('LOCAL_EXITED')); });
    });
    await run(base);
  } finally {
    if (child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
}

async function main() {
  const client = await pool.connect();
  const query = (text: string, values?: unknown[]) => {
    const config = { text, values, query_timeout: 6_000 };
    return client.query(config);
  };
  const prompt = `STEP6合成 ${randomUUID()} <b>文字列</b> ' SQL記号`;
  let saved: AiHistoryItem | undefined;
  let before = 0;
  let cleanupCount = 0;
  try {
    await query("SET statement_timeout = '5s'");
    before = Number((await query('SELECT count(*) AS count FROM public.ai_qa_logs')).rows[0].count);
    await withMock(async (base) => {
      const post = (body: unknown) => fetch(base + '/api/ai/ask', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const blank = await post({ prompt: '　 \n\t ' });
      assert.equal(blank.status, 400);
      assert.equal((await blank.json()).error.code, 'INVALID_PROMPT');
      assert.equal(Number((await query('SELECT count(*) AS count FROM public.ai_qa_logs')).rows[0].count), before);
      const response = await post({ prompt: ` \n${prompt}　` });
      assert.equal(response.status, 201);
      const body = await response.json();
      assert.equal(body.success, true);
      saved = body.item;
      assert.ok(saved);
      assert.equal(saved.prompt, prompt);
      assert.equal(saved.response, MOCK_RESPONSE);
      assert.equal(new Date(saved.createdAt).toISOString(), saved.createdAt);
      const row = (await query(`SELECT id, prompt, response_text, created_at FROM public.ai_qa_logs WHERE id=$1`, [saved.id])).rows[0];
      assert.deepEqual({ id: row.id, prompt: row.prompt, response: row.response_text, createdAt: row.created_at.toISOString() }, saved);
      const history = await fetch(base + '/api/ai/history');
      assert.equal(history.status, 200);
      assert.deepEqual((await history.json()).items.find((item: AiHistoryItem) => item.id === saved!.id), saved);
    });
    await withMock(async (base) => {
      const history = await fetch(base + '/api/ai/history');
      assert.equal(history.status, 200);
      assert.deepEqual((await history.json()).items.find((item: AiHistoryItem) => item.id === saved!.id), saved);
    });
    assert.equal(Number((await query('SELECT count(*) AS count FROM public.ai_qa_logs')).rows[0].count), before + 1);
  } finally {
    try {
      // 返却IDが不明な通信失敗時も、この実行だけのUUIDと固定回答で対象を限定する。
      cleanupCount = (await query('DELETE FROM public.ai_qa_logs WHERE prompt=$1 AND response_text=$2', [prompt, MOCK_RESPONSE])).rowCount ?? 0;
      assert.ok(cleanupCount <= 1);
    } finally { client.release(true); }
  }
  assert.equal(cleanupCount, 1);
  const after = Number((await pool.query('SELECT count(*) AS count FROM public.ai_qa_logs')).rows[0].count);
  assert.equal(after, before);
  console.log(JSON.stringify({ test: 'local mock POST -> committed DB -> GET -> restart -> GET', passed: true,
    blankStatus: 400, successStatus: 201, rowsBefore: before, rowsAfter: after, syntheticRowsRemoved: cleanupCount,
    realAiCalled: false }));
}

main().catch(() => {
  console.error('Local mock integration check failed; inspect the test without printing secrets.');
  process.exitCode = 1;
}).finally(() => pool.end());
