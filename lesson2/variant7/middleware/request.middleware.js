'use strict'

const { contract } = require('../contract')
const { HttpError, badRequest } = require('../errors')

function validateRequest(req, res, next) {
  const apiPath = /^\/photos\/[^/]+$/.test(req.path) ? '/photos/{id}' : req.path
  const pathContract = contract.paths[apiPath]
  if (!pathContract) {
    throw new HttpError(404, 'NOT_FOUND', 'Маршрут не найден.')
  }

  const allowed = Object.keys(pathContract)
    .filter((method) => method !== 'parameters')
    .map((method) => method.toUpperCase())

  if (!allowed.includes(req.method)) {
    res.setHeader('Allow', allowed.join(', '))
    throw new HttpError(
      405,
      'METHOD_NOT_ALLOWED',
      'Метод не поддерживается для этого ресурса.',
    )
  }
  if (Object.keys(req.query).length) {
    badRequest('Query-параметры не поддерживаются.')
  }
  if (['POST', 'PATCH'].includes(req.method) && !req.is('application/json')) {
    badRequest('Требуется Content-Type: application/json.')
  }

  next()
}

module.exports = validateRequest
