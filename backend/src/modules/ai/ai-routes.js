import { Router } from 'express';
import { aiDefaults } from '../../config/env.js';
import { HttpError } from '../../middleware/error-handler.js';
import { handleAuthError, handleCsrfError } from '../auth/auth-errors.js';
import { checkWorkspaceAccount } from '../auth/auth-session.js';
import { readUsage } from './ai-repository.js';
import { runAi } from './ai-service.js';

export function createAiRouter({ pool, auth, config, request }) {
  const router = Router();
  if (!auth.sessionMiddleware) {
    router.use(() => { throw new HttpError(503, 'AUTH_UNAVAILABLE', 'Dịch vụ tài khoản chưa được cấu hình.'); });
    return router;
  }
  const ai = { ...aiDefaults, ...config.ai };
  router.use(auth.sessionMiddleware, auth.requireSignedIn, checkWorkspaceAccount, auth.csrfProtection);
  router.get('/usage', async (req, res) => {
    const usage = await readUsage(pool, req.account.id, ai.dailyLimit);
    res.json({ ...usage, enabled: Boolean(ai.apiKey) });
  });
  for (const task of ['rewrite', 'skills', 'translate']) router.post('/' + task, async (req, res) => {
    const controller = new AbortController();
    res.once('close', () => { if (!res.writableEnded) controller.abort(); });
    const result = await runAi(task, { pool, ai, request }, req.account.id, req.body, controller.signal);
    if (!res.destroyed && result) res.json(result);
  });
  router.use(handleCsrfError, handleAuthError);
  return router;
}
