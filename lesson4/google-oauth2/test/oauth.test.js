const { test, before, after, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const nock = require('nock')
const { createApp } = require('../index')

const env = {
  SESSION_SECRET: 'test-secret-is-only-used-in-tests',
  BASE_URL: 'http://localhost:3000',
  GOOGLE_CLIENT_ID: 'google-client',
  GOOGLE_CLIENT_SECRET: 'google-secret',
  YANDEX_CLIENT_ID: 'yandex-client',
  YANDEX_CLIENT_SECRET: 'yandex-secret',
  GITHUB_CLIENT_ID: 'github-client',
  GITHUB_CLIENT_SECRET: 'github-secret',
}
before(() => {
  nock.disableNetConnect()
  nock.enableNetConnect(/^(127\.0\.0\.1|localhost)/)
})
afterEach(() => {
  const pending = nock.pendingMocks()
  nock.cleanAll()
  assert.deepEqual(
    pending,
    [],
    'Все ожидаемые запросы к провайдеру должны выполниться',
  )
})
after(() => nock.enableNetConnect())

const services = [
  {
    id: 'google',
    origin: 'https://accounts.google.com',
    path: '/o/oauth2/v2/auth',
    scope: 'profile email',
    tokenOrigin: 'https://www.googleapis.com',
    tokenPath: '/oauth2/v4/token',
  },
  {
    id: 'yandex',
    origin: 'https://oauth.yandex.ru',
    path: '/authorize',
    scope: 'login:info login:email',
    tokenOrigin: 'https://oauth.yandex.ru',
    tokenPath: '/token',
  },
  {
    id: 'github',
    origin: 'https://github.com',
    path: '/login/oauth/authorize',
    scope: 'user:email',
    tokenOrigin: 'https://github.com',
    tokenPath: '/login/oauth/access_token',
  },
]

async function begin(agent, service) {
  const response = await agent.get(`/${service.id}`).expect(302)
  const url = new URL(response.headers.location)
  assert.equal(url.origin, service.origin)
  assert.equal(url.pathname, service.path)
  assert.equal(url.searchParams.get('response_type'), 'code')
  assert.equal(url.searchParams.get('client_id'), `${service.id}-client`)
  assert.equal(
    url.searchParams.get('redirect_uri'),
    `${env.BASE_URL}/${service.id}/callback`,
  )
  assert.equal(url.searchParams.get('scope'), service.scope)
  assert.ok(url.searchParams.get('state'))
  assert.ok(
    response.headers['set-cookie'].some(
      (cookie) =>
        cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax'),
    ),
  )
  return url.searchParams.get('state')
}

function mockToken(service) {
  nock(service.tokenOrigin)
    .post(service.tokenPath, (body) => {
      const params = new URLSearchParams(body)
      return (
        params.get('code') === 'test-code' &&
        params.get('grant_type') === 'authorization_code' &&
        params.get('client_secret') === `${service.id}-secret`
      )
    })
    .reply(200, { access_token: 'test-access-token', token_type: 'bearer' })
}

function mockProfile(id) {
  if (id === 'google') {
    nock('https://www.googleapis.com')
      .get('/oauth2/v3/userinfo')
      .query(true)
      .reply(200, {
        sub: '42',
        name: '<script>Test</script>',
        email: 'student@example.com',
      })
  } else if (id === 'yandex') {
    nock('https://login.yandex.ru', {
      reqheaders: { authorization: 'OAuth test-access-token' },
    })
      .get('/info')
      .query({ format: 'json' })
      .reply(200, {
        id: '42',
        login: 'student',
        display_name: '<script>Test</script>',
        default_email: 'student@example.com',
      })
  } else {
    nock('https://api.github.com').get('/user').reply(200, {
      id: 42,
      login: 'student',
      name: '<script>Test</script>',
      email: null,
    })
    nock('https://api.github.com')
      .get('/user/emails')
      .reply(200, [
        { email: 'student@example.com', primary: true, verified: true },
      ])
  }
}

test('Старт без ключей, закрытый профиль, ненастроенные сервисы', async () => {
  const agent = request.agent(createApp({ SESSION_SECRET: env.SESSION_SECRET }))
  await agent
    .get('/')
    .expect(200)
    .expect(/Google/)
    .expect(/Яндекс/)
    .expect(/GitHub/)
  await agent.get('/good').expect(401)
  for (const service of services) {
    await agent.get(`/${service.id}`).expect(503)
    await agent.get(`/${service.id}/callback?code=unexpected`).expect(503)
  }
  await agent.post('/logout').send('token=forged').expect(403)
})

for (const service of services) {
  test(`${service.id}: полный вход, сохранение сессии, экранирование и выход`, async () => {
    const agent = request.agent(createApp(env))
    const state = await begin(agent, service)
    mockToken(service)
    mockProfile(service.id)
    await agent
      .get(`/${service.id}/callback`)
      .query({ code: 'test-code', state })
      .expect(302)
      .expect('Location', '/good')
    const profile = await agent.get('/good').expect(200)
    assert.ok(profile.text.includes('&lt;script&gt;Test&lt;/script&gt;'))
    assert.ok(!profile.text.includes('<script>'))
    assert.ok(profile.text.includes('student@example.com'))
    assert.ok(profile.text.includes(service.id))
    assert.ok(!profile.text.includes('test-access-token'))
    await agent.get('/good').expect(200)
    await agent
      .post('/logout')
      .type('form')
      .send({ token: 'forged' })
      .expect(403)
    await agent.get('/good').expect(200)
    const token = profile.text.match(/name="token" value="([^"]+)"/)[1]
    await agent
      .post('/logout')
      .type('form')
      .send({ token })
      .expect(302)
      .expect('Location', '/')
    await agent.get('/good').expect(401)
  })

  test(`${service.id}: callback с неверным state не даёт войти`, async () => {
    const agent = request.agent(createApp(env))
    await begin(agent, service)
    await agent
      .get(`/${service.id}/callback`)
      .query({ code: 'test-code', state: 'forged' })
      .expect(302)
      .expect('Location', '/failed')
    await agent.get('/good').expect(401)
  })

  test(`${service.id}: отказ пользователя`, async () => {
    const agent = request.agent(createApp(env))
    const state = await begin(agent, service)
    await agent
      .get(`/${service.id}/callback`)
      .query({ error: 'access_denied', state })
      .expect(302)
      .expect('Location', '/failed')
    await agent.get('/good').expect(401)
  })
}

test('Callback без исходной сессии не даёт войти', async () => {
  await request(createApp(env))
    .get('/github/callback?code=test-code&state=forged')
    .expect(302)
    .expect('Location', '/failed')
})

test('Ошибка API Яндекса не создаёт сессию и не раскрывает ответ провайдера', async () => {
  const service = services[1]
  const agent = request.agent(createApp(env))
  const state = await begin(agent, service)
  mockToken(service)
  nock('https://login.yandex.ru')
    .get('/info')
    .query(true)
    .reply(503, 'private-provider-detail')
  const response = await agent
    .get('/yandex/callback')
    .query({ code: 'test-code', state })
    .expect(500)
  assert.ok(!response.text.includes('private-provider-detail'))
  await agent.get('/good').expect(401)
})
