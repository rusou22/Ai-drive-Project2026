import express from 'express';
import { askController, historyController } from './aiController';
import { AiError } from './aiError';
import { aiErrorHandler, demoGate, requestContext, requireJson } from './aiMiddleware';
import type { AiDependencies } from './aiTypes';

export function createAiRouter(dependencies: AiDependencies) {
  const router = express.Router();
  router.use(requestContext);
  router.use(demoGate(dependencies.isDemoEnabled ?? (() => process.env.AI_DEMO_ENABLED === 'true')));
  router.all('/history', (req, res, next) => {
    if (req.method === 'GET') return next();
    res.set('Allow', 'GET');
    next(new AiError('METHOD_NOT_ALLOWED'));
  });
  router.get('/history', historyController(dependencies.listHistory));
  router.all('/ask', (req, res, next) => {
    if (req.method === 'POST') return next();
    res.set('Allow', 'POST');
    next(new AiError('METHOD_NOT_ALLOWED'));
  });
  router.post('/ask', requireJson,
    express.json({ limit: 16_384, strict: true, inflate: false }), askController(dependencies));
  router.use((_req, _res, next) => next(new AiError('NOT_FOUND')));
  router.use(aiErrorHandler(dependencies.log ?? ((entry) => console.error('AI API error', entry))));
  return router;
}
