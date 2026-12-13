import { writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

try {
  writeFileSync(
    new URL('../.env', import.meta.url),
    `WEBHOOK_SECRET=${randomBytes(32).toString('hex')}\n`,
    { flag: 'wx', mode: 0o600 },
  )
  console.log('Создан .env для подписи вебхуков.')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('.env уже существует.')
}
