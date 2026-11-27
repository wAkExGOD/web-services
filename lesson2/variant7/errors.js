'use strict'

class HttpError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function badRequest(message) {
  throw new HttpError(400, 'INVALID_REQUEST', message)
}

module.exports = { HttpError, badRequest }
