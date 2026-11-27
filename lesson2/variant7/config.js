'use strict'

const path = require('node:path')

const JWT_OPTIONS = {
  algorithm: 'HS256',
  issuer: 'photo-gallery',
  audience: 'photo-gallery-api',
}

function loadConfig(env = process.env) {
  if (!env.JWT_SECRET || Buffer.byteLength(env.JWT_SECRET) < 32) {
    throw new Error(
      'JWT_SECRET должен содержать минимум 32 байта. Выполните npm run setup.',
    )
  }
  const port = Number(env.PORT || 8080)
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error('Некорректный PORT.')
  return {
    secret: env.JWT_SECRET,
    port,
    databasePath: env.DB_PATH || path.join(__dirname, 'data', 'gallery.sqlite'),
  }
}

module.exports = { loadConfig, JWT_OPTIONS }
