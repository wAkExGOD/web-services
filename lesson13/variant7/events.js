import { randomUUID } from 'node:crypto'
import amqp from 'amqplib'

const queue = 'social.notifications'

export const outboxSchema = `
  CREATE TABLE IF NOT EXISTS outbox (
    id TEXT PRIMARY KEY, payload TEXT NOT NULL
  ) STRICT;
`

export function enqueue(db, type, recipientId, actorId, entityId) {
  if (recipientId === actorId && type !== 'SSO_LOGIN') return
  const notification = {
    id: randomUUID(),
    type,
    recipientId,
    actorId,
    entityId,
    createdAt: new Date().toISOString(),
  }
  db.prepare('INSERT INTO outbox VALUES (?, ?)').run(
    notification.id,
    JSON.stringify(notification),
  )
}

export function startBroker(
  { db, log, messages, broker },
  consume,
  publish = !consume,
) {
  let connection
  let channel
  let busy = false
  async function connect() {
    connection = await amqp.connect(
      process.env.AMQP_URL ?? 'amqp://social:local-social@localhost',
      { timeout: 2000 },
    )
    connection.on('error', (error) =>
      log('broker_error', { message: error.message }),
    )
    connection.on('close', () => {
      connection = undefined
      channel = undefined
      broker.set(0)
    })
    channel = await connection.createConfirmChannel()
    channel.on('error', (error) =>
      log('broker_error', { message: error.message }),
    )
    channel.on('close', () => {
      channel = undefined
      broker.set(0)
    })
    await channel.assertQueue(queue, { durable: true })
    if (consume) {
      const consumerChannel = channel
      await consumerChannel.consume(queue, (message) => {
        if (!message) return
        let event
        try {
          event = JSON.parse(message.content.toString())
          if (
            ![
              'id',
              'type',
              'recipientId',
              'actorId',
              'entityId',
              'createdAt',
            ].every((key) => typeof event?.[key] === 'string')
          )
            throw new Error('Некорректное уведомление')
        } catch (error) {
          messages.inc({ result: 'invalid' })
          log('message_discarded', { message: error.message })
          consumerChannel.nack(message, false, false)
          return
        }
        try {
          consume(event)
          consumerChannel.ack(message)
          messages.inc({ result: 'consumed' })
          log('message_consumed', { id: message.properties.messageId })
        } catch (error) {
          messages.inc({ result: 'consume_error' })
          log('consume_error', { message: error.message })
          // При закрытии канала брокер вернёт неподтверждённое сообщение в очередь.
          consumerChannel.close().catch(() => {})
        }
      })
    }
    broker.set(1)
    log('broker_connected')
  }

  async function tick() {
    if (busy) return
    busy = true
    try {
      if (!channel) {
        if (connection) await connection.close()
        await connect()
      }
      if (publish) {
        const batch = db
          .prepare('SELECT id, payload FROM outbox ORDER BY rowid LIMIT 20')
          .all()
        for (const { id, payload } of batch) {
          channel.sendToQueue(queue, Buffer.from(payload), {
            persistent: true,
            messageId: id,
          })
          await channel.waitForConfirms()
          db.prepare('DELETE FROM outbox WHERE id = ?').run(id)
          messages.inc({ result: 'published' })
          log('message_published', { id })
        }
      }
    } catch (error) {
      broker.set(0)
      messages.inc({ result: 'broker_error' })
      log('broker_retry', { message: error.message })
      await connection?.close().catch(() => {})
    } finally {
      busy = false
    }
  }
  tick()
  setInterval(tick, 1500).unref()
}
