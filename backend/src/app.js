import { randomUUID } from 'node:crypto';
import express from 'express';
import { frontendRoot } from './config/paths.js';
import { createApiRouter } from './api/router.js';
import { errorHandler } from './middleware/error-handler.js';
import { createAuthRouter } from './modules/auth/auth-routes.js';

export function createApp({ config = {}, pool } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxyHops) app.set('trust proxy', config.trustProxyHops);
  const { router, store } = createAuthRouter({ config, pool });
  app.locals.closeAuthStore = () => store?.close();

  app.use((request, response, next) => {
    request.requestId = randomUUID();
    response.set('X-Request-Id', request.requestId);
    response.set('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use('/api/v1', express.json({ limit: '1mb' }), createApiRouter(router));

  // Chỉ công khai frontend; backend, .env và storage không nằm trong static root.
  app.use(express.static(frontendRoot, { dotfiles: 'ignore' }));
  app.use((request, response) => {
    response.status(404).type('text').send('Không tìm thấy trang.');
  });
  app.use(errorHandler);

  return app;
}
