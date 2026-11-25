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
    const exact = JSON.stringify({ prompt: 'x', padding: 'x'.repeat(16_357) });
    assert.equal(Buffer.byteLength(exact), 16_384);
    assert.deepEqual(await send(exact), { status: 503, code: 'AI_NOT_CONFIGURED' });
    assert.deepEqual(await send(exact + ' '), { status: 413, code: 'PAYLOAD_TOO_LARGE' });
    assert.deepEqual(await send('{}'), { status: 400, code: 'INVALID_PROMPT' });
  });
});

test('invalid prompts never generate or save, including Unicode and PostgreSQL boundaries', async () => {
  let generated = 0;
  let saved = 0;
  await serve({ isDemoEnabled: () => true, listHistory: async () => [],
    generateAnswer: async () => { generated++; return 'answer'; },
    saveHistory: async () => { saved++; throw new Error('must not save'); } }, async (url) => {
    const invalid = [{}, { prompt: null }, { prompt: 1 }, { prompt: [] }, [],
      { prompt: '' }, { prompt: ' \t\n　' }, { prompt: 'x'.repeat(2001) },
      { prompt: '😀'.repeat(2001) }, { prompt: '\0' }, { prompt: '\uD800' }, { prompt: '\uDC00' }];
    for (const body of invalid) {
      const response = await fetch(url + '/api/ai/ask', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, 'INVALID_PROMPT');
    }
    assert.equal(generated, 0);
    assert.equal(saved, 0);
  });
});

test('valid 1/2000 codepoints trim correctly and 201 uses the saved DTO', async () => {
  const calls: string[] = [];
  const normalized: string[] = [];
  await serve({ isDemoEnabled: () => true, listHistory: async () => [],
    generateAnswer: async (prompt) => { calls.push('generate'); normalized.push(prompt); return '  固定回答\n'; },
    saveHistory: async (prompt, response) => {
      calls.push('save');
      assert.equal(response, '固定回答');
      return { id: normalized.length, prompt, response, createdAt: '2026-11-11T00:00:00.000Z' };
    } }, async (url) => {
    for (const prompt of ['x', 'あ'.repeat(2000), '😀'.repeat(2000)]) {
      const response = await fetch(url + '/api/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `　 ${prompt}\n`, model: 'ignored', createdAt: 'ignored' }) });
      assert.equal(response.status, 201);
      assert.deepEqual(await response.json(), { success: true, item: {
        id: normalized.length, prompt, response: '固定回答', createdAt: '2026-11-11T00:00:00.000Z',
      } });
      assert.equal(normalized.at(-1), prompt);
    }
    assert.deepEqual(calls, ['generate', 'save', 'generate', 'save', 'generate', 'save']);
  });
});

test('201 is not sent while saving is pending', async () => {
  let finishSave!: () => void;
  let notifyStarted!: () => void;
  const started = new Promise<void>((resolve) => { notifyStarted = resolve; });
  const saving = new Promise<void>((resolve) => { finishSave = resolve; });
  await serve({ isDemoEnabled: () => true, listHistory: async () => [], generateAnswer: async () => 'mock',
    saveHistory: async (prompt, response) => {
      notifyStarted();
      await saving;
      return { id: 1, prompt, response, createdAt: '2026-11-11T00:00:00.000Z' };
    } }, async (url) => {
    let responseReceived = false;
    const request = fetch(url + '/api/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: '{"prompt":"q"}' }).then((response) => { responseReceived = true; return response; });
    await started;
    const premature = responseReceived;
    finishSave();
    const response = await request;
    await response.json();
    assert.equal(premature, false);
    assert.equal(response.status, 201);
  });
});

test('empty/generation failures never save and failed saves never return success or raw detail', async () => {
  for (const mode of ['empty', 'throw', 'save-failed']) {
    const logs: AiDiagnostic[] = [];
    let saves = 0;
    await serve({ isDemoEnabled: () => true, listHistory: async () => [], log: (entry) => logs.push(entry),
      generateAnswer: async () => {
        if (mode === 'throw') throw new Error('SECRET_TEST_SENTINEL');
        return mode === 'empty' ? ' \n ' : 'mock';
      },
      saveHistory: async () => { saves++; throw new Error('SECRET_TEST_SENTINEL'); } }, async (url) => {
      const response = await fetch(url + '/api/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"prompt":"q"}' });
      assert.equal(response.status, mode === 'save-failed' ? 500 : 502);
      const body = await response.json();
      assert.equal(body.success, false);
      assert.equal('item' in body, false);
      assert.equal(body.error.code, mode === 'empty' ? 'AI_EMPTY_RESPONSE' : mode === 'throw' ? 'AI_FAILED' : 'DB_SAVE_FAILED');
      assert.equal(JSON.stringify([body, logs]).includes('SECRET_TEST_SENTINEL'), false);
      assert.equal(saves, mode === 'save-failed' ? 1 : 0);
      assert.equal(logs.length, 1);
    });
  }
});

test('disabled gate stops generation and saving too', async () => {
  let calls = 0;
  await serve({ isDemoEnabled: () => false, listHistory: async () => { calls++; return []; },
    generateAnswer: async () => { calls++; return 'mock'; },
    saveHistory: async () => { calls++; throw new Error('unreachable'); } }, async (url) => {
    const response = await fetch(url + '/api/ai/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"prompt":"q"}' });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.code, 'DEMO_DISABLED');
    assert.equal(calls, 0);
  });
});
