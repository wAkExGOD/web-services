import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const hosts = { users: 3101, posts: 3102, friends: 3103 }
const { TOKEN_A, TOKEN_B } = process.env

async function request(
  service,
  route,
  token,
  method = 'GET',
  body,
  status = 200,
) {
  const response = await fetch(`http://127.0.0.1:${hosts[service]}${route}`, {
    method,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
  const raw = await response.text()
  assert.equal(response.status, status, `${method} ${service}${route}: ${raw}`)
  return raw ? JSON.parse(raw) : null
}

async function main() {
  assert.ok(TOKEN_A && TOKEN_B, 'Нужны TOKEN_A и TOKEN_B для двух аккаунтов')
  await request('users', '/me', undefined, 'GET', undefined, 401)
  const { id: a } = await request('users', '/me', TOKEN_A, 'PUT', {
    name: 'Анна',
  })
  const { id: b } = await request('users', '/me', TOKEN_B, 'PUT', {
    name: `Борис ${randomUUID().slice(0, 6)}`,
  })
  assert.notEqual(a, b, 'Войдите под двумя разными аккаунтами')

  const people = await request(
    'friends',
    '/people?q=' + encodeURIComponent('БОРИС'),
    TOKEN_A,
  )
  assert.ok(people.some(({ id }) => id === b))
  const invitation = await request(
    'friends',
    '/friends',
    TOKEN_A,
    'POST',
    { userId: b },
    201,
  )
  const link = `/friends/${invitation.id}`
  await request('friends', '/friends', TOKEN_B, 'POST', { userId: a }, 409)
  await request('friends', `${link}/accept`, TOKEN_A, 'POST', undefined, 403)
  const accepted = await request('friends', `${link}/accept`, TOKEN_B, 'POST')
  assert.equal(accepted.status, 'ACCEPTED')
  assert.ok(
    (await request('friends', '/friends', TOKEN_A)).some(
      ({ id }) => id === invitation.id,
    ),
  )

  const post = await request(
    'posts',
    '/posts',
    TOKEN_A,
    'POST',
    { text: 'Привет, мир!' },
    201,
  )
  const route = `/posts/${post.id}`
  await request('posts', route, TOKEN_B, 'PATCH', { text: 'Чужой пост' }, 403)
  const edited = await request('posts', route, TOKEN_A, 'PATCH', {
    text: 'Привет, друзья!',
  })
  assert.equal(edited.text, 'Привет, друзья!')
  assert.ok(
    (await request('posts', '/posts', TOKEN_A)).some(
      ({ id }) => id === post.id,
    ),
  )
  for (let i = 0; i < 2; i++) {
    assert.equal(
      (await request('posts', `${route}/like`, TOKEN_B, 'PUT')).likesCount,
      1,
    )
  }
  assert.equal(
    (await request('posts', `${route}/like`, TOKEN_B, 'DELETE')).likesCount,
    0,
  )
  const comment = await request(
    'posts',
    `${route}/comments`,
    TOKEN_B,
    'POST',
    { text: 'Привет!' },
    201,
  )
  assert.equal(
    (await request('posts', `${route}/comments`, TOKEN_A))[0].id,
    comment.id,
  )
  assert.equal((await request('posts', route, TOKEN_A)).commentsCount, 1)

  const expected = [
    [TOKEN_B, 'FRIEND_REQUESTED', invitation.id],
    [TOKEN_A, 'FRIEND_ACCEPTED', invitation.id],
    [TOKEN_A, 'POST_COMMENTED', post.id],
  ]
  for (const [token, type, entityId] of expected) {
    let found = false
    for (let attempt = 0; attempt < 20 && !found; attempt++) {
      const inbox = await request('users', '/notifications', token)
      found = inbox.some(
        (event) => event.type === type && event.entityId === entityId,
      )
      if (!found) await delay(500)
    }
    assert.ok(found, `RabbitMQ: отсутствует ${type}`)
  }

  await request('friends', link, TOKEN_A, 'DELETE', undefined, 204)
  await request('posts', route, TOKEN_A, 'DELETE', undefined, 204)
  await request('posts', route, TOKEN_A, 'GET', undefined, 404)
  for (const service of Object.keys(hosts)) {
    assert.equal((await request(service, '/health')).status, 'ok')
    const metrics = await fetch(`http://127.0.0.1:${hosts[service]}/metrics`, {
      signal: AbortSignal.timeout(8000),
    })
    assert.match(await metrics.text(), /^social_rabbitmq_connected 1$/m)
  }
  console.log(
    'Проверены REST, gRPC, доставка трёх уведомлений через RabbitMQ и метрики.',
  )
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
