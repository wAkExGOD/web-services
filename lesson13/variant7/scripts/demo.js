import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'

const ports = { users: 3201, posts: 3202, friends: 3203, recommendations: 3204 }
const { TOKEN_A, TOKEN_B, TOKEN_C } = process.env

async function request(
  service,
  route,
  token,
  method = 'GET',
  body,
  expected = 200,
) {
  const response = await fetch(`http://127.0.0.1:${ports[service]}${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
  })
  const raw = await response.text()
  assert.equal(
    response.status,
    expected,
    `${method} ${service}${route}: ${raw}`,
  )
  return raw ? JSON.parse(raw) : null
}

async function eventually(check, message) {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await check()) return
    await delay(500)
  }
  assert.fail(message)
}

function notices(token) {
  return request('users', '/notifications', token)
}

async function addFriend(from, to, target) {
  const { id } = await request(
    'friends',
    '/friends',
    from,
    'POST',
    { userId: target },
    201,
  )
  await request('friends', `/friends/${id}/accept`, to, 'POST')
  return id
}

async function main() {
  const tokens = [TOKEN_A, TOKEN_B, TOKEN_C]
  assert.ok(tokens.every(Boolean), 'Нужны TOKEN_A, TOKEN_B и TOKEN_C')
  const [a, b, c] = await Promise.all(
    tokens.map(async (token, i) => {
      const { id } = await request('users', '/me', token, 'PUT', {
        name: ['Анна', 'Борис', 'Вера'][i],
      })
      await eventually(
        async () => (await request('users', '/login-events', token)).length > 0,
        'Нет записи о входе Keycloak',
      )
      await eventually(
        async () =>
          (await notices(token)).some(({ type }) => type === 'SSO_LOGIN'),
        'Нет уведомления о входе в RabbitMQ',
      )
      return id
    }),
  )
  assert.equal(new Set([a, b, c]).size, 3, 'Нужны три разных аккаунта')

  const ab = await addFriend(TOKEN_A, TOKEN_B, b)
  const bc = await addFriend(TOKEN_B, TOKEN_C, c)
  await eventually(async () => {
    const result = await request('recommendations', '/recommendations', TOKEN_A)
    return result.some(
      ({ userId, mutualFriends }) => userId === c && mutualFriends === 1,
    )
  }, 'Не появилась рекомендация через общего друга')

  const post = await request(
    'posts',
    '/posts',
    TOKEN_A,
    'POST',
    { text: 'Проверка вебхука публикации' },
    201,
  )
  const match = ({ type, entityId }) =>
    type === 'POST_PUBLISHED' && entityId === post.id
  await eventually(
    async () => (await notices(TOKEN_B)).some(match),
    'Друг не получил уведомление о публикации',
  )
  assert.equal((await notices(TOKEN_C)).some(match), false)
  assert.equal((await notices(TOKEN_A)).some(match), false)

  await request('friends', `/friends/${bc}`, TOKEN_B, 'DELETE', undefined, 204)
  await eventually(async () => {
    const result = await request('recommendations', '/recommendations', TOKEN_A)
    return result.every(({ userId }) => userId !== c)
  }, 'Рекомендация осталась после удаления дружбы')
  await request('friends', `/friends/${ab}`, TOKEN_A, 'DELETE', undefined, 204)
  await request('posts', `/posts/${post.id}`, TOKEN_A, 'DELETE', undefined, 204)
  console.log(
    'Проверены вебхуки OAuth2, публикации и дружбы, уведомления RabbitMQ и обновление рекомендаций.',
  )
}
main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
