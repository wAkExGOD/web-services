'use strict'

const { Router } = require('express')
const PhotoController = require('../controller/photo.controller')
const {
  validateBody,
  validatePhotoId,
} = require('../middleware/validation.middleware')

function createPhotoRouter(store) {
  const router = Router({ caseSensitive: true, strict: true })
  const photoController = new PhotoController(store)

  router.param('id', validatePhotoId)

  router.get('/photos', photoController.getPhotos.bind(photoController))
  router.post(
    '/photos',
    validateBody('CreatePhoto'),
    photoController.createPhoto.bind(photoController),
  )
  router.get('/photos/:id', photoController.getOnePhoto.bind(photoController))
  router.patch(
    '/photos/:id',
    validateBody('UpdatePhoto'),
    photoController.updatePhoto.bind(photoController),
  )
  router.delete(
    '/photos/:id',
    photoController.deletePhoto.bind(photoController),
  )

  return router
}

module.exports = createPhotoRouter
