import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import express from 'express'
import { HttpError } from '../common.js'
import { inboxSchema, receive, signature } from '../webhooks.js'

test('вебхук проверяет подпись и время, повтор обрабатывается один раз', async (t) => {
  const secret = 'fixture-webhook-secret-for-tests-only'
  process.env.WEBHOOK_SECRET = secret
  t.after(() => delete process.env.WEBHOOK_SECRET)
  const db = new DatabaseSync(':memory:')
  db.exec(inboxSchema)
  db.exec('CREATE TABLE result(id TEXT NOT NULL)')
  t.after(() => db.close())

  const app = express()
  receive(app, db, () => {}, '/webhook/test', {
    TEST(event) {
      db.prepare('INSERT INTO result VALUES (?)').run(event.id)
      if (event.reject) throw new HttpError(400, 'Ошибка обработки')
    },
  })
  app.use((error, req, res, next) => res.status(error.status ?? 500).end())
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const now = Math.floor(Date.now() / 1000)
  async function send(fields, signWith = secret, stamp = now) {
    const body = JSON.stringify({
      type: 'TEST',
      createdAt: new Date().toISOString(),
      ...fields,
    })
    const response = await fetch(
      `http://127.0.0.1:${server.address().port}/webhook/test`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Timestamp': String(stamp),
          'X-Webhook-Signature': signature(signWith, stamp, body).toString(
            'hex',
          ),
        },
        body,
      },
    )
    return response.status
  }
  assert.equal(await send({ id: 'one' }, 'other-key'), 401)
  assert.equal(await send({ id: 'one' }, secret, now - 301), 401)
  assert.equal(await send({ id: 'one', reject: true }), 400)
  assert.deepEqual(
    db
      .prepare('SELECT id FROM result')
      .all()
      .map((row) => row.id),
    [],
  )
  assert.equal(await send({ id: 'one' }), 204)
  assert.equal(await send({ id: 'one' }), 204)
  assert.deepEqual(
    db
      .prepare('SELECT id FROM result')
      .all()
      .map((row) => row.id),
    ['one'],
  )
})
