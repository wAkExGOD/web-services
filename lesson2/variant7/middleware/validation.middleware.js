'use strict'

const { validators, formatErrors } = require('../contract')
const { badRequest } = require('../errors')

function validateBody(schemaName) {
  return (req, res, next) => {
    const validate = validators[schemaName]
    if (!validate(req.body)) {
      badRequest(
        `Тело не соответствует ${schemaName}: ${formatErrors(validate.errors)}`,
      )
    }
    next()
  }
}

function validatePhotoId(req, res, next, value) {
  if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    badRequest(
      'id должен быть положительным целым числом до MAX_SAFE_INTEGER без ведущих нулей.',
    )
  }
  req.photoId = Number(value)
  next()
}

module.exports = { validateBody, validatePhotoId }
