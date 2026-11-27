'use strict'

const { DatabaseSync } = require('node:sqlite')
const fs = require('node:fs')
const path = require('node:path')

const metadataColumns = `id, title, description, file_name AS fileName, mime_type AS mimeType,
  length(image) AS size, created_at AS createdAt, updated_at AS updatedAt`

function openStore(databasePath) {
  if (databasePath !== ':memory:')
    fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true })
  const db = new DatabaseSync(databasePath)
  db.exec(fs.readFileSync(path.join(__dirname, 'database.sql'), 'utf8'))
  const list = db.prepare(`SELECT ${metadataColumns} FROM photos ORDER BY id`)
  const get = db.prepare(
    `SELECT ${metadataColumns}, image FROM photos WHERE id = ?`,
  )
  const insert = db.prepare(`INSERT INTO photos
    (title, description, file_name, mime_type, image, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
  const update = db.prepare(
    'UPDATE photos SET title = ?, description = ?, updated_at = ? WHERE id = ?',
  )
  const remove = db.prepare('DELETE FROM photos WHERE id = ?')
  const store = {
    list: () => list.all(),
    get(id) {
      const row = get.get(id)
      if (!row) return undefined
      const { image, ...metadata } = row
      return { ...metadata, imageBase64: Buffer.from(image).toString('base64') }
    },
    create(input, image) {
      const now = new Date().toISOString()
      const result = insert.run(
        input.title,
        input.description || '',
        input.fileName,
        input.mimeType,
        image,
        now,
        now,
      )
      return store.get(Number(result.lastInsertRowid))
    },
    update(id, input, current) {
      update.run(
        input.title ?? current.title,
        input.description ?? current.description,
        new Date().toISOString(),
        id,
      )
      return store.get(id)
    },
    remove: (id) => remove.run(id),
    close: () => db.close(),
  }
  return store
}

module.exports = { openStore }
