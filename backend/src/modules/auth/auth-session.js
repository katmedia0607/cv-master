import { HttpError } from '../../middleware/error-handler.js';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { authRequired } from './auth-errors.js';
import { findAccount } from './auth-repository.js';

const PgSessionStore = connectPgSimple(session);
const cookieLifetime = 7 * 24 * 60 * 60 * 1000;
const cookieName = 'cv-master.sid';

export function createSessionMiddleware(pool, config) {
  const cookie = { path: '/', httpOnly: true, sameSite: 'lax', secure: config.nodeEnv === 'production' };
  const store = new PgSessionStore({ pool, tableName: 'user_sessions', errorLog: () => {
    console.error('Không dọn được phiên tài khoản đã hết hạn.');
  } });
  return {
    store,
    middleware: session({
      name: cookieName,
      secret: config.sessionSecret,
      store,
      cookie: { ...cookie, maxAge: cookieLifetime },
      resave: false,
      saveUninitialized: false,
    }),
    clearCookie: response => response.clearCookie(cookieName, cookie),
  };
}

export async function establishSession(request, account) {
  await new Promise((resolve, reject) => request.session.regenerate(error => error ? reject(error) : resolve()));
  request.session.userId = account.id;
  request.session.authVersion = account.auth_version;
  request.session.authenticatedUntil = Date.now() + cookieLifetime;
  await new Promise((resolve, reject) => request.session.save(error => error ? reject(error) : resolve()));
}

export async function endSession(request) {
  await new Promise((resolve, reject) => request.session.destroy(error => error ? reject(error) : resolve()));
}

export function requireAccount(pool) {
  return async (request, response, next) => {
    const { userId, authVersion, authenticatedUntil } = request.session ?? {};
    if (!userId || !Number.isFinite(authenticatedUntil) || authenticatedUntil <= Date.now()) throw authRequired();
    const account = await findAccount(pool, 'id', userId);
    if (!account || account.status !== 'active' || account.auth_version !== authVersion) throw authRequired();
    request.account = account;
    next();
  };
}

export function checkWorkspaceAccount(request, response, next) {
  // Optional session guard for requests from a tab that may be signed into a different account.
  const workspaceAccount = request.get('X-Workspace-Account');
  if (workspaceAccount !== undefined && workspaceAccount !== request.account.id) {
    throw new HttpError(409, 'ACCOUNT_CHANGED', 'Phiên đăng nhập đã đổi tài khoản. Vui lòng tải lại trang.');
  }
  next();
}
