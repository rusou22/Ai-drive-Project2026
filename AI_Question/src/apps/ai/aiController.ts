import type { Request, Response } from 'express';
import { AiError } from './aiError';
import type { AiDependencies } from './aiTypes';

export function historyController(listHistory: AiDependencies['listHistory']) {
  return async (_req: Request, res: Response): Promise<void> => {
    try {
      res.status(200).json({ success: true, items: await listHistory() });
    } catch {
      throw new AiError('DB_READ_FAILED', 'read');
    }
  };
}

// 質問検証・回答生成・保存はSTEP 6以降。成功の仮応答は返さない。
export function askUnavailable(): never {
  throw new AiError('AI_NOT_CONFIGURED');
}
