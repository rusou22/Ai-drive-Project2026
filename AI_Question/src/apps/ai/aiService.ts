import { AiError } from './aiError';

export const MOCK_RESPONSE = '【STEP 6 模擬回答】これは保存処理を確認するための固定回答です。実際のAIは呼び出していません。';

export function assertLocalMockEnvironment(): void {
  if (process.env.VERCEL !== undefined || process.env.NODE_ENV === 'production') {
    throw new AiError('AI_NOT_CONFIGURED');
  }
}

// STEP 6専用。通常のindex.tsには接続せず、127.0.0.1限定ランナーからのみ使用する。
export async function generateLocalMockAnswer(_prompt: string): Promise<string> {
  assertLocalMockEnvironment();
  return MOCK_RESPONSE;
}
