import { service, string, usersClient } from '../common.js'
import { inboxSchema, receive } from '../webhooks.js'

const runtime = service(
  'recommendations',
  `
  CREATE TABLE IF NOT EXISTS edges (
    id TEXT PRIMARY KEY, source TEXT NOT NULL, target TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS edges_source ON edges(source);
  CREATE INDEX IF NOT EXISTS edges_target ON edges(target);
  ${inboxSchema}
`,
  (app, db, log) =>
    receive(app, db, log, '/webhook/friends', {
      FRIEND_ADDED(event) {
        const id = string(event.friendshipId, 'ID дружбы', 1, 128)
        const source = string(event.requesterId, 'ID отправителя', 1, 128)
        const target = string(event.addresseeId, 'ID получателя', 1, 128)
        db.prepare(
          'INSERT INTO edges VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING',
        ).run(id, source, target)
      },
      FRIEND_REMOVED(event) {
        const id = string(event.friendshipId, 'ID дружбы', 1, 128)
        db.prepare('DELETE FROM edges WHERE id = ?').run(id)
      },
    }),
)
const { app, db } = runtime
const users = usersClient()
const recommendations = db.prepare(`
  WITH network(source, target) AS (
    SELECT source, target FROM edges
    UNION
    SELECT target, source FROM edges
  )
  SELECT other.target AS userId, count(*) AS mutualFriends
  FROM network own
  JOIN network other ON other.source = own.target
  WHERE own.source = :userId AND other.target <> :userId
    AND NOT EXISTS (SELECT 1 FROM network known WHERE known.source = :userId AND known.target = other.target)
  GROUP BY other.target
  ORDER BY mutualFriends DESC, userId
  LIMIT 30
`)
app.get('/recommendations', async (req, res) => {
  const rows = recommendations.all({ userId: req.userId })
  if (!rows.length) return res.json([])
  const result = await users(
    'getUsers',
    { ids: rows.map(({ userId }) => userId) },
    req,
  )
  const names = new Map(result.users.map(({ id, name }) => [id, name]))
  res.json(rows.map((row) => ({ ...row, name: names.get(row.userId) ?? null })))
})
runtime.start()
