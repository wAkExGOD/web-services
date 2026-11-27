'use strict'

const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { execFile, spawn } = require('node:child_process')
const { promisify } = require('node:util')
const { once } = require('node:events')
const jwt = require('jsonwebtoken')
const SwaggerParser = require('@apidevtools/swagger-parser')
const { createApp } = require('../app')
const { openStore } = require('../db')
const { issueToken } = require('../auth')
const { JWT_OPTIONS } = require('../config')
const { contract, validators } = require('../contract')
const exec = promisify(execFile)
const root = path.join(__dirname, '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rest-photos-'))
const secret = crypto.randomBytes(32).toString('hex')
const token = issueToken(secret)
const sample = JSON.parse(
  fs.readFileSync(path.join(root, 'requests/create-photo.json')),
)
let counter = 0
after(() => fs.rmSync(temp, { recursive: true, force: true }))

async function withServer(
  run,
  { databasePath = ':memory:', store: suppliedStore } = {},
) {
  const store = suppliedStore || openStore(databasePath)
  const server = createApp({ store, secret, logger: { error() {} } }).listen(
    0,
    '127.0.0.1',
  )
  await once(server, 'listening')
  try {
    await run(`http://127.0.0.1:${server.address().port}`)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
    store.close()
  }
}

function dereference(value) {
  return value.$ref
    ? value.$ref
        .slice(2)
        .split('/')
        .reduce((node, key) => node[key], contract)
    : value
}

async function request(
  base,
  {
    method = 'GET',
    url = '/photos',
    body,
    raw,
    auth = token,
    contentType = 'application/json',
  } = {},
) {
  const headerPath = path.join(temp, `headers-${counter++}`)
  const args = [
    '--silent',
    '--show-error',
    '--max-time',
    '5',
    '--request',
    method,
    '--dump-header',
    headerPath,
    '--write-out',
    '\n%{http_code}',
    `${base}${url}`,
  ]
  if (auth !== null) args.push('-H', `Authorization: Bearer ${auth}`)
  if (body !== undefined || raw !== undefined) {
    args.push(
      '-H',
      `Content-Type: ${contentType}`,
      '--data-binary',
      raw ?? JSON.stringify(body),
    )
  }
  const { stdout } = await exec('curl', args)
  const split = stdout.lastIndexOf('\n')
  const status = Number(stdout.slice(split + 1))
  const data = JSON.parse(stdout.slice(0, split))
  const headers = Object.fromEntries(
    fs
      .readFileSync(headerPath, 'utf8')
      .trim()
      .split('\r\n')
      .slice(1)
      .map((line) => {
        const i = line.indexOf(':')
        return [line.slice(0, i).toLowerCase(), line.slice(i + 1).trim()]
      }),
  )
  assert.match(headers['content-type'], /^application\/json/)
  const apiPath = /^\/photos\/[^/?]+(?:\?|$)/.test(url)
    ? '/photos/{id}'
    : '/photos'
  const operation = contract.paths[apiPath][method.toLowerCase()]
  const responseContract = operation?.responses[String(status)]
  let schemaName = 'Error'
  if (responseContract) {
    schemaName = dereference(responseContract)
      .content['application/json'].schema.$ref.split('/')
      .at(-1)
  } else {
    assert.ok(
      [401, 404, 405].includes(status),
      `Undocumented status ${status} for ${method} ${url}`,
    )
  }
  assert.ok(
    validators[schemaName](data),
    `${schemaName}: ${JSON.stringify(validators[schemaName].errors)}`,
  )
  return { status, data, headers }
}

test('OpenAPI проходит структурную проверку и имеет JWT для всех операций', async () => {
  await SwaggerParser.validate(path.join(root, 'openapi.yaml'))
  assert.deepEqual(contract.security, [{ bearerAuth: [] }])
  for (const endpoint of Object.values(contract.paths)) {
    for (const [method, operation] of Object.entries(endpoint)) {
      if (method !== 'parameters') assert.equal(operation.security, undefined)
    }
  }
})

test('curl: полный CRUD, точность байтов изображения и схемы всех ответов', async () => {
  await withServer(async (base) => {
    assert.deepEqual((await request(base)).data, [])
    const created = await request(base, { method: 'POST', body: sample })
    assert.equal(created.status, 201)
    const id = created.data.id
    assert.equal(created.headers.location, `/photos/${id}`)
    assert.deepEqual(
      Buffer.from(created.data.imageBase64, 'base64'),
      fs.readFileSync(path.join(root, 'requests/pixel.png')),
    )
    const fetched = await request(base, { url: `/photos/${id}` })
    assert.equal(fetched.status, 200)
    assert.deepEqual(fetched.data, created.data)
    const list = await request(base)
    assert.equal(list.data.length, 1)
    assert.equal(list.data[0].imageBase64, undefined)
    assert.equal(
      list.data[0].size,
      Buffer.from(sample.imageBase64, 'base64').length,
    )
    const updated = await request(base, {
      method: 'PATCH',
      url: `/photos/${id}`,
      body: { title: 'Новый заголовок' },
    })
    assert.equal(updated.status, 200)
    assert.equal(updated.data.title, 'Новый заголовок')
    assert.equal(updated.data.description, sample.description)
    assert.equal(updated.data.imageBase64, sample.imageBase64)
    const cleared = await request(base, {
      method: 'PATCH',
      url: `/photos/${id}`,
      body: { description: '' },
    })
    assert.equal(cleared.data.description, '')
    assert.equal(cleared.data.createdAt, created.data.createdAt)
    const deleted = await request(base, {
      method: 'DELETE',
      url: `/photos/${id}`,
    })
    assert.equal(deleted.status, 200)
    assert.deepEqual(deleted.data, { id, deleted: true })
    assert.equal((await request(base, { url: `/photos/${id}` })).status, 404)
    assert.deepEqual((await request(base)).data, [])
  })
})

test('curl: данные сохраняются после закрытия и повторного открытия SQLite', async () => {
  const databasePath = path.join(temp, 'persistent.sqlite')
  let photo
  await withServer(
    async (base) => {
      photo = (await request(base, { method: 'POST', body: sample })).data
    },
    { databasePath },
  )
  await withServer(
    async (base) => {
      assert.deepEqual(
        (await request(base, { url: `/photos/${photo.id}` })).data,
        photo,
      )
      await request(base, { method: 'DELETE', url: `/photos/${photo.id}` })
    },
    { databasePath },
  )
  await withServer(
    async (base) => {
      assert.equal(
        (await request(base, { url: `/photos/${photo.id}` })).status,
        404,
      )
    },
    { databasePath },
  )
})

test('curl: без JWT все пять операций возвращают 401 до обработки данных', async () => {
  await withServer(async (base) => {
    for (const [method, url] of [
      ['GET', '/photos'],
      ['POST', '/photos'],
      ['GET', '/photos/999'],
      ['PATCH', '/photos/999'],
      ['DELETE', '/photos/999'],
    ]) {
      const response = await request(base, {
        method,
        url,
        auth: null,
        raw: method === 'POST' || method === 'PATCH' ? '{invalid' : undefined,
      })
      assert.equal(response.status, 401)
      assert.equal(response.headers['www-authenticate'], 'Bearer')
      assert.equal(response.data.error.code, 'UNAUTHORIZED')
    }
    assert.deepEqual((await request(base)).data, [])
  })
})

const invalidTokens = [
  ['мусор', 'invalid.jwt.token'],
  ['неверная подпись', issueToken(crypto.randomBytes(32).toString('hex'))],
  [
    'истёкший срок',
    jwt.sign({}, secret, { ...JWT_OPTIONS, subject: 'student', expiresIn: -1 }),
  ],
  [
    'неверный алгоритм',
    jwt.sign({}, secret, {
      ...JWT_OPTIONS,
      algorithm: 'HS384',
      subject: 'student',
      expiresIn: '1h',
    }),
  ],
  [
    'неверная аудитория',
    jwt.sign({}, secret, {
      ...JWT_OPTIONS,
      audience: 'other',
      subject: 'student',
      expiresIn: '1h',
    }),
  ],
  [
    'нет срока действия',
    jwt.sign({}, secret, { ...JWT_OPTIONS, subject: 'student' }),
  ],
]
for (const [name, auth] of invalidTokens) {
  test(`curl: JWT ${name} → 401`, async () => {
    await withServer(async (base) =>
      assert.equal((await request(base, { auth })).status, 401),
    )
  })
}

const invalidBodies = [
  ['пустой POST', {}],
  ['массив', []],
  ['не хватает файла', { title: 'Test' }],
  ['id задаёт сервер', { id: 999, ...sample }],
  ['пустой заголовок', { ...sample, title: '   ' }],
  ['неверный Base64', { ...sample, imageBase64: 'not base64' }],
  [
    'текст вместо PNG',
    { ...sample, imageBase64: Buffer.from('not an image').toString('base64') },
  ],
  ['неверный MIME', { ...sample, mimeType: 'image/jpeg' }],
  ['путь вместо имени файла', { ...sample, fileName: '../pixel.png' }],
]
for (const [name, body] of invalidBodies) {
  test(`curl: ${name} → 400 без создания фотографии`, async () => {
    await withServer(async (base) => {
      const response = await request(base, { method: 'POST', body })
      assert.equal(response.status, 400)
      assert.equal(response.data.error.code, 'INVALID_REQUEST')
      assert.deepEqual((await request(base)).data, [])
    })
  })
}

test('curl: повреждённый JSON, неверный Content-Type, query и id → 400', async () => {
  await withServer(async (base) => {
    for (const options of [
      { method: 'POST', raw: '{broken' },
      { method: 'POST', body: sample, contentType: 'text/plain' },
      { method: 'POST' },
      { url: '/photos?unknown=1' },
      { url: '/photos/0' },
      { url: '/photos/1.5' },
      { url: '/photos/9007199254740992' },
    ])
      assert.equal((await request(base, options)).status, 400)
  })
})

test('curl: GET/PATCH/DELETE отсутствующего id → 404; POST по id → 405', async () => {
  await withServer(async (base) => {
    for (const method of ['GET', 'PATCH', 'DELETE']) {
      const response = await request(base, {
        method,
        url: '/photos/999',
        body: method === 'PATCH' ? { title: 'Test' } : undefined,
      })
      assert.equal(response.status, 404)
      assert.equal(response.data.error.code, 'PHOTO_NOT_FOUND')
    }
    const response = await request(base, {
      method: 'POST',
      url: '/photos/999',
      body: sample,
    })
    assert.equal(response.status, 405)
    assert.equal(response.headers.allow, 'GET, PATCH, DELETE')
    assert.equal(
      (await request(base, { method: 'PUT', url: '/photos/999', body: sample }))
        .status,
      405,
    )
    assert.equal((await request(base, { url: '/other' })).status, 404)
  })
})

test('curl: неверный PATCH не меняет метаданные и содержимое', async () => {
  await withServer(async (base) => {
    const photo = (await request(base, { method: 'POST', body: sample })).data
    for (const body of [
      {},
      { title: '' },
      { imageBase64: sample.imageBase64 },
      { id: 999 },
      { unknown: true },
    ]) {
      assert.equal(
        (
          await request(base, {
            method: 'PATCH',
            url: `/photos/${photo.id}`,
            body,
          })
        ).status,
        400,
      )
    }
    assert.deepEqual(
      (await request(base, { url: `/photos/${photo.id}` })).data,
      photo,
    )
  })
})

test('curl: внутренняя ошибка → JSON 500 без деталей БД', async () => {
  await withServer(
    async (base) => {
      const response = await request(base)
      assert.equal(response.status, 500)
      assert.equal(response.data.error.code, 'INTERNAL_ERROR')
      assert.doesNotMatch(
        JSON.stringify(response.data),
        /private database failure/,
      )
    },
    {
      store: {
        list() {
          throw new Error('private database failure')
        },
        close() {},
      },
    },
  )
})

test('curl: все запросы Postman-коллекции выполняются по порядку', async () => {
  const collection = JSON.parse(
    fs.readFileSync(path.join(root, 'photos.postman_collection.json'), 'utf8'),
  )
  await withServer(async (base) => {
    let photoId
    for (const item of collection.item) {
      const req = item.request
      const response = await request(base, {
        method: req.method,
        url: req.url.replace('{{baseUrl}}', '').replace('{{photoId}}', photoId),
        body: req.body ? JSON.parse(req.body.raw) : undefined,
        auth: req.auth?.type === 'noauth' ? null : token,
      })
      const expected = Number(
        item.event[0].script.exec[0].match(/HTTP (\d+)/)[1],
      )
      assert.equal(response.status, expected, item.name)
      if (response.status === 201) photoId = response.data.id
    }
  })
})

test('CLI index.js: запускается с конфигурацией и отвечает на настоящий curl', async () => {
  const child = spawn(process.execPath, [path.join(root, 'index.js')], {
    cwd: root,
    env: {
      ...process.env,
      PORT: '0',
      JWT_SECRET: secret,
      DB_PATH: path.join(temp, 'cli.sqlite'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const exited = once(child, 'exit')
  const ready = new Promise((resolve, reject) => {
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
      const match = /http:\/\/localhost:(\d+)/.exec(output)
      if (match) resolve(`http://127.0.0.1:${match[1]}`)
    })
    child.on('error', reject)
    child.on('exit', (code) =>
      reject(new Error(`index.js exited with ${code}`)),
    )
  })
  try {
    const base = await ready
    assert.equal((await request(base)).status, 200)
  } finally {
    child.kill('SIGTERM')
    await exited
  }
})
