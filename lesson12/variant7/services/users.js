import { grpc, social, service, identity, required, string } from '../common.js'
import { startBroker } from '../events.js'

const runtime = service(
  'users',
  `
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, bio TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY, type TEXT NOT NULL, recipientId TEXT NOT NULL,
    actorId TEXT NOT NULL, entityId TEXT NOT NULL, createdAt TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS notification_inbox ON notifications(recipientId, createdAt DESC);
`,
)
const { app, db, record, log } = runtime
db.function('fold_case', (value) => value.toLowerCase())
const profile = (id) =>
  required(
    db.prepare('SELECT * FROM profiles WHERE id = ?').get(id),
    'Профиль не найден. Создайте его через PUT /me',
  )

app.get('/me', (req, res) => res.json(profile(req.userId)))
app.put('/me', (req, res) => {
  const name = string(req.body?.name, 'Имя', 2, 64)
  const bio = string(req.body?.bio ?? '', 'О себе', 0, 500)
  res.json(
    db
      .prepare(
        `
    INSERT INTO profiles VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, bio = excluded.bio RETURNING *
  `,
      )
      .get(req.userId, name, bio),
  )
})
app.get('/notifications', (req, res) => {
  res.json(
    db
      .prepare(
        'SELECT * FROM notifications WHERE recipientId = ? ORDER BY createdAt DESC, id LIMIT 100',
      )
      .all(req.userId),
  )
})

function rpc(operation, handler) {
  return async (call, callback) => {
    const start = performance.now()
    try {
      const userId = await identity(call.metadata.get('authorization')[0])
      const result = handler(call.request, userId)
      record('grpc', operation, grpc.status.OK, start)
      callback(null, result)
    } catch (error) {
      const codes = {
        400: grpc.status.INVALID_ARGUMENT,
        401: grpc.status.UNAUTHENTICATED,
        404: grpc.status.NOT_FOUND,
        503: grpc.status.UNAVAILABLE,
      }
      const code = codes[error.status] ?? grpc.status.INTERNAL
      record('grpc', operation, code, start)
      callback({
        code,
        message: codes[error.status] ? error.message : 'Внутренняя ошибка',
      })
    }
  }
}

const rpcServer = new grpc.Server()
rpcServer.addService(social.Users.service, {
  getUser: rpc('GetUser', ({ id }) => profile(id)),
  searchUsers: rpc('SearchUsers', ({ query }, userId) => ({
    users: db
      .prepare(
        `
      SELECT * FROM profiles WHERE id <> ? AND instr(fold_case(name), ?) > 0
      ORDER BY name, id LIMIT 30
    `,
      )
      .all(userId, string(query, 'Поиск', 1, 64).toLowerCase()),
  })),
})
rpcServer.bindAsync(
  process.env.GRPC_BIND ?? '0.0.0.0:50051',
  grpc.ServerCredentials.createInsecure(),
  (error, port) => {
    if (error) throw error
    log('grpc_listening', { port })
  },
)
const insert = db.prepare(
  'INSERT INTO notifications VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
)
startBroker(runtime, (event) => {
  insert.run(
    event.id,
    event.type,
    event.recipientId,
    event.actorId,
    event.entityId,
    event.createdAt,
  )
})
runtime.start()
