import { randomUUID } from 'node:crypto'
import {
  HttpError,
  required,
  service,
  string,
  transaction,
  usersClient,
} from '../common.js'
import { enqueue, outboxSchema, startBroker } from '../events.js'

const runtime = service(
  'friends',
  `
  CREATE TABLE IF NOT EXISTS friendships (
    id TEXT PRIMARY KEY, low TEXT NOT NULL, high TEXT NOT NULL,
    requesterId TEXT NOT NULL, addresseeId TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('PENDING','ACCEPTED')),
    createdAt TEXT NOT NULL, UNIQUE(low, high)
  ) STRICT;
  ${outboxSchema}
`,
)
const { app, db } = runtime
const users = usersClient()
const fields = 'id, requesterId, addresseeId, status, createdAt'
const find = (req) =>
  required(
    db
      .prepare(
        `
  SELECT ${fields} FROM friendships WHERE id = ? AND (requesterId = ? OR addresseeId = ?)
`,
      )
      .get(req.params.id, req.userId, req.userId),
    'Заявка не найдена',
  )

app.get('/people', async (req, res) => {
  const result = await users(
    'searchUsers',
    { query: string(req.query.q, 'Поиск', 1, 64) },
    req,
  )
  res.json(result.users)
})
app.get('/friends', (req, res) => {
  const status = req.query.status ?? 'ACCEPTED'
  if (!['ACCEPTED', 'PENDING'].includes(status))
    throw new HttpError(400, 'Неизвестный статус')
  res.json(
    db
      .prepare(
        `
    SELECT ${fields} FROM friendships
    WHERE status = ? AND (requesterId = ? OR addresseeId = ?)
    ORDER BY createdAt DESC, id
  `,
      )
      .all(status, req.userId, req.userId),
  )
})
app.post('/friends', async (req, res) => {
  const target = string(req.body?.userId, 'ID пользователя', 1, 128)
  if (target === req.userId) throw new HttpError(400, 'Нельзя добавить себя')
  await Promise.all(
    [req.userId, target].map((id) => users('getUser', { id }, req)),
  )
  const result = transaction(db, () => {
    const [low, high] = [req.userId, target].sort()
    const row = db
      .prepare(
        `
      INSERT INTO friendships VALUES (?, ?, ?, ?, ?, 'PENDING', ?)
      ON CONFLICT(low, high) DO NOTHING RETURNING ${fields}
    `,
      )
      .get(
        randomUUID(),
        low,
        high,
        req.userId,
        target,
        new Date().toISOString(),
      )
    if (!row) throw new HttpError(409, 'Заявка или дружба уже существует')
    enqueue(db, 'FRIEND_REQUESTED', target, req.userId, row.id)
    return row
  })
  res.status(201).json(result)
})
app.post('/friends/:id/accept', (req, res) => {
  const result = transaction(db, () => {
    const current = find(req)
    if (current.addresseeId !== req.userId)
      throw new HttpError(403, 'Принять заявку может только получатель')
    if (current.status === 'ACCEPTED') return current
    const accepted = db
      .prepare(
        `UPDATE friendships SET status = 'ACCEPTED' WHERE id = ? RETURNING ${fields}`,
      )
      .get(current.id)
    enqueue(db, 'FRIEND_ACCEPTED', current.requesterId, req.userId, current.id)
    return accepted
  })
  res.json(result)
})
app.delete('/friends/:id', (req, res) => {
  db.prepare('DELETE FROM friendships WHERE id = ?').run(find(req).id)
  res.status(204).end()
})
startBroker(runtime)
runtime.start()
