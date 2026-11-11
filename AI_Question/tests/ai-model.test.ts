import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PoolClient } from 'pg';
import { createHistoryReader } from '../src/apps/ai/aiModel';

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
