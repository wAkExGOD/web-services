import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import express from 'express'
import { HttpError, string, transaction } from './common.js'

export const inboxSchema = `
  CREATE TABLE IF NOT EXISTS webhook_inbox (
    id TEXT PRIMARY KEY, type TEXT NOT NULL, receivedAt TEXT NOT NULL
  ) STRICT;
`
export const deliverySchema = `
  CREATE TABLE IF NOT EXISTS webhook_outbox (
    id TEXT PRIMARY KEY, payload TEXT NOT NULL
  ) STRICT;
`

function key() {
  const secret = process.env.WEBHOOK_SECRET
  if (!secret || Buffer.byteLength(secret) < 32)
    throw new Error('Выполните npm run setup')
  return secret
}

export function signature(secret, timestamp, body) {
  return createHmac('sha256', secret)
    .update(timestamp + '.')
    .update(body)
    .digest()
}

export function receive(app, db, log, path, handlers) {
  const secret = key()
  const insert = db.prepare(
    'INSERT INTO webhook_inbox VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING',
  )
  app.post(
    path,
    express.raw({ type: 'application/json', limit: '16kb' }),
    (req, res) => {
      const timestamp = req.get('X-Webhook-Timestamp') ?? ''
      const provided = req.get('X-Webhook-Signature') ?? ''
      const now = Math.floor(Date.now() / 1000)
      if (
        !Buffer.isBuffer(req.body) ||
        !/^\d{10}$/.test(timestamp) ||
        Math.abs(now - Number(timestamp)) > 300 ||
        !/^[a-f0-9]{64}$/.test(provided) ||
        !timingSafeEqual(
          signature(secret, timestamp, req.body),
          Buffer.from(provided, 'hex'),
        )
      ) {
        throw new HttpError(401, 'Недействительная подпись вебхука')
      }
      let event
      try {
        event = JSON.parse(req.body.toString())
      } catch {
        throw new HttpError(400, 'Требуется корректный JSON')
      }
      const id = string(event?.id, 'ID события', 1, 128)
      const type = event?.type
      if (!Object.hasOwn(handlers, type))
        throw new HttpError(400, 'Неизвестный тип события')
      if (
        typeof event.createdAt !== 'string' ||
        !Number.isFinite(Date.parse(event.createdAt))
      ) {
        throw new HttpError(400, 'Некорректная дата события')
      }
      const handled = transaction(db, () => {
        if (!insert.run(id, type, new Date().toISOString()).changes)
          return false
        handlers[type](event)
        return true
      })
      log(handled ? 'webhook_received' : 'webhook_duplicate', {
        id,
        type,
        path,
      })
      res.status(204).end()
    },
  )
}

export function queueWebhook(db, type, fields) {
  const event = {
    ...fields,
    id: randomUUID(),
    type,
    createdAt: new Date().toISOString(),
  }
  db.prepare('INSERT INTO webhook_outbox VALUES (?, ?)').run(
    event.id,
    JSON.stringify(event),
  )
}

export function startWebhooks({ db, log }, endpoint) {
  const secret = key()
  const url = new URL(endpoint)
  const pending = db.prepare(
    'SELECT * FROM webhook_outbox ORDER BY rowid LIMIT 20',
  )
  const remove = db.prepare('DELETE FROM webhook_outbox WHERE id = ?')
  let running = false
  async function deliver() {
    if (running) return
    running = true
    try {
      for (const { id, payload } of pending.all()) {
        const timestamp = String(Math.floor(Date.now() / 1000))
        const response = await fetch(url, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(3000),
          headers: {
            'Content-Type': 'application/json',
            'X-Webhook-Timestamp': timestamp,
            'X-Webhook-Signature': signature(
              secret,
              timestamp,
              payload,
            ).toString('hex'),
          },
          body: payload,
        })
        await response.body?.cancel()
        if (!response.ok) throw new Error(`HTTP ${response.status} for ${id}`)
        remove.run(id)
        log('webhook_delivered', { id, path: url.pathname })
      }
    } catch (error) {
      log('webhook_retry', { path: url.pathname, message: error.message })
    } finally {
      running = false
    }
  }
  setInterval(deliver, 1500).unref()
  void deliver()
}
