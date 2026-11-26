import { config } from 'dotenv';
import path from 'node:path';

export function loadAiLocalEnvironment(): void {
  // クラウドでは環境変数のみ。ローカルファイルはGit/Vercelの除外対象。
  if (process.env.VERCEL === undefined) {
    config({ path: path.join(process.cwd(), 'AI_Question', '.env.local'), quiet: true });
  }
}
