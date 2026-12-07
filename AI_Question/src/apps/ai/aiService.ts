import { GoogleGenAI, type Fetch } from '@google/genai';
import { AiError } from './aiError';

export const AI_TIMEOUT_MS = 30_000;
export const AI_MAX_OUTPUT_TOKENS = 1024;

interface GeminiOptions {
  getConfig?: () => { apiKey?: string; model?: string };
  fetch?: Fetch;
  timeoutMs?: number;
}

export function createGeminiAnswer(options: GeminiOptions = {}) {
  return async (prompt: string, previous: {prompt:string;response:string}[] = []): Promise<string> => {
    const settings = (options.getConfig ?? (() => ({
      apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL,
    })))();
    const apiKey = settings.apiKey?.trim();
    const model = settings.model?.trim();
    if (!apiKey || !model || !/^gemini-[a-z0-9.-]+$/.test(model)) throw new AiError('AI_NOT_CONFIGURED', 'ai');
    const timeoutMs = options.timeoutMs ?? AI_TIMEOUT_MS;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // デモ制御・入力検証後にだけ初期化する。既定の再試行は使わない。
      const client = new GoogleGenAI({ apiKey, enterprise: false, apiVersion: 'v1beta',
        httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 1 }, fetch: options.fetch } });
      const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new AiError('AI_TIMEOUT', 'ai'));
          controller.abort();
        }, timeoutMs);
      });
      const generated = await Promise.race([client.models.generateContent({
        model,
        contents: [...previous.slice(-5).flatMap(turn => [
          { role: 'user', parts: [{ text: turn.prompt }] },
          { role: 'model', parts: [{ text: turn.response }] },
        ]), { role: 'user', parts: [{ text: prompt }] }],
        config: { maxOutputTokens: AI_MAX_OUTPUT_TOKENS, candidateCount: 1,
          automaticContinuation: false, abortSignal: controller.signal },
      }), deadline]);
      const response = generated.text?.trim();
      if (!response) throw new AiError('AI_EMPTY_RESPONSE', 'ai');
      return response;
    } catch (error) {
      if (error instanceof AiError) throw error;
      const name = error instanceof Error ? error.name : '';
      if (controller.signal.aborted || name === 'AbortError' || name === 'TimeoutError') {
        throw new AiError('AI_TIMEOUT', 'ai');
      }
      // SDK生例外に含まれ得る認証・リクエスト情報を公開しない。
      throw new AiError('AI_FAILED', 'ai');
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}
