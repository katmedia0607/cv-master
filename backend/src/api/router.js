import { Router } from 'express';
import { healthRouter } from '../modules/health/health.routes.js';

export function createApiRouter(authRouter, resumeRouter) {
  const apiRouter = Router();

  apiRouter.use('/health', healthRouter);
  apiRouter.use('/auth', authRouter);
  apiRouter.use('/resumes', resumeRouter);

  apiRouter.use((request, response) => {
    response.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API không tồn tại.',
        requestId: request.requestId,
      },
    });
  });

  return apiRouter;
}
