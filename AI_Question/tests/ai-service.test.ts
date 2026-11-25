import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateLocalMockAnswer, MOCK_RESPONSE } from '../src/apps/ai/aiService';
import { AiError } from '../src/apps/ai/aiError';

test('mock is fixed locally and denied in Vercel or production', async () => {
  const previous = { vercel: process.env.VERCEL, nodeEnv: process.env.NODE_ENV };
  try {
    delete process.env.VERCEL;
    process.env.NODE_ENV = 'test';
    assert.equal(await generateLocalMockAnswer('合成質問'), MOCK_RESPONSE);
    for (const [vercel, nodeEnv] of [['1', 'test'], ['0', 'test'], ['', 'test'], [undefined, 'production']]) {
      if (vercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = vercel;
      process.env.NODE_ENV = nodeEnv;
      await assert.rejects(generateLocalMockAnswer('q'), (error: unknown) => error instanceof AiError && error.code === 'AI_NOT_CONFIGURED');
    }
  } finally {
    if (previous.vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous.vercel;
    if (previous.nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous.nodeEnv;
  }
});
