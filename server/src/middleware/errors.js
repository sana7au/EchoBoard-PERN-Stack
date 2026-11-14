// One error shape for the whole API: { error: { code, message } }

export class AppError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export function notFound(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Route not found' }
  })
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error)
  }

  if (error instanceof AppError) {
    return res.status(error.status).json({
      error: { code: error.code, message: error.message, ...error.extra }
    })
  }

  if (error.code === 'CORS_BLOCKED') {
    return res.status(403).json({
      error: { code: 'CORS_BLOCKED', message: 'This origin is not allowed.' }
    })
  }

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({
      error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' }
    })
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' }
    })
  }

  console.error('Unhandled error:', error.message)
  return res.status(500).json({
    error: { code: 'SERVER_ERROR', message: 'Something went wrong on the server.' }
  })
}