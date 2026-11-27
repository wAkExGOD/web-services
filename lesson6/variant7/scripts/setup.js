const { randomBytes } = require('node:crypto')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')

try {
  writeFileSync(
    join(__dirname, '..', '.env'),
    `JWT_SECRET=${randomBytes(32).toString('hex')}\nPORT=8080\n`,
    {
      flag: 'wx',
      mode: 0o600,
    },
  )
  console.log('.env создан. Для запуска выполните npm start.')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('.env уже существует.')
}
