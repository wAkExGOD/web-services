const {
  badInput,
  parseId,
  photoValues,
  validateLimit,
} = require('./validation')

const SORT_COLUMNS = {
  UPLOADED_AT: 'uploadedAt',
  TITLE: 'fold_case(title)',
}

function decodeCursor(cursor, field, direction) {
  try {
    if (!/^[\w-]{1,2048}$/.test(cursor)) throw new Error()
    const position = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    )
    if (
      position?.field === field &&
      position.direction === direction &&
      typeof position.value === 'string' &&
      Number.isSafeInteger(position.id) &&
      position.id > 0
    ) {
      return position
    }
  } catch {
    // Ошибка формата возвращается так же, как несовпадение сортировки.
  }
  throw badInput(
    'after должен быть курсором предыдущей страницы с той же сортировкой.',
  )
}

function listPhotos(db, { filter, sort, limit, after }) {
  validateLimit(limit, 50)
  const { field = 'UPLOADED_AT', direction = 'DESC' } = sort ?? {}
  const column = SORT_COLUMNS[field]
  const conditions = []
  const params = []
  const { titleContains, uploadedById, from, to } = filter ?? {}

  if (titleContains?.trim()) {
    conditions.push('instr(fold_case(title), ?) > 0')
    params.push(titleContains.trim().toLowerCase())
  }
  if (uploadedById != null) {
    conditions.push('uploadedById = ?')
    params.push(parseId(uploadedById, 'uploadedById'))
  }
  if (from && to && from > to)
    throw badInput('from должен быть раньше или равен to.')
  if (from) {
    conditions.push('uploadedAt >= ?')
    params.push(from)
  }
  if (to) {
    conditions.push('uploadedAt <= ?')
    params.push(to)
  }
  if (after != null) {
    const { value, id } = decodeCursor(after, field, direction)
    const operator = direction === 'ASC' ? '>' : '<'
    conditions.push(`(${column}, id) ${operator} (?, ?)`)
    params.push(value, id)
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const rows = db
    .prepare(
      `
    SELECT *, ${column} AS cursorValue FROM photos
    ${where}
    ORDER BY ${column} ${direction}, id ${direction}
    LIMIT ?
  `,
    )
    .all(...params, limit + 1)

  const nodes = rows.slice(0, limit)
  const last = nodes.at(-1)
  const endCursor = last
    ? Buffer.from(
        JSON.stringify({
          field,
          direction,
          value: last.cursorValue,
          id: last.id,
        }),
      ).toString('base64url')
    : null
  return { nodes, pageInfo: { endCursor, hasNextPage: rows.length > limit } }
}

function getPhoto(db, id) {
  return (
    db.prepare('SELECT * FROM photos WHERE id = ?').get(parseId(id)) ?? null
  )
}

function savePhoto(db, sql, params) {
  try {
    return db.prepare(sql).get(...params) ?? null
  } catch (error) {
    if (error.errcode === 2067)
      throw badInput('Фотография с таким URL уже существует.')
    throw error
  }
}

function createPhoto(db, input) {
  const values = {
    ...photoValues(input, db),
    uploadedAt: new Date().toISOString(),
  }
  const fields = Object.keys(values)
  return savePhoto(
    db,
    `INSERT INTO photos (${fields.join(', ')})
     VALUES (${fields.map(() => '?').join(', ')}) RETURNING *`,
    Object.values(values),
  )
}

function updatePhoto(db, id, input) {
  const changes = photoValues(input, db)
  const fields = Object.keys(changes)
  if (fields.length === 0) return getPhoto(db, id)
  return savePhoto(
    db,
    `UPDATE photos SET ${fields.map((field) => `${field} = ?`).join(', ')}
     WHERE id = ? RETURNING *`,
    [...Object.values(changes), parseId(id)],
  )
}

function deletePhoto(db, id) {
  return (
    db.prepare('DELETE FROM photos WHERE id = ?').run(parseId(id)).changes === 1
  )
}

module.exports = { createPhoto, deletePhoto, getPhoto, listPhotos, updatePhoto }
