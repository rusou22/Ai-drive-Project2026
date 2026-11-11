import { randomUUID } from 'node:crypto';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AiError, publicAiError } from './aiError';
import type { AiDiagnostic } from './aiTypes';

export const requestContext: RequestHandler = (_req, res, next) => {
  res.locals.aiRequestId = randomUUID();
  res.set('X-Request-Id', res.locals.aiRequestId);
  res.set('Cache-Control', 'no-store');
  next();
};

export function demoGate(enabled: () => boolean): RequestHandler {
  return (_req, _res, next) => next(enabled() ? undefined : new AiError('DEMO_DISABLED'));
}

export const requireJson: RequestHandler = (req, _res, next) => {
  const contentType = req.get('content-type') ?? '';
  const charset = /;\s*charset\s*=\s*"?([^;"\s]+)/i.exec(contentType)?.[1];
  if (!/^application\/json\s*(?:;|$)/i.test(contentType) ||
      (charset && charset.toLowerCase() !== 'utf-8')) {
    next(new AiError('UNSUPPORTED_MEDIA_TYPE'));
    return;
  }
  next();
};

export function aiErrorHandler(log: (entry: AiDiagnostic) => void): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    const safeError = publicAiError(error);
    // 生の例外をExpressの既定ログへ渡さない。
    if (res.headersSent) return next(safeError);
    const requestId = res.locals.aiRequestId as string;
    if (safeError.status >= 500 && safeError.code !== 'DEMO_DISABLED' && safeError.code !== 'AI_NOT_CONFIGURED') {
      log({ requestId, stage: safeError.stage, code: safeError.code });
    }
    res.status(safeError.status).json({
      success: false,
      error: { code: safeError.code, message: safeError.message },
      requestId,
    });
  };
}
