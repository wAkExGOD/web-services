const { randomInt, randomUUID } = require('node:crypto')
const { EventEmitter, on } = require('node:events')
const {
  FLEET,
  SIZE,
  canPlace,
  cellKey,
  onBoard,
  shipCells,
  surroundingCells,
} = require('../fleet.mjs')
const { fail } = require('./errors')

const TURN_DURATION = 60_000
const CELLS = Array.from({ length: SIZE * SIZE }, (_, index) => ({
  row: Math.floor(index / SIZE),
  col: index % SIZE,
}))

function viewGame(game, userId) {
  const player = game.players.find(({ id }) => id === userId)
  if (!player) fail('FORBIDDEN', 'Только участники могут открыть партию.')

  return {
    id: game.id,
    revision: game.revision,
    status: game.status,
    hostId: game.players[0].id,
    players: game.players.map(({ id, name, fleet }) => ({
      id,
      name,
      ready: Boolean(fleet),
    })),
    turnId: game.turnId,
    turnDeadline:
      game.turnDeadline == null
        ? null
        : new Date(game.turnDeadline).toISOString(),
    winnerId: game.winnerId,
    yourFleet: player.fleet ?? [],
    shots: game.shots,
  }
}

function fleetIsValid(ships) {
  if (
    ships.length !== FLEET.length ||
    ships
      .map(({ length }) => length)
      .sort((a, b) => b - a)
      .some((length, i) => length !== FLEET[i])
  )
    return false
  return ships.every((ship, index) => canPlace(ship, ships.slice(0, index)))
}

function markedCells(shots) {
  return new Set(
    shots
      .flatMap((shot) => [shot, ...surroundingCells(shot.sunkCells)])
      .map(cellKey),
  )
}

function finishGame(game, winnerId = null) {
  game.status = 'FINISHED'
  game.winnerId = winnerId
  game.turnId = null
  game.turnDeadline = null
}

function placeShot(
  game,
  userId,
  target,
  { automatic = false, revision, turnDuration },
) {
  if (game.status !== 'ACTIVE') fail('GAME_INACTIVE', 'Сейчас партия не идёт.')
  if (game.turnId !== userId) fail('NOT_YOUR_TURN', 'Сейчас ход соперника.')
  if (
    !automatic &&
    ((revision != null && revision !== game.revision) ||
      Date.now() >= game.turnDeadline)
  ) {
    fail('TURN_EXPIRED', 'Время на этот выстрел истекло.')
  }
  if (!onBoard(target)) fail('BAD_USER_INPUT', 'Выберите клетку на поле.')

  const shots = game.shots.filter(({ playerId }) => playerId === userId)
  const isTarget = (cell) => cell.row === target.row && cell.col === target.col
  if (markedCells(shots).has(cellKey(target))) {
    fail('ALREADY_FIRED', 'Эта клетка уже отмечена.')
  }

  const opponent = game.players.find(({ id }) => id !== userId)
  const occupied = opponent.fleet.map(shipCells)
  const ship = occupied.find((cells) => cells.some(isTarget))
  const isHit = (cell) =>
    isTarget(cell) ||
    shots.some(({ row, col }) => row === cell.row && col === cell.col)
  const sunk = ship?.every(isHit)
  game.shots.push({
    playerId: userId,
    ...target,
    result: ship ? (sunk ? 'SUNK' : 'HIT') : 'MISS',
    sunkCells: sunk ? ship : [],
    automatic,
  })
  if (ship && occupied.every((cells) => cells.every(isHit))) {
    finishGame(game, userId)
    return
  }
  if (!ship) game.turnId = opponent.id
  game.turnDeadline = Date.now() + turnDuration
}

function createGames(store, { turnDuration = TURN_DURATION } = {}) {
  const events = new EventEmitter()
  const timers = new Map()
  const topic = (id) => `game:${id}`

  function read(id) {
    const row = store.readGame.get(id)
    if (!row) fail('NOT_FOUND', 'Партия не найдена. Проверьте ссылку.')
    return JSON.parse(row.state)
  }

  function participant(game, userId) {
    const player = game.players.find(({ id }) => id === userId)
    if (!player) fail('FORBIDDEN', 'Только участники могут открыть партию.')
    return player
  }

  function schedule(game, minDelay = 0) {
    clearTimeout(timers.get(game.id))
    timers.delete(game.id)
    if (game.status !== 'ACTIVE') return

    const timer = setTimeout(
      () => {
        try {
          const current = commit(game.id, (current) => {
            if (
              current.revision !== game.revision ||
              Date.now() < current.turnDeadline
            )
              return false
            const marked = markedCells(
              current.shots.filter(
                ({ playerId }) => playerId === current.turnId,
              ),
            )
            const available = CELLS.filter((cell) => !marked.has(cellKey(cell)))
            placeShot(
              current,
              current.turnId,
              available[randomInt(available.length)],
              {
                automatic: true,
                turnDuration,
              },
            )
            return true
          })
          if (current.revision === game.revision) schedule(current)
        } catch (error) {
          if (error.extensions?.code === 'NOT_FOUND') {
            timers.delete(game.id)
            return
          }
          console.error('Ошибка автоматического выстрела', error)
          schedule(game, 1000)
        }
      },
      Math.max(minDelay, game.turnDeadline - Date.now()),
    )
    timers.set(game.id, timer.unref())
  }

  function commit(id, action) {
    const { game, changed } = store.transaction(() => {
      const game = read(id)
      const changed = action(game)
      if (changed) {
        game.revision++
        store.saveGame.run(JSON.stringify(game), Date.now(), game.id)
      }
      return { game, changed }
    })
    if (changed) {
      schedule(game)
      events.emit(topic(id), game)
    }
    return game
  }

  function change(id, user, action) {
    return viewGame(commit(id, action), user.id)
  }

  function playerFor(user) {
    return { id: user.id, name: user.name, fleet: null }
  }

  return {
    resumeTimers() {
      for (const { state } of store.activeGames.all()) {
        const game = JSON.parse(state)
        if (game.turnDeadline == null) {
          commit(game.id, (saved) => {
            saved.turnDeadline ??= Date.now() + turnDuration
            return true
          })
        } else {
          schedule(game)
        }
      }
    },

    stopTimers() {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
    },

    list(user) {
      return store.listGames
        .all(user.id)
        .map(({ state }) => viewGame(JSON.parse(state), user.id))
    },

    get(id, user) {
      return viewGame(read(id), user.id)
    },

    create(user) {
      const game = {
        id: randomUUID(),
        revision: 1,
        status: 'SETUP',
        players: [playerFor(user)],
        turnId: null,
        turnDeadline: null,
        winnerId: null,
        shots: [],
      }
      store.insertGame.run(game.id, JSON.stringify(game), Date.now())
      return viewGame(game, user.id)
    },

    join(id, user) {
      return change(id, user, (game) => {
        if (game.players.some((player) => player.id === user.id)) return false
        if (game.players.length === 2 || game.status !== 'SETUP')
          fail('GAME_FULL', 'Место соперника уже занято.')
        game.players.push(playerFor(user))
        return true
      })
    },

    placeFleet(id, user, ships) {
      return change(id, user, (game) => {
        const player = participant(game, user.id)
        if (game.status !== 'SETUP')
          fail('GAME_ACTIVE', 'Сейчас расстановка закрыта.')
        if (!fleetIsValid(ships)) {
          fail(
            'INVALID_FLEET',
            'Нужны все десять кораблей. Они должны помещаться на поле и не касаться друг друга.',
          )
        }
        player.fleet = ships
        return true
      })
    },

    start(id, user) {
      return change(id, user, (game) => {
        if (game.players[0].id !== user.id)
          fail('FORBIDDEN', 'Начать бой может создатель партии.')
        if (
          game.status !== 'SETUP' ||
          game.players.length !== 2 ||
          game.players.some(({ fleet }) => !fleet)
        ) {
          fail('NOT_READY', 'Оба игрока должны подтвердить расстановку.')
        }
        game.status = 'ACTIVE'
        game.turnId = user.id
        game.turnDeadline = Date.now() + turnDuration
        return true
      })
    },

    end(id, user) {
      return change(id, user, (game) => {
        if (game.players[0].id !== user.id)
          fail('FORBIDDEN', 'Завершить игру может только создатель партии.')
        if (game.status === 'FINISHED') return false
        finishGame(game)
        return true
      })
    },

    fire(id, user, target, revision) {
      return change(id, user, (game) => {
        participant(game, user.id)
        placeShot(game, user.id, target, { turnDuration, revision })
        return true
      })
    },

    updates(id, user) {
      const game = read(id)
      participant(game, user.id)
      const stream = on(events, topic(id))
      let initial = true
      return {
        [Symbol.asyncIterator]() {
          return this
        },
        next() {
          if (!initial) return stream.next()
          initial = false
          return Promise.resolve({ value: [game], done: false })
        },
        return() {
          return stream.return()
        },
      }
    },
  }
}

module.exports = { createGames, viewGame }
