'use strict'

const { loadConfig } = require('./config')
const { openStore } = require('./db')
const { createApp } = require('./app')

function start() {
  const config = loadConfig()
  const store = openStore(config.databasePath)
  const server = createApp({ store, secret: config.secret }).listen(
    config.port,
    '127.0.0.1',
    () => {
      console.log(
        `Photo Gallery API: http://localhost:${server.address().port}/photos`,
      )
    },
  )
  server.on('error', (error) => {
    store.close()
    console.error(error.message)
    process.exitCode = 1
  })
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => store.close()))
  }
}

if (require.main === module) {
  try {
    start()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}

module.exports = { start }
