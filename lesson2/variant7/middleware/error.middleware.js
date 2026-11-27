'use strict'

const { HttpError } = require('../errors')

function errorHandler(logger = console) {
  return (error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (
      error.type?.startsWith('entity.') ||
      error.type?.startsWith('encoding.') ||
      error.type?.startsWith('charset.') ||
      error instanceof URIError
    ) {
      error = new HttpError(
        400,
        'INVALID_REQUEST',
        'Некорректный JSON, кодировка или размер тела запроса.',
      )
    }
    if (!(error instanceof HttpError)) {
      logger.error(error)
      error = new HttpError(500, 'INTERNAL_ERROR', 'Внутренняя ошибка сервера.')
    }
    res
      .status(error.status)
      .json({ error: { code: error.code, message: error.message } })
  }
}

module.exports = errorHandler
