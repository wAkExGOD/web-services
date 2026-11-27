const assert = require('node:assert/strict')
const { createHash, randomBytes } = require('node:crypto')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { after, before, test } = require('node:test')
const { once } = require('node:events')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const { createApp } = require('../app')
const { openStore } = require('../db')

const secret = randomBytes(32).toString('hex')
const credentials = { name: 'student', password: 'testing-password' }
let directory, store, db, server, baseUrl, user

before(async () => {
  directory = mkdtempSync(join(tmpdir(), 'lesson6-auth-'))
  const filename = join(directory, 'test.sqlite')
  store = openStore(filename)
  db = new DatabaseSync(filename)
  server = createApp(store, secret).listen(0, '127.0.0.1')
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`

  const response = await request('/auth/register', { body: credentials })
  assert.equal(response.status, 201)
  const registered = await response.json()
  user = registered.user
})

after(async () => {
  if (server?.listening) await new Promise((resolve) => server.close(resolve))
  db?.close()
  store?.close()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

function request(path, { body, token } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body) headers['Content-Type'] = 'application/json'
  return fetch(baseUrl + path, {
    method: body ? 'POST' : 'GET',
    headers,
    body: body && JSON.stringify(body),
  })
}

async function login(deviceId) {
  const response = await request('/auth/login', {
    body: { ...credentials, deviceId },
  })
  assert.equal(response.status, 200)
  return response.json()
}

async function assertUnauthorized(response, code) {
  assert.equal(response.status, 401)
  const { error } = await response.json()
  assert.equal(error.code, code)
}

test('access-токен содержит нужные claims, а middleware отклоняет недействительные JWT', async () => {
  const { accessToken } = await login('claims-test')
  const { header, payload } = jwt.decode(accessToken, { complete: true })
  assert.equal(header.alg, 'HS256')
  assert.equal(payload.sub, String(user.id))
  assert.equal(payload.name, user.name)
  assert.deepEqual(payload.roles, user.roles)
  assert.equal(payload.type, 'access')
  assert.equal(payload.exp - payload.iat, 900)

  const { exp, ...claims } = payload
  const invalidTokens = [
    jwt.sign(claims, secret, { expiresIn: 900, algorithm: 'HS384' }),
    jwt.sign({ ...claims, type: 'refresh' }, secret, { expiresIn: 900 }),
    jwt.sign(claims, secret),
  ]
  for (const token of invalidTokens) {
    await assertUnauthorized(
      await request('/profile', { token }),
      'INVALID_ACCESS_TOKEN',
    )
  }
})

test('по истечении access-токена профиль отвечает 401 TOKEN_EXPIRED', async (t) => {
  const { accessToken: token } = await login('access-expiry-test')
  const { exp } = jwt.decode(token)
  t.mock.timers.enable({ apis: ['Date'], now: (exp - 1) * 1000 })

  const beforeExpiry = await request('/profile', { token })
  assert.equal(beforeExpiry.status, 200)
  await beforeExpiry.json()

  t.mock.timers.tick(1000)
  await assertUnauthorized(
    await request('/profile', { token }),
    'TOKEN_EXPIRED',
  )
})

test('SQLite хранит bcrypt и SHA-256, просроченный refresh-токен даёт 401', async () => {
  const deviceId = 'expiry-test'
  const start = Date.now()
  const { refreshToken } = await login(deviceId)
  const password = db
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .get(user.id).password_hash
  assert.notEqual(password, credentials.password)
  assert.equal(await bcrypt.compare(credentials.password, password), true)

  const session = db
    .prepare('SELECT * FROM sessions WHERE device_id = ?')
    .get(deviceId)
  assert.equal(
    session.refresh_hash,
    createHash('sha256').update(refreshToken).digest('hex'),
  )
  assert.ok(!Object.values(session).includes(refreshToken))
  const ttl = 7 * 24 * 60 * 60 * 1000
  assert.ok(
    session.refresh_expires_at >= start + ttl &&
      session.refresh_expires_at <= Date.now() + ttl,
  )
  db.prepare('UPDATE sessions SET refresh_expires_at = ? WHERE id = ?').run(
    Date.now() - 1,
    session.id,
  )
  await assertUnauthorized(
    await request('/auth/refresh', { body: { deviceId, refreshToken } }),
    'INVALID_REFRESH_TOKEN',
  )
})

test('из двух одновременных запросов с одним refresh-токеном успешен ровно один', async () => {
  const deviceId = 'rotation-test'
  const { refreshToken } = await login(deviceId)
  const body = { deviceId, refreshToken }
  const responses = await Promise.all([
    request('/auth/refresh', { body }),
    request('/auth/refresh', { body }),
  ])
  responses.sort((a, b) => a.status - b.status)
  assert.equal(responses[0].status, 200)
  await assertUnauthorized(responses[1], 'INVALID_REFRESH_TOKEN')
  const { refreshToken: rotated } = await responses[0].json()
  assert.notEqual(rotated, refreshToken)
  const next = await request('/auth/refresh', {
    body: { deviceId, refreshToken: rotated },
  })
  assert.equal(next.status, 200)
  await next.json()
})
