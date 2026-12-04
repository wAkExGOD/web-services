const { mkdirSync } = require('node:fs')
const { dirname, join } = require('node:path')
const { DatabaseSync } = require('node:sqlite')

const DEFAULT_DB_PATH = join(__dirname, '..', 'data', 'battleship.sqlite')

function openStore(filename) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true })
  const db = new DatabaseSync(filename)
  db.exec(`
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user'
    ) STRICT;

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL,
      refresh_hash TEXT NOT NULL UNIQUE,
      refresh_expires_at INTEGER NOT NULL,
      UNIQUE (user_id, device_id)
    ) STRICT;

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY NOT NULL,
      state TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    ) STRICT;
  `)

  return {
    close: () => db.close(),
    addUser: db.prepare(`
      INSERT INTO users (name, password_hash) VALUES (?, ?)
      ON CONFLICT (name) DO NOTHING
      RETURNING id, name, role
    `),
    userByName: db.prepare(
      'SELECT id, name, password_hash, role FROM users WHERE name = ?',
    ),
    startSession: db.prepare(`
      INSERT INTO sessions (id, user_id, device_id, refresh_hash, refresh_expires_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (user_id, device_id) DO UPDATE SET
        id = excluded.id,
        refresh_hash = excluded.refresh_hash,
        refresh_expires_at = excluded.refresh_expires_at
    `),
    sessionByRefresh: db.prepare(`
      SELECT sessions.id AS session_id, users.id, users.name, users.role
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE refresh_hash = ? AND device_id = ? AND refresh_expires_at > ?
    `),
    rotateSession: db.prepare(`
      UPDATE sessions SET refresh_hash = ?, refresh_expires_at = ?
      WHERE id = ? AND refresh_hash = ? AND refresh_expires_at > ?
    `),
    activeSession: db.prepare(`
      SELECT device_id FROM sessions
      WHERE id = ? AND user_id = ? AND refresh_expires_at > ?
    `),
    endSession: db.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?'),
    insertGame: db.prepare('INSERT INTO games VALUES (?, ?, ?)'),
    readGame: db.prepare('SELECT state FROM games WHERE id = ?'),
    resetGames: db.prepare('DELETE FROM games'),
    activeGames: db.prepare(
      "SELECT state FROM games WHERE json_extract(state, '$.status') = 'ACTIVE'",
    ),
    saveGame: db.prepare(
      'UPDATE games SET state = ?, updated_at = ? WHERE id = ?',
    ),
    listGames: db.prepare(`
      SELECT state FROM games
      WHERE EXISTS (
        SELECT 1 FROM json_each(state, '$.players')
        WHERE json_extract(value, '$.id') = ?
      )
      ORDER BY updated_at DESC, id
    `),
    transaction(work) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = work()
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  }
}

module.exports = { DEFAULT_DB_PATH, openStore }
