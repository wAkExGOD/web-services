'use strict'

const { badRequest } = require('../errors')

function decodeImage(input) {
  const image = Buffer.from(input.imageBase64, 'base64')
  if (
    image.toString('base64') !== input.imageBase64 ||
    image.length === 0 ||
    image.length > 2097152
  ) {
    badRequest('Некорректный Base64 или размер фотографии превышает 2 MiB.')
  }
  const png = image
    .subarray(0, 8)
    .equals(Buffer.from('89504e470d0a1a0a', 'hex'))
  const jpeg =
    image.length >= 4 &&
    image[0] === 0xff &&
    image[1] === 0xd8 &&
    image[2] === 0xff &&
    image.subarray(-2).equals(Buffer.from('ffd9', 'hex'))
  if (!(input.mimeType === 'image/png' ? png : jpeg)) {
    badRequest('Сигнатура файла не соответствует указанному PNG/JPEG.')
  }
  return image
}

module.exports = { decodeImage }
