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

export function validatedPrompt(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      !('prompt' in body) || typeof body.prompt !== 'string') throw new AiError('INVALID_PROMPT');
  const prompt = body.prompt.trim();
  const characters = Array.from(prompt);
  // Array.fromは正常なサロゲートペアを1文字にまとめる。残った単独サロゲートは拒否する。
  if (characters.length < 1 || characters.length > 2000 || prompt.includes('\0') ||
      characters.some((character) => character.length === 1 && /[\uD800-\uDFFF]/.test(character))) {
    throw new AiError('INVALID_PROMPT');
  }
  return prompt;
}

export function askController(dependencies: AiDependencies) {
  return async (req: Request, res: Response): Promise<void> => {
    const prompt = validatedPrompt(req.body);
    if (!dependencies.generateAnswer || !dependencies.saveHistory) throw new AiError('AI_NOT_CONFIGURED');
    let response: string;
    try {
      const generated = await dependencies.generateAnswer(prompt);
      if (typeof generated !== 'string' || !generated.trim()) throw new AiError('AI_EMPTY_RESPONSE', 'ai');
      response = generated.trim();
    } catch (error) {
      if (error instanceof AiError) throw error;
      throw new AiError('AI_FAILED', 'ai');
    }
    let item;
    try {
      item = await dependencies.saveHistory(prompt, response);
    } catch {
      throw new AiError('DB_SAVE_FAILED', 'save');
    }
    res.status(201).json({ success: true, item });
  };
}
