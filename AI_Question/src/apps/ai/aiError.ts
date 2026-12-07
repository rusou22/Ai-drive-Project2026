const errors = {
  INVALID_TITLE: [400, '会話名は1〜50文字で入力してください。'],
  INVALID_ID: [400, '会話IDを確認してください。'],
  DEMO_DISABLED: [503, '現在AI機能は停止中です。'],
  AI_NOT_CONFIGURED: [503, '現在AI機能を利用できません。'],
  INVALID_PROMPT: [400, '質問は前後の空白を除いて1〜2,000文字で入力してください。'],
  AI_FAILED: [502, 'AIの回答を取得できませんでした。保存は行っていません。'],
  AI_TIMEOUT: [504, 'AIの応答が時間内に完了しませんでした。保存は行っていません。'],
  AI_EMPTY_RESPONSE: [502, 'AIの回答を取得できませんでした。保存は行っていません。'],
  DB_SAVE_FAILED: [500, '保存結果を確認できませんでした。履歴を確認してください。'],
  INVALID_JSON: [400, '送信データを読み取れませんでした。'],
  PAYLOAD_TOO_LARGE: [413, '送信データが大きすぎます。'],
  UNSUPPORTED_MEDIA_TYPE: [415, '対応していない送信形式です。'],
  DB_READ_FAILED: [500, '履歴を取得できませんでした。'],
  NOT_FOUND: [404, '対応するAPIがありません。'],
  METHOD_NOT_ALLOWED: [405, '操作方法が異なります。'],
  INTERNAL_ERROR: [500, '処理結果を確認できませんでした。'],
} as const;

export type AiErrorCode = keyof typeof errors;

export class AiError extends Error {
  readonly status: number;
  constructor(readonly code: AiErrorCode, readonly stage: 'request' | 'read' | 'ai' | 'save' = 'request') {
    super(errors[code][1]);
    this.status = errors[code][0];
  }
}

export function publicAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  const type = error && typeof error === 'object' && 'type' in error ? error.type : undefined;
  if (type === 'entity.too.large') return new AiError('PAYLOAD_TOO_LARGE');
  if (type === 'entity.parse.failed' || type === 'request.size.invalid' || type === 'request.aborted')
    return new AiError('INVALID_JSON');
  if (type === 'charset.unsupported' || type === 'encoding.unsupported')
    return new AiError('UNSUPPORTED_MEDIA_TYPE');
  return new AiError('INTERNAL_ERROR');
}
