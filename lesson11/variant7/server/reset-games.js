const { existsSync } = require('node:fs')
const { DEFAULT_DB_PATH, openStore } = require('./store')

function main() {
  const { DB_PATH = DEFAULT_DB_PATH } = process.env
  if (!existsSync(DB_PATH)) {
    console.log('Файл базы не найден. Сбрасывать нечего.')
    return
  }

  const store = openStore(DB_PATH)
  try {
    const { changes } = store.resetGames.run()
    console.log(`Удалено партий: ${changes}. Пользователи и сессии сохранены.`)
  } finally {
    store.close()
  }
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
