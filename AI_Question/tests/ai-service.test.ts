import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AiError } from '../src/apps/ai/aiError';
import { createGeminiAnswer } from '../src/apps/ai/aiService';

const config = () => ({ apiKey: 'synthetic-test-key-not-a-credential', model: 'gemini-3.5-flash-lite' });
const reply = (text: string) => new Response(JSON.stringify({
  candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }],
}), { headers: { 'Content-Type': 'application/json' } });
const codeIs = (code: string) => (error: unknown) => error instanceof AiError && error.code === code;

test('adopted SDK sends only the current question once, with bounded output', async () => {
  let calls = 0;
  const generate = createGeminiAnswer({ getConfig: config, fetch: async (url, init) => {
    calls++;
    const request = new Request(url, init);
    assert.equal(new URL(request.url).hostname, 'generativelanguage.googleapis.com');
    assert.match(request.url, /models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(request.url.includes(config().apiKey), false);
    const body = await request.json();
    assert.deepEqual(body.contents, [{ role: 'user', parts: [{ text: '今回だけの合成質問' }] }]);
    assert.equal(body.generationConfig.maxOutputTokens, 1024);
    assert.equal(body.generationConfig.candidateCount, 1);
    return reply('  合成回答\n');
  } });
  assert.equal(await generate('今回だけの合成質問'), '合成回答');
  assert.equal(calls, 1);
});

test('adopted SDK does not retry 429/500/503 or network failures', async () => {
  for (const status of [429, 500, 503, 0]) {
    let calls = 0;
    const generate = createGeminiAnswer({ getConfig: config, fetch: async () => {
      calls++;
      if (!status) throw new Error('PRIVATE_PROVIDER_ERROR');
      return new Response(JSON.stringify({ error: { code: status, message: 'PRIVATE_PROVIDER_ERROR' } }), { status });
    } });
    await assert.rejects(generate('q'), (error: unknown) => {
      assert.ok(codeIs('AI_FAILED')(error));
      assert.equal(String(error).includes('PRIVATE_PROVIDER_ERROR'), false);
      return true;
    });
    assert.equal(calls, 1);
  }
});

test('no SDK communication when key/model is absent', async () => {
  let calls = 0;
  for (const settings of [{}, { model: 'gemini-3.5-flash-lite' }, { apiKey: 'synthetic' }, { apiKey: 'synthetic', model: '../bad' }]) {
    const generate = createGeminiAnswer({ getConfig: () => settings, fetch: async () => { calls++; return reply('unexpected'); } });
    await assert.rejects(generate('q'), codeIs('AI_NOT_CONFIGURED'));
  }
  assert.equal(calls, 0);
});

test('empty or blocked SDK responses are rejected', async () => {
  for (const text of ['', ' \n ']) {
    const generate = createGeminiAnswer({ getConfig: config, fetch: async () => reply(text) });
    await assert.rejects(generate('q'), codeIs('AI_EMPTY_RESPONSE'));
  }
  const blocked = createGeminiAnswer({ getConfig: config, fetch: async () => new Response(
    JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }), { headers: { 'Content-Type': 'application/json' } }) });
  await assert.rejects(blocked('q'), codeIs('AI_EMPTY_RESPONSE'));
});

test('deadline aborts a stalled request without another attempt', async () => {
  let calls = 0;
  let aborted = false;
  const generate = createGeminiAnswer({ getConfig: config, timeoutMs: 40, fetch: async (_url, init) => {
    calls++;
    return new Promise<Response>((_resolve, reject) => {
      const abort = () => { aborted = true; reject(new DOMException('aborted', 'AbortError')); };
      if (init?.signal?.aborted) abort();
      else init?.signal?.addEventListener('abort', abort, { once: true });
    });
  } });
  await assert.rejects(generate('q'), codeIs('AI_TIMEOUT'));
  assert.equal(calls, 1);
  assert.equal(aborted, true);
});

test('output continuation is disabled even for a length-limited response', async () => {
  let calls = 0;
  const generate = createGeminiAnswer({ getConfig: config, fetch: async () => {
    calls++;
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: '短い回答' }] },
      finishReason: 'MAX_TOKENS' }] }), { headers: { 'Content-Type': 'application/json' } });
  } });
  assert.equal(await generate('q'), '短い回答');
  assert.equal(calls, 1);
});
