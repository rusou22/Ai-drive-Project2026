import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { createAiRouter } from '../src/apps/ai/aiRouter';
import type { AiDependencies, AiDiagnostic } from '../src/apps/ai/aiTypes';

async function serve(deps: AiDependencies, run: (url: string) => Promise<void>) {
  const app = express();
  app.use('/api/ai', createAiRouter(deps));
  app.use(express.urlencoded({ extended: true }));
  app.get('/existing', (_req, res) => res.send('existing route'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

test('unset/false/typo gate both APIs before parsing and never call history', async () => {
  const previous = process.env.AI_DEMO_ENABLED;
  let calls = 0;
  try {
    for (const value of [undefined, 'false', 'TRUE', '1', ' true ']) {
      if (value === undefined) delete process.env.AI_DEMO_ENABLED;
      else process.env.AI_DEMO_ENABLED = value;
      await serve({ listHistory: async () => { calls++; return []; } }, async (url) => {
        for (const [path, options] of [
          ['/history', {}],
          ['/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken' }],
          ['/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'x'.repeat(17_000) }],
        ] as [string, RequestInit][]) {
          const response = await fetch(url + '/api/ai' + path, options);
          assert.equal(response.status, 503);
          const body = await response.json();
          assert.equal(body.error.code, 'DEMO_DISABLED');
          assert.equal(response.headers.get('cache-control'), 'no-store');
          assert.equal(body.requestId, response.headers.get('x-request-id'));
        }
        assert.equal((await fetch(url + '/existing')).status, 200);
      });
    }
    assert.equal(calls, 0);
  } finally {
    if (previous === undefined) delete process.env.AI_DEMO_ENABLED;
    else process.env.AI_DEMO_ENABLED = previous;
  }
});

test('empty and populated histories keep the public DTO', async () => {
  const item = { id: 3, prompt: '合成質問', response: '合成回答', createdAt: '2026-11-11T00:00:00.000Z' };
  for (const items of [[], [item]]) {
    await serve({ isDemoEnabled: () => true, listHistory: async () => items }, async (url) => {
      const response = await fetch(url + '/api/ai/history');
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { success: true, items });
    });
  }
});

test('DB rejection is not an empty success and raw errors never reach response/log', async () => {
  const logs: AiDiagnostic[] = [];
  await serve({ isDemoEnabled: () => true, log: (entry) => logs.push(entry),
    listHistory: async () => { throw new Error('SENSITIVE_TEST_SENTINEL'); } }, async (url) => {
    const response = await fetch(url + '/api/ai/history');
    assert.equal(response.status, 500);
    const body = await response.json();
    assert.equal(body.error.code, 'DB_READ_FAILED');
    assert.equal(body.success, false);
    assert.equal('items' in body, false);
    assert.equal(JSON.stringify([body, logs]).includes('SENSITIVE_TEST_SENTINEL'), false);
    assert.deepEqual(logs, [{ requestId: body.requestId, stage: 'read', code: 'DB_READ_FAILED' }]);
  });
});

test('method/404 handling including HEAD never triggers a read', async () => {
  let calls = 0;
  await serve({ isDemoEnabled: () => true, listHistory: async () => { calls++; return []; } }, async (url) => {
    for (const [path, method, allow] of [['history', 'HEAD', 'GET'], ['history', 'POST', 'GET'], ['ask', 'GET', 'POST']]) {
      const response = await fetch(`${url}/api/ai/${path}`, { method });
      assert.equal(response.status, 405);
      assert.equal(response.headers.get('allow'), allow);
      await response.text();
    }
    const missing = await fetch(url + '/api/ai/missing');
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, 'NOT_FOUND');
    assert.equal(calls, 0);
  });
});

test('JSON syntax/size/media boundaries and pending ask never return success', async () => {
  await serve({ isDemoEnabled: () => true, listHistory: async () => [] }, async (url) => {
    const send = async (body: BodyInit, type = 'application/json', encoding?: string) => {
      const headers: Record<string, string> = { 'Content-Type': type };
      if (encoding) headers['Content-Encoding'] = encoding;
      const response = await fetch(url + '/api/ai/ask', { method: 'POST', headers, body });
      return { status: response.status, code: (await response.json()).error.code };
    };
    assert.deepEqual(await send('{broken'), { status: 400, code: 'INVALID_JSON' });
    assert.deepEqual(await send('{"prompt":"x"}', 'text/plain'), { status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' });
    assert.deepEqual(await send('{}', 'application/json; charset=utf-16'), { status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' });
    assert.deepEqual(await send(new Uint8Array(gzipSync('{}')), 'application/json', 'gzip'), { status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' });
    const exact = JSON.stringify({ prompt: 'x'.repeat(16_371) });
    assert.equal(Buffer.byteLength(exact), 16_384);
    assert.deepEqual(await send(exact), { status: 503, code: 'AI_NOT_CONFIGURED' });
    assert.deepEqual(await send(exact + ' '), { status: 413, code: 'PAYLOAD_TOO_LARGE' });
    assert.deepEqual(await send('{}'), { status: 503, code: 'AI_NOT_CONFIGURED' });
  });
});
