'use strict'

const fs = require('node:fs')
const path = require('node:path')

try {
  const [file, title] = process.argv.slice(2)
  if (!file)
    throw new Error(
      'Укажите PNG/JPEG: npm run photo --silent -- /путь/photo.png "Название"',
    )
  const mimeType = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
  }[path.extname(file).toLowerCase()]
  if (!mimeType)
    throw new Error('Поддерживаются расширения .png, .jpg и .jpeg.')
  if (fs.statSync(file).size > 2097152)
    throw new Error('Размер фотографии превышает 2 MiB.')
  const image = fs.readFileSync(file)
  console.log(
    JSON.stringify(
      {
        title: title || path.basename(file),
        description: '',
        fileName: path.basename(file),
        mimeType,
        imageBase64: image.toString('base64'),
      },
      null,
      2,
    ),
  )
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
