const { join } = require('node:path')
const { createApp } = require('./app')
const { openStore } = require('./db')

const {
  JWT_SECRET,
  PORT = '8080',
  DB_PATH = join(__dirname, 'data', 'auth.sqlite'),
} = process.env

if (
  typeof JWT_SECRET !== 'string' ||
  Buffer.byteLength(JWT_SECRET, 'utf8') < 32
) {
  console.error(
    'JWT_SECRET должен содержать минимум 32 байта. Выполните npm run setup.',
  )
  process.exit(1)
}

const port = Number(PORT)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('PORT должен быть целым числом от 1 до 65535.')
  process.exit(1)
}

const app = createApp(openStore(DB_PATH), JWT_SECRET)
app.listen(port, '127.0.0.1', (error) => {
  if (error) {
    console.error(error.message)
    process.exitCode = 1
    return
  }
  console.log(`JWT API: http://127.0.0.1:${port}`)
})
