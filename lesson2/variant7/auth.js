'use strict'

const jwt = require('jsonwebtoken')
const { JWT_OPTIONS } = require('./config')

function issueToken(secret, subject = 'student') {
  return jwt.sign({}, secret, { ...JWT_OPTIONS, subject, expiresIn: '1h' })
}

module.exports = { issueToken }
