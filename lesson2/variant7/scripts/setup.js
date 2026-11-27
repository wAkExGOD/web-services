'use strict'

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const target = path.join(__dirname, '..', '.env')
try {
  fs.writeFileSync(
    target,
    `JWT_SECRET=${crypto.randomBytes(32).toString('hex')}\nPORT=8080\n`,
    {
      flag: 'wx',
      mode: 0o600,
    },
  )
  console.log(
    '.env создан со случайным JWT_SECRET. Далее: npm start и npm run token --silent.',
  )
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('.env уже существует и сохранён без изменений.')
}
