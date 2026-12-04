const { MAX_COMMENTS } = require('./loaders')
const {
  createPhoto,
  deletePhoto,
  getPhoto,
  listPhotos,
  updatePhoto,
} = require('./photos')
const { DateTime, validateLimit } = require('./validation')

const resolvers = {
  DateTime,
  Query: {
    photo: (_, { id }, { db }) => getPhoto(db, id),
    photos: (_, args, { db }) => listPhotos(db, args),
  },
  Mutation: {
    createPhoto: (_, { input }, { db }) => createPhoto(db, input),
    updatePhoto: (_, { id, input }, { db }) => updatePhoto(db, id, input),
    deletePhoto: (_, { id }, { db }) => deletePhoto(db, id),
  },
  Photo: {
    tags: (photo) => JSON.parse(photo.tags),
    uploader: (photo, _, { loaders }) => loaders.users.load(photo.uploadedById),
    album: (photo, _, { loaders }) =>
      photo.albumId === null ? null : loaders.albums.load(photo.albumId),
    commentsCount: (photo, _, { loaders }) =>
      loaders.commentsCount.load(photo.id),
    comments: async (photo, { limit }, { loaders }) => {
      validateLimit(limit, MAX_COMMENTS)
      return (await loaders.comments.load(photo.id)).slice(0, limit)
    },
    permissions: (photo, _, { loaders }) => loaders.permissions.load(photo.id),
  },
  Album: {
    owner: (album, _, { loaders }) => loaders.users.load(album.ownerId),
  },
  Comment: {
    author: (comment, _, { loaders }) => loaders.users.load(comment.authorId),
  },
  Permission: {
    user: (permission, _, { loaders }) => loaders.users.load(permission.userId),
  },
}

module.exports = { resolvers }
