import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { createHistoryReader, createHistoryWriter } from '../src/apps/ai/aiModel';

test('reader returns UTC DTO only after commit and releases the connection', async () => {
  const steps: string[] = [];
  const releases: boolean[] = [];
  const client = {
    query: async ({ text, query_timeout }: { text: string; query_timeout: number }) => {
      assert.equal(query_timeout, 6000);
      steps.push(text);
      return { rows: text.startsWith('SELECT') ? [{ id: 1, prompt: 'q', response_text: 'a', created_at: new Date('2026-11-11T01:02:03Z') }] : [] };
    },
    release: (destroy: boolean) => releases.push(destroy),
  } as unknown as PoolClient;
  const items = await createHistoryReader(async () => client)();
  assert.deepEqual(items, [{ id: 1, prompt: 'q', response: 'a', createdAt: '2026-11-11T01:02:03.000Z' }]);
  assert.equal(steps.at(-1), 'COMMIT');
  assert.deepEqual(releases, [false]);
});

test('query/commit failure discards the connection and never retries', async () => {
  for (const failAt of ['BEGIN', 'SET LOCAL', 'SELECT', 'COMMIT']) {
    let failures = 0;
    const releases: boolean[] = [];
    const client = {
      query: async ({ text }: { text: string }) => {
        if (text.startsWith(failAt)) { failures++; throw new Error('simulated failure'); }
        return { rows: [] };
      },
      release: (destroy: boolean) => releases.push(destroy),
    } as unknown as PoolClient;
    await assert.rejects(createHistoryReader(async () => client));
    assert.equal(failures, 1);
    assert.deepEqual(releases, [true]);
  }
});

test('pool acquisition failure propagates without a retry', async () => {
  let calls = 0;
  await assert.rejects(createHistoryReader(async () => { calls++; throw new Error('connect timeout'); }));
  assert.equal(calls, 1);
});

test('writer parameterizes values and resolves only after commit', async () => {
  const events: string[] = [];
  const prompt = "合成'; SELECT '文字列' --";
  const client = {
    query: async ({ text, values, query_timeout }: { text: string; values?: string[]; query_timeout: number }) => {
      assert.equal(query_timeout, 6000);
      events.push(text.startsWith('INSERT') ? 'INSERT' : text);
      if (text.startsWith('INSERT')) {
        assert.equal(text.includes(prompt), false);
        assert.deepEqual(values, [prompt, 'mock']);
        return { rows: [{ id: 2, prompt, response_text: 'mock', created_at: new Date('2026-11-11T00:00:00Z') }] };
      }
      return { rows: [] };
    },
    release: (destroy: boolean) => { assert.equal(destroy, false); events.push('released'); },
  } as unknown as PoolClient;
  const item = await createHistoryWriter(async () => client)(prompt, 'mock');
  assert.equal(item.prompt, prompt);
  assert.deepEqual(events.slice(-3), ['INSERT', 'COMMIT', 'released']);
});

test('writer discards the connection on insert/commit failure without retrying', async () => {
  for (const stage of ['INSERT', 'COMMIT']) {
    let attempts = 0;
    const released: boolean[] = [];
    const client = {
      query: async ({ text }: { text: string }) => {
        if (text.startsWith(stage)) { attempts++; throw new Error('simulated save failure'); }
        return { rows: text.startsWith('INSERT') ? [{ id: 1, prompt: 'q', response_text: 'a', created_at: new Date() }] : [] };
      },
      release: (destroy: boolean) => released.push(destroy),
    } as unknown as PoolClient;
    await assert.rejects(createHistoryWriter(async () => client)('q', 'a'));
    assert.equal(attempts, 1);
    assert.deepEqual(released, [true]);
  }
});
