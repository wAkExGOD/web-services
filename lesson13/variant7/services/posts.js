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
import { deliverySchema, queueWebhook, startWebhooks } from '../webhooks.js'

const runtime = service(
  'posts',
  `
  CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY, authorId TEXT NOT NULL, text TEXT NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS likes (
    postId TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    userId TEXT NOT NULL, PRIMARY KEY(postId, userId)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY, postId TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    authorId TEXT NOT NULL, text TEXT NOT NULL, createdAt TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS comments_post ON comments(postId, createdAt);
  ${outboxSchema}
  ${deliverySchema}
`,
)
const { app, db } = runtime
const users = usersClient()
const select = `SELECT p.*, (SELECT count(*) FROM likes WHERE postId = p.id) AS likesCount,
  (SELECT count(*) FROM comments WHERE postId = p.id) AS commentsCount FROM posts p`
const getPost = (id) =>
  required(db.prepare(`${select} WHERE p.id = ?`).get(id), 'Пост не найден')
const member = (req) => users('getUser', { id: req.userId }, req)
function ownedPost(req) {
  const post = getPost(req.params.id)
  if (post.authorId !== req.userId)
    throw new HttpError(403, 'Изменять пост может только автор')
  return post
}

app.get('/posts', (req, res) =>
  res.json(db.prepare(`${select} ORDER BY createdAt DESC, id LIMIT 100`).all()),
)
app.get('/posts/:id', (req, res) => res.json(getPost(req.params.id)))
app.post('/posts', async (req, res) => {
  const text = string(req.body?.text, 'Пост', 1, 4000)
  await member(req)
  const now = new Date().toISOString()
  const id = randomUUID()
  transaction(db, () => {
    db.prepare('INSERT INTO posts VALUES (?, ?, ?, ?, ?)').run(
      id,
      req.userId,
      text,
      now,
      now,
    )
    queueWebhook(db, 'POST_PUBLISHED', { postId: id, authorId: req.userId })
  })
  res.status(201).json(getPost(id))
})
app.patch('/posts/:id', (req, res) => {
  const { id } = ownedPost(req)
  db.prepare('UPDATE posts SET text = ?, updatedAt = ? WHERE id = ?').run(
    string(req.body?.text, 'Пост', 1, 4000),
    new Date().toISOString(),
    id,
  )
  res.json(getPost(id))
})
app.delete('/posts/:id', (req, res) => {
  db.prepare('DELETE FROM posts WHERE id = ?').run(ownedPost(req).id)
  res.status(204).end()
})
app.put('/posts/:id/like', async (req, res) => {
  await member(req)
  const { id } = getPost(req.params.id)
  db.prepare('INSERT INTO likes VALUES (?, ?) ON CONFLICT DO NOTHING').run(
    id,
    req.userId,
  )
  res.json(getPost(id))
})
app.delete('/posts/:id/like', (req, res) => {
  const { id } = getPost(req.params.id)
  db.prepare('DELETE FROM likes WHERE postId = ? AND userId = ?').run(
    id,
    req.userId,
  )
  res.json(getPost(id))
})
app.get('/posts/:id/comments', (req, res) => {
  const { id } = getPost(req.params.id)
  res.json(
    db
      .prepare(
        'SELECT * FROM comments WHERE postId = ? ORDER BY createdAt DESC, id LIMIT 100',
      )
      .all(id),
  )
})
app.post('/posts/:id/comments', async (req, res) => {
  const text = string(req.body?.text, 'Комментарий', 1, 1000)
  await member(req)
  const comment = transaction(db, () => {
    const post = getPost(req.params.id)
    const result = db
      .prepare('INSERT INTO comments VALUES (?, ?, ?, ?, ?) RETURNING *')
      .get(randomUUID(), post.id, req.userId, text, new Date().toISOString())
    enqueue(db, 'POST_COMMENTED', post.authorId, req.userId, post.id)
    return result
  })
  res.status(201).json(comment)
})
startBroker(runtime)
startWebhooks(runtime, process.env.FRIENDS_WEBHOOK_URL)
runtime.start()
