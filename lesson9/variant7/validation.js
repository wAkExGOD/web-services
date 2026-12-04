const { GraphQLError, GraphQLScalarType } = require('graphql')

function badInput(message) {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } })
}

function parseId(value, field = 'id') {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw badInput(`${field} должен быть положительным целым ID.`)
  }
  return Number(value)
}

function validateLimit(value, max) {
  if (value < 1 || value > max) {
    throw badInput(`limit должен быть от 1 до ${max}.`)
  }
  return value
}

function parseDate(value) {
  const match =
    typeof value === 'string' &&
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{3}))?Z$/.exec(value)
  if (match) {
    const canonical = `${match[1]}.${match[2] ?? '000'}Z`
    const date = new Date(canonical)
    if (!Number.isNaN(date.getTime()) && date.toISOString() === canonical) {
      return canonical
    }
  }
  throw badInput(
    'DateTime должен содержать корректные дату и время в UTC с суффиксом Z.',
  )
}

const DateTime = new GraphQLScalarType({
  name: 'DateTime',
  serialize: parseDate,
  parseValue: parseDate,
})

function validateText(value, field, min, max) {
  const text = value.trim()
  if (text.length < min || text.length > max) {
    throw badInput(`Длина ${field} должна быть от ${min} до ${max} символов.`)
  }
  return text
}

function validateUrl(value) {
  const text = validateText(value, 'url', 1, 2048)
  const url = URL.parse(text)
  if (
    url &&
    ['http:', 'https:'].includes(url.protocol) &&
    !url.username &&
    !url.password
  ) {
    return url.href
  }
  throw badInput(
    'url должен быть абсолютным HTTP(S)-адресом без логина и пароля.',
  )
}

function validateSize(value, field) {
  if (value < 1) throw badInput(`${field} должен быть больше нуля.`)
  return value
}

function validateTags(tags) {
  if (tags.length > 10) throw badInput('Допустимо не больше 10 тегов.')
  return JSON.stringify([
    ...new Set(tags.map((tag) => validateText(tag, 'тега', 1, 32))),
  ])
}

function reference(db, table, value, field) {
  const id = parseId(value, field)
  if (!db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id)) {
    throw badInput(`${field} с таким ID не существует.`)
  }
  return id
}

function photoValues(input, db) {
  const validators = {
    url: validateUrl,
    title: (value) => validateText(value, 'title', 3, 120),
    description: (value) => validateText(value, 'description', 0, 1000),
    uploadedById: (value) => reference(db, 'users', value, 'uploadedById'),
    albumId: (value) =>
      value === null ? null : reference(db, 'albums', value, 'albumId'),
    width: (value) => validateSize(value, 'width'),
    height: (value) => validateSize(value, 'height'),
    tags: validateTags,
  }

  return Object.fromEntries(
    Object.entries(input).map(([field, value]) => {
      if (value === null && field !== 'albumId') {
        throw badInput(`Для ${field} нельзя передать null.`)
      }
      return [field, validators[field](value)]
    }),
  )
}

module.exports = {
  badInput,
  DateTime,
  parseDate,
  parseId,
  photoValues,
  validateLimit,
}
