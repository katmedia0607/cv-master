export class AuthError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function authRequired() {
  return new AuthError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập để tiếp tục.');
}

export function invalidCredentials() {
  return new AuthError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng, hoặc tài khoản không khả dụng.');
}

export function handleCsrfError(error, request, response, next) {
  if (error.code === 'CSRF_INVALID') return next(new AuthError(403, error.code, error.message));
  next(error);
}

export function handleAuthError(error, request, response, next) {
  if (response.headersSent || !(error instanceof AuthError)) return next(error);
  response.status(error.status).json({
    error: { code: error.code, message: error.message, requestId: request.requestId },
  });
}
