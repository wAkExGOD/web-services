import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { transaction } from '../common.js'
import { enqueue, outboxSchema } from '../events.js'

test('событие сохраняется вместе с бизнес-операцией и откатывается при ошибке', (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(outboxSchema)
  db.exec('CREATE TABLE comments(id TEXT PRIMARY KEY)')

  function save(id, crash = false) {
    transaction(db, () => {
      db.prepare('INSERT INTO comments VALUES (?)').run(id)
      enqueue(db, 'POST_COMMENTED', 'author', 'reader', 'post')
      if (crash) throw new Error('rollback')
    })
  }
  assert.throws(() => save('a', true), /rollback/)
  assert.equal(db.prepare('SELECT * FROM outbox').all().length, 0)
  assert.equal(db.prepare('SELECT * FROM comments').all().length, 0)
  save('a')
  const row = db.prepare('SELECT * FROM outbox').get()
  const event = JSON.parse(row.payload)
  assert.equal(event.id, row.id)
  assert.equal(event.type, 'POST_COMMENTED')
  assert.equal(event.recipientId, 'author')
  assert.equal(db.prepare('SELECT id FROM comments').get().id, 'a')

  enqueue(db, 'POST_COMMENTED', 'author', 'author', 'post')
  assert.equal(db.prepare('SELECT * FROM outbox').all().length, 1)
})
