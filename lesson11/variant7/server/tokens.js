const { createHash, randomBytes, randomUUID } = require('node:crypto')
const jwt = require('jsonwebtoken')

const ACCESS_TTL = 15 * 60
const REFRESH_TTL = 7 * 24 * 60 * 60
const JWT_CONTEXT = {
  issuer: 'lesson11-battleship',
  audience: 'battleship-api',
}

function hashRefreshToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function issueTokens(user, sessionId, secret) {
  const accessToken = jwt.sign(
    { name: user.name, roles: [user.role], type: 'access', sid: sessionId },
    secret,
    {
      ...JWT_CONTEXT,
      algorithm: 'HS256',
      subject: String(user.id),
      jwtid: randomUUID(),
      expiresIn: ACCESS_TTL,
    },
  )
  const refreshToken = randomBytes(32).toString('base64url')

  return {
    response: {
      tokenType: 'Bearer',
      accessToken,
      refreshToken,
      accessExpiresIn: ACCESS_TTL,
      refreshExpiresIn: REFRESH_TTL,
    },
    refreshHash: hashRefreshToken(refreshToken),
    refreshExpiresAt: Date.now() + REFRESH_TTL * 1000,
  }
}

function verifyAccessToken(token, secret) {
  return jwt.verify(token, secret, {
    ...JWT_CONTEXT,
    algorithms: ['HS256'],
  })
}

module.exports = { hashRefreshToken, issueTokens, verifyAccessToken }
