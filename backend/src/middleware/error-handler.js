const requestErrors = {
  'entity.parse.failed': [400, 'INVALID_JSON', 'Nội dung JSON không hợp lệ.'],
  'entity.too.large': [413, 'PAYLOAD_TOO_LARGE', 'Dữ liệu gửi lên vượt quá giới hạn.'],
  'charset.unsupported': [415, 'UNSUPPORTED_CHARSET', 'Bộ mã ký tự không được hỗ trợ.'],
  'encoding.unsupported': [415, 'UNSUPPORTED_ENCODING', 'Cách mã hóa không được hỗ trợ.'],
};

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function errorHandler(error, request, response, next) {
  if (response.headersSent) return next(error);

  if (error instanceof HttpError) {
    return response.status(error.status).json({
      error: { code: error.code, message: error.message, requestId: request.requestId },
    });
  }

  const [status, code, message] = requestErrors[error.type]
    ?? [500, 'INTERNAL_ERROR', 'Máy chủ gặp lỗi. Vui lòng thử lại.'];

  if (status === 500) {
    console.error('Lỗi request', { requestId: request.requestId, name: error.name });
  }

  response.status(status).json({ error: { code, message, requestId: request.requestId } });
}
