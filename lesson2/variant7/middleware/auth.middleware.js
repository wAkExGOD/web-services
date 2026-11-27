'use strict'

const jwt = require('jsonwebtoken')
const { JWT_OPTIONS } = require('../config')
const { HttpError } = require('../errors')

function authenticate(secret) {
  return (req, res, next) => {
    try {
      const match = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')
      if (!match) throw new Error('Missing token')
      const payload = jwt.verify(match[1], secret, {
        algorithms: [JWT_OPTIONS.algorithm],
        issuer: JWT_OPTIONS.issuer,
        audience: JWT_OPTIONS.audience,
      })
      if (
        typeof payload !== 'object' ||
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        !Number.isFinite(payload.exp)
      )
        throw new Error('Invalid claims')
      req.user = payload.sub
      next()
    } catch {
      res.setHeader('WWW-Authenticate', 'Bearer')
      next(
        new HttpError(401, 'UNAUTHORIZED', 'Требуется действующий Bearer JWT.'),
      )
    }
  }
}

module.exports = authenticate
