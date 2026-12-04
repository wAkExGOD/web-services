const { randomUUID } = require('node:crypto')
const bcrypt = require('bcryptjs')
const { fail } = require('./errors')
const { hashRefreshToken, issueTokens, verifyAccessToken } = require('./tokens')

const BCRYPT_COST = 12
const UNKNOWN_USER_HASH = bcrypt.hashSync(randomUUID(), BCRYPT_COST)

function credentials(input) {
  const name = input.name.trim()
  const { password } = input
  if (
    !name ||
    name.length > 64 ||
    password.length < 8 ||
    bcrypt.truncates(password)
  ) {
    fail(
      'BAD_USER_INPUT',
      'Имя: 1–64 символа. Пароль: от 8 символов и до 72 байт.',
    )
  }
  return { name, password }
}

function device(value) {
  if (!/^[\w-]{1,64}$/.test(value))
    fail('BAD_USER_INPUT', 'Неверный ID устройства.')
  return value
}

function publicUser({ id, name, role }) {
  return { id, name, roles: [role] }
}

function createAuth(store, secret) {
  return {
    authenticate(authorization) {
      const header = typeof authorization === 'string' ? authorization : ''
      const match = /^Bearer ([^\s]+)$/i.exec(header)
      if (!match) fail('UNAUTHENTICATED', 'Войдите, чтобы продолжить.')

      let claims
      try {
        claims = verifyAccessToken(match[1], secret)
      } catch (error) {
        if (error.name === 'TokenExpiredError')
          fail('TOKEN_EXPIRED', 'Срок access-токена истёк.')
        fail('UNAUTHENTICATED', 'Недействительный access-токен.')
      }

      const id = Number(claims.sub)
      if (
        claims.type !== 'access' ||
        !Number.isSafeInteger(id) ||
        id < 1 ||
        typeof claims.sid !== 'string' ||
        typeof claims.name !== 'string' ||
        !Array.isArray(claims.roles) ||
        !Number.isInteger(claims.exp) ||
        !store.activeSession.get(claims.sid, id, Date.now())
      ) {
        fail('UNAUTHENTICATED', 'Сессия устройства завершена.')
      }
      return {
        user: { id, name: claims.name, roles: claims.roles },
        sessionId: claims.sid,
      }
    },

    async register(input) {
      const { name, password } = credentials(input)
      const passwordHash = await bcrypt.hash(password, BCRYPT_COST)
      const user = store.addUser.get(name, passwordHash)
      if (!user) fail('NAME_TAKEN', 'Это имя уже зарегистрировано.')
      return publicUser(user)
    },

    async login(input) {
      const { name, password } = credentials(input)
      const deviceId = device(input.deviceId)
      const user = store.userByName.get(name)
      const matches = await bcrypt.compare(
        password,
        user?.password_hash ?? UNKNOWN_USER_HASH,
      )
      if (!user || !matches)
        fail('INVALID_CREDENTIALS', 'Неверное имя или пароль.')

      const sessionId = randomUUID()
      const pair = issueTokens(user, sessionId, secret)
      store.startSession.run(
        sessionId,
        user.id,
        deviceId,
        pair.refreshHash,
        pair.refreshExpiresAt,
      )
      return { ...pair.response, user: publicUser(user) }
    },

    refresh(input) {
      const deviceId = device(input.deviceId)
      const previousHash = hashRefreshToken(input.refreshToken)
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
        if (result.changes === 1)
          return { ...pair.response, user: publicUser(session) }
      }
      fail('INVALID_REFRESH_TOKEN', 'Сессия истекла. Войдите снова.')
    },

    logout({ sessionId, user }) {
      return store.endSession.run(sessionId, user.id).changes === 1
    },
  }
}

module.exports = { createAuth }
