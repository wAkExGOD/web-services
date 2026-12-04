const DataLoader = require('dataloader')

const MAX_COMMENTS = 20

function batch(load) {
  return new DataLoader(
    async (ids) => load(ids, ids.map(() => '?').join(', ')),
    {
      maxBatchSize: 500,
    },
  )
}

function loadById(db, table) {
  return batch((ids, placeholders) => {
    const rows = db
      .prepare(`SELECT * FROM ${table} WHERE id IN (${placeholders})`)
      .all(...ids)
    const byId = new Map(rows.map((row) => [row.id, row]))
    return ids.map((id) => byId.get(id) ?? null)
  })
}

function loadLists(db, select) {
  return batch((ids, placeholders) => {
    const rows = db.prepare(select(placeholders)).all(...ids)
    const byPhoto = new Map(ids.map((id) => [id, []]))
    for (const row of rows) byPhoto.get(row.photoId).push(row)
    return ids.map((id) => byPhoto.get(id))
  })
}

function createLoaders(db) {
  return {
    users: loadById(db, 'users'),
    albums: loadById(db, 'albums'),
    comments: loadLists(
      db,
      (placeholders) => `
      SELECT * FROM (
        SELECT *, ROW_NUMBER() OVER (
          PARTITION BY photoId ORDER BY createdAt DESC, id DESC
        ) AS position
        FROM comments WHERE photoId IN (${placeholders})
      )
      WHERE position <= ${MAX_COMMENTS}
      ORDER BY photoId, position
    `,
    ),
    commentsCount: batch((ids, placeholders) => {
      const rows = db
        .prepare(
          `
        SELECT photoId, COUNT(*) AS count
        FROM comments WHERE photoId IN (${placeholders})
        GROUP BY photoId
      `,
        )
        .all(...ids)
      const byPhoto = new Map(rows.map((row) => [row.photoId, row.count]))
      return ids.map((id) => byPhoto.get(id) ?? 0)
    }),
    permissions: loadLists(
      db,
      (placeholders) => `
      SELECT * FROM permissions WHERE photoId IN (${placeholders})
      ORDER BY photoId, id
    `,
    ),
  }
}

module.exports = { createLoaders, MAX_COMMENTS }
