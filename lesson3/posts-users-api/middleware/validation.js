const Joi = require('joi')
const ApiError = require('./ApiError')

const sanitizeInput = (obj) => { 
  const sanitized = {}
  Object.keys(obj).forEach(key => {
    if (typeof obj[key] === 'string') {
      sanitized[key] = obj[key].trim().replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    } else {
      sanitized[key] = obj[key]
    }
  })
  return sanitized
}

const validate = (schema) => {
  return (req, res, next) => {
    if (req.body) req.body = sanitizeInput(req.body)
    if (req.query) req.query = sanitizeInput(req.query)
    if (req.params) req.params = sanitizeInput(req.params)
    
    const { error } = schema.validate(req, {
      abortEarly: false,
      allowUnknown: true
    })
    
    if (error) {
      const message = error.details.map(detail => detail.message).join(', ')
      return next(ApiError.badRequest(message))
    }
    
    next()
  }
}

module.exports = validate