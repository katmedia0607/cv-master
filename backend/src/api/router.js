import { Router } from 'express';
import { healthRouter } from '../modules/health/health.routes.js';

export function createApiRouter(authRouter) {
  const apiRouter = Router();

  apiRouter.use('/health', healthRouter);
  apiRouter.use('/auth', authRouter);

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
