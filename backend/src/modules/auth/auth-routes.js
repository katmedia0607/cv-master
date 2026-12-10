import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { csrfSync } from 'csrf-sync';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { AuthError, authRequired, handleAuthError, invalidCredentials } from './auth-errors.js';
import { createLocalAccount, findAccount, publicAccount } from './auth-repository.js';
import { createSessionMiddleware, endSession, establishSession, requireAccount } from './auth-session.js';

const passwordHashOptions = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };
const password = z.string().min(1).max(128);
const email = z.string().trim().max(254).pipe(z.email()).transform(value => value.toLowerCase());
const loginInput = z.strictObject({ email, password });
const registerInput = z.strictObject({
  name: z.string().trim().min(1).max(100).regex(/^[^\u0000-\u001f\u007f]+$/u),
  email,
  password: password.min(12),
});
let dummyHash;

function parseInput(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new AuthError(400, 'INVALID_INPUT', 'Dữ liệu chưa hợp lệ. Hãy kiểm tra thông tin và thử lại.');
  }
  return result.data;
}

async function verifyPassword(providedPassword, account) {
  if (!account?.password_hash) {
    dummyHash ??= argon2.hash(randomBytes(32), passwordHashOptions);
    await argon2.verify(await dummyHash, providedPassword);
    return false;
  }
  return argon2.verify(account.password_hash, providedPassword);
}

function authDatabaseErrors(error, request, response, next) {
  if (['42P01', '3D000', '28P01', 'ECONNREFUSED', 'ETIMEDOUT', '57P01'].includes(error.code)) {
    return next(new AuthError(503, 'AUTH_UNAVAILABLE', 'Dịch vụ tài khoản đang gián đoạn. Vui lòng thử lại sau.'));
  }
  next(error);
}

export function createAuthRouter({ config = {}, pool } = {}) {
  const router = Router();
  const enabled = Boolean(pool && config.sessionSecret);

  router.use((request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.get('/config', (request, response) => response.json({ enabled }));

  if (!enabled) {
    const unavailable = () => {
      throw new AuthError(503, 'AUTH_UNAVAILABLE', 'Dịch vụ tài khoản chưa được cấu hình. Bạn vẫn có thể tạo CV trên thiết bị này.');
    };
    router.get('/me', () => { throw authRequired(); });
    router.get('/csrf', unavailable);
    router.post(['/register', '/login', '/logout'], unavailable);
    router.use(handleAuthError);
    return { router };
  }

  const { middleware, store, clearCookie } = createSessionMiddleware(pool, config);
  const { csrfSynchronisedProtection } = csrfSync({
    size: 32,
    errorConfig: { code: 'CSRF_INVALID', message: 'Phiên xác minh đã hết hạn. Vui lòng thử lại.' },
  });
  const requireSignedIn = requireAccount(pool);
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (request, response, next) => next(new AuthError(429, 'RATE_LIMITED', 'Quá nhiều yêu cầu tài khoản. Vui lòng thử lại sau.')),
  });
  const csrfLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (request, response, next) => next(new AuthError(429, 'RATE_LIMITED', 'Quá nhiều yêu cầu tài khoản. Vui lòng thử lại sau.')),
  });
  router.get('/csrf', csrfLimiter);
  router.post(['/register', '/login'], authLimiter);
  router.use(middleware, csrfSynchronisedProtection);
  router.get('/csrf', (request, response) => response.json({ csrfToken: request.csrfToken() }));
  router.get('/me', requireSignedIn, (request, response) => response.json({ user: publicAccount(request.account) }));
  router.post('/register', async (request, response) => {
    const { name, email, password } = parseInput(registerInput, request.body);
    const passwordHash = await argon2.hash(password, passwordHashOptions);
    const account = await createLocalAccount(pool, { name, email, passwordHash });
    await establishSession(request, account);
    response.status(201).json({ user: publicAccount(account) });
  });
  router.post('/login', async (request, response) => {
    const { email, password } = parseInput(loginInput, request.body);
    const account = await findAccount(pool, 'email', email);
    const valid = await verifyPassword(password, account);
    if (!valid || account?.status !== 'active') throw invalidCredentials();
    await establishSession(request, account);
    response.json({ user: publicAccount(account) });
  });
  router.post('/logout', async (request, response) => {
    await endSession(request);
    clearCookie(response);
    response.status(204).end();
  });
  router.use((error, request, response, next) => {
    if (error.code === 'CSRF_INVALID') return next(new AuthError(403, error.code, error.message));
    next(error);
  });
  router.use(authDatabaseErrors, handleAuthError);
  return { router, store };
}
