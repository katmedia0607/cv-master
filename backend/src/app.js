import { randomUUID } from 'node:crypto';
import express from 'express';
import { frontendRoot } from './config/paths.js';
import { createApiRouter } from './api/router.js';
import { errorHandler } from './middleware/error-handler.js';
import { createAiRouter } from './modules/ai/ai-routes.js';
import { createAuthRouter } from './modules/auth/auth-routes.js';
import { createAnalysisRouter } from './modules/analysis/analysis-routes.js';
import { createFavoritesRouter } from './modules/templates/favorite-routes.js';
import { createResumeRouter } from './modules/resumes/resume-routes.js';

export function createApp({ config = {}, pool, geminiFetch } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxyHops) app.set('trust proxy', config.trustProxyHops);
  const auth = createAuthRouter({ config, pool });
  const resumeRouter = createResumeRouter(pool, auth);
  const aiRouter = createAiRouter({ pool, auth, config, request: geminiFetch });
  app.locals.closeAuthStore = () => auth.store?.close();

  app.use((request, response, next) => {
    request.requestId = randomUUID();
    response.set('X-Request-Id', request.requestId);
    response.set('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use(['/api/v1/ai', '/api/v1/resumes', '/api/v1/audits', '/api/v1/jd-matches', '/api/v1/analysis-runs', '/api/v1/imports', '/api/v1/template-favorites'], (request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/v1', express.json({ limit: '1mb' }),
    createApiRouter(auth.router, resumeRouter, createAnalysisRouter(auth, pool), createFavoritesRouter(pool, auth), aiRouter));

  // Chỉ công khai frontend; backend, .env và storage không nằm trong static root.
  app.use(express.static(frontendRoot, { dotfiles: 'ignore' }));
  app.use((request, response) => {
    response.status(404).type('text').send('Không tìm thấy trang.');
  });
  app.use(errorHandler);

  return app;
}
