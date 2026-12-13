import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import grpc from '@grpc/grpc-js'
import { loadSync } from '@grpc/proto-loader'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { Registry, Counter, Gauge, collectDefaultMetrics } from 'prom-client'

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function string(value, label, min, max) {
  if (
    typeof value !== 'string' ||
    value.trim().length < min ||
    value.trim().length > max
  ) {
    throw new HttpError(400, `${label}: от ${min} до ${max} символов`)
  }
  return value.trim()
}

export function required(row, message = 'Запись не найдена') {
  if (!row) throw new HttpError(404, message)
  return row
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

const issuer = process.env.OIDC_ISSUER ?? 'http://localhost:8280/realms/social'
const jwks = createRemoteJWKSet(
  new URL(process.env.OIDC_JWKS ?? `${issuer}/protocol/openid-connect/certs`),
)

export async function identity(header) {
  const match = /^Bearer (\S+)$/i.exec(header ?? '')
  if (match) {
    try {
      const { payload } = await jwtVerify(match[1], jwks, {
        issuer,
        audience: 'social-api',
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp'],
      })
      if (payload.typ === 'Bearer') return payload.sub
    } catch (error) {
      if (error.code === 'ERR_JWKS_TIMEOUT' || !error.code) {
        throw new HttpError(503, 'Сервис OAuth2 временно недоступен')
      }
    }
  }
  throw new HttpError(401, 'Требуется действующий OAuth2 access-токен')
}

const { social } = grpc.loadPackageDefinition(
  loadSync(fileURLToPath(new URL('./users.proto', import.meta.url)), {
    defaults: true,
  }),
)
export { grpc, social }

export function usersClient() {
  const client = new social.Users(
    process.env.USERS_GRPC ?? '127.0.0.1:50051',
    grpc.credentials.createInsecure(),
  )
  return async (method, body, req) => {
    const metadata = new grpc.Metadata()
    metadata.set('authorization', req.get('authorization'))
    return new Promise((resolve, reject) => {
      client[method](
        body,
        metadata,
        { deadline: Date.now() + 2000 },
        (error, value) => {
          if (!error) return resolve(value)
          const codes = {
            [grpc.status.NOT_FOUND]: 404,
            [grpc.status.UNAUTHENTICATED]: 401,
            [grpc.status.INVALID_ARGUMENT]: 400,
          }
          reject(
            new HttpError(
              codes[error.code] ?? 503,
              codes[error.code]
                ? error.details
                : 'Сервис пользователей недоступен',
            ),
          )
        },
      )
    })
  }
}

export function service(name, sql, installWebhooks) {
  const path = process.env.DB_PATH ?? `/data/${name}.sqlite`
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
  db.exec(sql)
  const app = express()
  app.disable('x-powered-by')
  const register = new Registry()
  collectDefaultMetrics({ register })
  const requests = new Counter({
    name: 'social_requests_total',
    help: 'Completed requests',
    labelNames: ['transport', 'operation', 'status'],
    registers: [register],
  })
  const messages = new Counter({
    name: 'social_messages_total',
    help: 'Broker processing results',
    labelNames: ['result'],
    registers: [register],
  })
  const broker = new Gauge({
    name: 'social_rabbitmq_connected',
    help: 'RabbitMQ connection state',
    registers: [register],
  })
  const log = (event, fields = {}) =>
    console.log(
      JSON.stringify({
        time: new Date().toISOString(),
        service: name,
        event,
        ...fields,
      }),
    )
  function record(transport, operation, status, start) {
    requests.inc({ transport, operation, status })
    log('request', {
      transport,
      operation,
      status,
      durationMs: Math.round(performance.now() - start),
    })
  }
  app.use((req, res, next) => {
    const start = performance.now()
    const method = req.method
    res.once('finish', () =>
      record(
        'http',
        `${method} ${req.route?.path ?? 'unmatched'}`,
        res.statusCode,
        start,
      ),
    )
    next()
  })
  app.get('/health', (_, res) => {
    db.prepare('SELECT 1').get()
    res.json({ status: 'ok', service: name })
  })
  app.get('/metrics', async (_, res) =>
    res.type(register.contentType).send(await register.metrics()),
  )
  installWebhooks?.(app, db, log)
  app.use(express.json({ limit: '16kb' }))
  app.use(async (req, res, next) => {
    req.userId = await identity(req.get('authorization'))
    next()
  })
  return {
    app,
    db,
    log,
    messages,
    broker,
    record,
    start() {
      app.use((req, res) =>
        res.status(404).json({ error: 'Маршрут не найден' }),
      )
      app.use((error, req, res, next) => {
        if (res.headersSent) return next(error)
        const status = error.status ?? 500
        if (status === 500) log('error', { message: error.message })
        res
          .status(status)
          .json({ error: status === 500 ? 'Внутренняя ошибка' : error.message })
      })
      const server = app.listen(
        Number(process.env.PORT ?? 3000),
        process.env.HOST ?? '0.0.0.0',
      )
      server.on('listening', () =>
        log('listening', { port: server.address().port }),
      )
    },
  }
}
