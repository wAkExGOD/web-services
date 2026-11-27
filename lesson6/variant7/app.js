const { randomUUID } = require('node:crypto')
const bcrypt = require('bcryptjs')
const express = require('express')
const { hashRefreshToken, issueTokens, verifyAccessToken } = require('./tokens')

const BCRYPT_COST = 12
// Выполняем bcrypt и для неизвестного имени, сохраняя один путь отказа при входе.
const UNKNOWN_USER_HASH = bcrypt.hashSync(randomUUID(), BCRYPT_COST)

function errorResponse(res, status, code, message) {
  return res.status(status).json({ error: { code, message } })
}

function readCredentials(body) {
  const { name, password } = body ?? {}
  if (typeof name !== 'string' || typeof password !== 'string') return null

  const trimmedName = name.trim()
  if (
    !trimmedName ||
    trimmedName.length > 64 ||
    password.length < 8 ||
    bcrypt.truncates(password)
  ) {
    return null
  }
  return { name: trimmedName, password }
}

function validDeviceId(deviceId) {
  return typeof deviceId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(deviceId)
}

function publicUser(user) {
  return { id: Number(user.id), name: user.name, roles: [user.role] }
}

function requireAccessToken(store, secret) {
  return (req, res, next) => {
    res.set('WWW-Authenticate', 'Bearer')
    const match = /^Bearer ([^\s]+)$/i.exec(req.get('Authorization') ?? '')
    if (!match) {
      return errorResponse(
        res,
        401,
        'TOKEN_REQUIRED',
        'Передайте access-токен в Authorization: Bearer.',
      )
    }

    let claims
    try {
      claims = verifyAccessToken(match[1], secret)
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        return errorResponse(
          res,
          401,
          'TOKEN_EXPIRED',
          'Срок действия access-токена истёк.',
        )
      }
      return errorResponse(
        res,
        401,
        'INVALID_ACCESS_TOKEN',
        'Недействительный access-токен.',
      )
    }

    if (
      claims?.type !== 'access' ||
      typeof claims.sub !== 'string' ||
      !/^[1-9]\d*$/.test(claims.sub) ||
      !Number.isSafeInteger(Number(claims.sub)) ||
      typeof claims.name !== 'string' ||
      !Array.isArray(claims.roles) ||
      !claims.roles.every((role) => typeof role === 'string') ||
      typeof claims.sid !== 'string' ||
      !Number.isInteger(claims.exp)
    ) {
      return errorResponse(
        res,
        401,
        'INVALID_ACCESS_TOKEN',
        'Недействительный access-токен.',
      )
    }

    const userId = Number(claims.sub)
    const session = store.activeSession.get(claims.sid, userId, Date.now())
    if (!session) {
      return errorResponse(
        res,
        401,
        'INVALID_ACCESS_TOKEN',
        'Сессия устройства завершена.',
      )
    }

    res.removeHeader('WWW-Authenticate')
    req.auth = {
      user: { id: userId, name: claims.name, roles: claims.roles },
      sessionId: claims.sid,
      deviceId: session.device_id,
    }
    next()
  }
}

function createApp(store, secret) {
  const app = express()
  const authenticate = requireAccessToken(store, secret)

  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.use(express.json({ limit: '8kb' }))

  app.post('/auth/register', async (req, res) => {
    const credentials = readCredentials(req.body)
    if (!credentials) {
      return errorResponse(
        res,
        400,
        'INVALID_INPUT',
        'Имя: 1–64 символа. Пароль: от 8 символов и до 72 байт.',
      )
    }

    const passwordHash = await bcrypt.hash(credentials.password, BCRYPT_COST)
    const user = store.addUser.get(credentials.name, passwordHash)
    if (!user) {
      return errorResponse(
        res,
        409,
        'NAME_TAKEN',
        'Это имя уже зарегистрировано.',
      )
    }
    return res.status(201).json({ user: publicUser(user) })
  })

  app.post('/auth/login', async (req, res) => {
    const credentials = readCredentials(req.body)
    const deviceId = req.body?.deviceId
    if (!credentials || !validDeviceId(deviceId)) {
      return errorResponse(
        res,
        400,
        'INVALID_INPUT',
        'Укажите корректные name, password и deviceId.',
      )
    }

    const user = store.userByName.get(credentials.name)
    const passwordMatches = await bcrypt.compare(
      credentials.password,
      user?.password_hash ?? UNKNOWN_USER_HASH,
    )
    if (!user || !passwordMatches) {
      return errorResponse(
        res,
        401,
        'INVALID_CREDENTIALS',
        'Неверное имя или пароль.',
      )
    }

    const sessionId = randomUUID()
    const pair = issueTokens(user, sessionId, secret)
    store.startSession.run(
      sessionId,
      user.id,
      deviceId,
      pair.refreshHash,
      pair.refreshExpiresAt,
    )
    return res.json(pair.response)
  })

  app.post('/auth/refresh', (req, res) => {
    const { deviceId, refreshToken } = req.body ?? {}
    if (
      !validDeviceId(deviceId) ||
      typeof refreshToken !== 'string' ||
      !refreshToken.trim()
    ) {
      return errorResponse(
        res,
        400,
        'INVALID_INPUT',
        'Укажите корректные deviceId и refreshToken.',
      )
    }

    const previousHash = hashRefreshToken(refreshToken)
    const session = store.sessionByRefresh.get(
      previousHash,
      deviceId,
      Date.now(),
    )
    if (session) {
      const pair = issueTokens(session, session.session_id, secret)
      const result = store.rotateSession.run(
        pair.refreshHash,
        pair.refreshExpiresAt,
        session.session_id,
        previousHash,
        Date.now(),
      )
      if (result.changes === 1) return res.json(pair.response)
    }

    return errorResponse(
      res,
      401,
      'INVALID_REFRESH_TOKEN',
      'Refresh-токен недействителен. Для новой сессии войдите снова.',
    )
  })

  app.post('/auth/logout', authenticate, (req, res) => {
    store.endSession.run(req.auth.sessionId, req.auth.user.id)
    return res.status(204).end()
  })

  app.get('/profile', authenticate, (req, res) => {
    return res.json({ user: req.auth.user, deviceId: req.auth.deviceId })
  })

  app.use((req, res) =>
    errorResponse(res, 404, 'NOT_FOUND', 'Маршрут не найден.'),
  )
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (error.type === 'entity.parse.failed') {
      return errorResponse(
        res,
        400,
        'INVALID_INPUT',
        'Тело запроса должно содержать корректный JSON.',
      )
    }
    if (error.status === 413) {
      return errorResponse(
        res,
        413,
        'PAYLOAD_TOO_LARGE',
        'Тело запроса превышает 8 КБ.',
      )
    }
    if (error.status === 415) {
      return errorResponse(
        res,
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'Неподдерживаемая кодировка тела запроса.',
      )
    }
    console.error(error)
    return errorResponse(
      res,
      500,
      'INTERNAL_ERROR',
      'Внутренняя ошибка сервера.',
    )
  })

  return app
}

module.exports = { createApp }
