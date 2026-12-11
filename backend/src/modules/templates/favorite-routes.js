import { Router } from 'express';
import { HttpError } from '../../middleware/error-handler.js';
import { handleAuthError, handleCsrfError } from '../auth/auth-errors.js';
import { checkWorkspaceAccount } from '../auth/auth-session.js';

export function createFavoritesRouter(pool, { sessionMiddleware, requireSignedIn, csrfProtection }) {
  const router = Router();
  if (!sessionMiddleware) {
    router.use(() => { throw new HttpError(503, 'FAVORITES_UNAVAILABLE', 'Chưa bật dịch vụ tài khoản.'); });
    return router;
  }
  router.use(sessionMiddleware, requireSignedIn, checkWorkspaceAccount, csrfProtection);
  router.get('/', async (req, res) => {
    const { rows } = await pool.query('SELECT template_id FROM template_favorites WHERE user_id = $1 ORDER BY template_id', [req.account.id]);
    res.json({ templateIds: rows.map(row => row.template_id) });
  });
  router.param('id', (req, res, next, id) => {
    if (!/^(?:[1-9]|[1-4][0-9]|50)$/.test(id)) throw new HttpError(400, 'INVALID_TEMPLATE', 'Mẫu CV không hợp lệ.');
    next();
  });
  router.put('/:id', async (req, res) => {
    await pool.query('INSERT INTO template_favorites (user_id, template_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [req.account.id, req.params.id]);
    res.sendStatus(204);
  });
  router.delete('/:id', async (req, res) => {
    await pool.query('DELETE FROM template_favorites WHERE user_id = $1 AND template_id = $2', [req.account.id, req.params.id]);
    res.sendStatus(204);
  });
  router.use(handleCsrfError, handleAuthError);
  return router;
}
