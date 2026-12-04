const galleries = [
  {
    name: 'Город',
    description: 'Улицы, площади и архитектура.',
    titles: [
      'Утренняя площадь',
      'Городской мост',
      'Старый трамвай',
      'Свет в окнах',
      'Вечерний проспект',
      'Красная крыша',
      'Двор после дождя',
      'Часы на башне',
      'Каменная арка',
      'Рынок в субботу',
    ],
  },
  {
    name: 'Природа',
    description: 'Снимки с прогулок по лесу и у воды.',
    titles: [
      'Белый туман',
      'Сосновый лес',
      'Тихое озеро',
      'Лесная тропа',
      'Августовский луг',
      'Берег реки',
      'Ветер в поле',
      'Закат над озером',
      'Снежная ветка',
      'Городской мост',
    ],
  },
  {
    name: 'Путешествия',
    description: 'Дороги, станции и виды из поездок.',
    titles: [
      'Станция на рассвете',
      'Дорога к горам',
      'Осенний вокзал',
      'Синий вагон',
      'Горный перевал',
      'Дальний берег',
      'Ночной поезд',
      'Северный порт',
      'Площадь у вокзала',
      'Городской мост',
    ],
  },
]

function seed(db) {
  const people = ['Анна', 'Михаил', 'Ирина', 'Денис']
  const addUser = db.prepare('INSERT INTO users VALUES (?, ?, ?)')
  people.forEach((name, index) => {
    const id = index + 1
    addUser.run(id, name, `https://example.com/avatars/${id}.jpg`)
  })

  const addAlbum = db.prepare('INSERT INTO albums VALUES (?, ?, ?, ?)')
  const addPhoto = db.prepare(`
    INSERT INTO photos (url, title, description, uploadedAt, uploadedById, albumId, width, height, tags)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    RETURNING id
  `)
  const addComment = db.prepare(`
    INSERT INTO comments (photoId, text, authorId, createdAt) VALUES (?, ?, ?, ?)
  `)
  const addPermission = db.prepare(`
    INSERT INTO permissions (photoId, userId, level) VALUES (?, ?, ?)
  `)
  const texts = [
    'Интересная композиция.',
    'Красивый свет!',
    'Хорошо пойман момент.',
  ]

  galleries.forEach(({ name, description, titles }, index) => {
    const albumId = index + 1
    addAlbum.run(albumId, name, description, albumId)
    titles.forEach((title, position) => {
      const number = index * titles.length + position + 1
      const uploadedById = (position % people.length) + 1
      const nextUser = (uploadedById % people.length) + 1
      const uploadedAt = new Date(
        Date.UTC(2025, index, 1 + Math.floor(position / 2), 12),
      )
      const { id } = addPhoto.get(
        `https://example.com/photos/${number}.jpg`,
        title,
        description,
        uploadedAt.toISOString(),
        uploadedById,
        albumId,
        1200,
        800,
        JSON.stringify([name.toLowerCase()]),
      )
      texts.slice(0, number % 4).forEach((text, commentIndex) => {
        addComment.run(
          id,
          text,
          ((uploadedById + commentIndex) % people.length) + 1,
          new Date(
            uploadedAt.getTime() + (commentIndex + 1) * 3600000,
          ).toISOString(),
        )
      })
      addPermission.run(id, uploadedById, 'EDIT')
      addPermission.run(id, nextUser, 'VIEW')
    })
  })
}

module.exports = { seed }
