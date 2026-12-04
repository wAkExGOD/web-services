const { join } = require('node:path')
const { createApplication } = require('./application')
const { DEFAULT_DB_PATH } = require('./store')

async function main() {
  const {
    JWT_SECRET,
    PORT = '4100',
    HOST = '127.0.0.1',
    DB_PATH = DEFAULT_DB_PATH,
  } = process.env
  if (!JWT_SECRET || Buffer.byteLength(JWT_SECRET, 'utf8') < 32) {
    throw new Error('Выполните npm run setup, чтобы создать JWT_SECRET.')
  }
  const port = Number(PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT должен быть целым числом от 1 до 65535.')
  }

  const app = await createApplication({
    secret: JWT_SECRET,
    dbPath: DB_PATH,
  })
  try {
    await app.listen(port, HOST)
    if (process.argv.includes('--build-client')) {
      const { build } = await import('vite')
      await build({ root: join(__dirname, '..', 'client') })
    }
  } catch (error) {
    await app.stop()
    if (error.code === 'EADDRINUSE') {
      throw new Error(
        `Порт ${port} занят. Остановите предыдущий сервер и повторите npm start.`,
      )
    }
    throw error
  }
  console.log(
    `Морской бой: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${port}/`,
  )
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      app.stop().catch((error) => {
        console.error(error.message)
        process.exitCode = 1
      })
    })
  }
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
