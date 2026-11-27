'use strict'

const { HttpError } = require('../errors')
const { decodeImage } = require('../utils/image')

class PhotoController {
  constructor(store) {
    this.store = store
  }

  findPhoto(id) {
    const photo = this.store.get(id)
    if (!photo) {
      throw new HttpError(
        404,
        'PHOTO_NOT_FOUND',
        `Фотография ${id} не найдена.`,
      )
    }
    return photo
  }

  getPhotos(req, res) {
    const photos = this.store.list()
    res.json(photos)
  }

  getOnePhoto(req, res) {
    const photo = this.findPhoto(req.photoId)
    res.json(photo)
  }

  createPhoto(req, res) {
    const image = decodeImage(req.body)
    const photo = this.store.create(req.body, image)
    res.location(`/photos/${photo.id}`).status(201).json(photo)
  }

  updatePhoto(req, res) {
    const current = this.findPhoto(req.photoId)
    const photo = this.store.update(req.photoId, req.body, current)
    res.json(photo)
  }

  deletePhoto(req, res) {
    this.findPhoto(req.photoId)
    this.store.remove(req.photoId)
    res.json({ id: req.photoId, deleted: true })
  }
}

module.exports = PhotoController
