import express from 'express';
import { pool } from '../../db';
import { createAiRouter } from '../src/apps/ai/aiRouter';
import { createHistoryReader, createHistoryWriter } from '../src/apps/ai/aiModel';
import { assertLocalMockEnvironment, generateLocalMockAnswer } from '../src/apps/ai/aiService';

try {
  assertLocalMockEnvironment();
  const port = Number(process.env.PORT ?? 3107);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port');
  const app = express();
  app.use('/api/ai', createAiRouter({
    listHistory: createHistoryReader(() => pool.connect()),
    saveHistory: createHistoryWriter(() => pool.connect()),
    generateAnswer: generateLocalMockAnswer,
  }));
  const server = app.listen(port, '127.0.0.1', () => {
    const address = server.address();
    if (address && typeof address !== 'string') console.log(`LOCAL_MOCK_READY http://127.0.0.1:${address.port}`);
  });
  server.on('error', () => {
    console.error('Local mock server could not start.');
    void pool.end();
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => server.close(() => { void pool.end(); }));
  }
} catch {
  console.error('Local mock server is unavailable in this environment.');
  void pool.end();
  process.exitCode = 1;
}
