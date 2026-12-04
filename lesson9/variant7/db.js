const { mkdirSync } = require('node:fs')
const { dirname } = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { seed } = require('./seed')

function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.function('fold_case', { deterministic: true }, (text) =>
    text.toLowerCase(),
  )
  db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE')
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        avatarUrl TEXT NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS albums (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        ownerId INTEGER NOT NULL REFERENCES users(id)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS photos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        uploadedAt TEXT NOT NULL,
        uploadedById INTEGER NOT NULL REFERENCES users(id),
        albumId INTEGER REFERENCES albums(id),
        width INTEGER NOT NULL CHECK (width > 0),
        height INTEGER NOT NULL CHECK (height > 0),
        tags TEXT NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY,
        photoId INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
        text TEXT NOT NULL,
        authorId INTEGER NOT NULL REFERENCES users(id),
        createdAt TEXT NOT NULL
      ) STRICT;

      CREATE TABLE IF NOT EXISTS permissions (
        id INTEGER PRIMARY KEY,
        photoId INTEGER NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
        userId INTEGER NOT NULL REFERENCES users(id),
        level TEXT NOT NULL CHECK (level IN ('VIEW', 'EDIT')),
        UNIQUE (photoId, userId)
      ) STRICT;

      CREATE INDEX IF NOT EXISTS photos_date ON photos(uploadedAt, id);
      CREATE INDEX IF NOT EXISTS photos_title ON photos(fold_case(title), id);
      CREATE INDEX IF NOT EXISTS photos_uploader ON photos(uploadedById, uploadedAt, id);
      CREATE INDEX IF NOT EXISTS comments_photo ON comments(photoId, createdAt DESC, id DESC);
    `)
    if (db.prepare('PRAGMA user_version').get().user_version === 0) {
      seed(db)
      db.exec('PRAGMA user_version = 1')
    }
    db.exec('COMMIT')
    return db
  } catch (error) {
    db.exec('ROLLBACK')
    db.close()
    throw error
  }
}

module.exports = { openDatabase }
