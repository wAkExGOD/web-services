const { mkdirSync } = require('node:fs')
const { dirname } = require('node:path')
const { DatabaseSync } = require('node:sqlite')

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
  }
}

module.exports = { openStore }
