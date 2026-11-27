'use strict'

const express = require('express')
const createPhotoRouter = require('./routes/photo.routes')
const authenticate = require('./middleware/auth.middleware')
const validateRequest = require('./middleware/request.middleware')
const errorHandler = require('./middleware/error.middleware')

function createApp({ store, secret, logger = console }) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
    throw new Error('Нужен JWT_SECRET минимум 32 байта.')
  }

  const app = express()
  app.disable('x-powered-by')
  app.disable('etag')
  app.set('strict routing', true)
  app.set('case sensitive routing', true)

  // Авторизация выполняется до чтения JSON и до любого обработчика.
  app.use(authenticate(secret))
  app.use(validateRequest)
  app.use(express.json({ limit: '3mb', strict: true, inflate: false }))
  app.use(createPhotoRouter(store))
  app.use(errorHandler(logger))

  return app
}

module.exports = { createApp }
