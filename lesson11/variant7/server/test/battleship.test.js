const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { test } = require('node:test')
const { createClient } = require('graphql-ws')
const WebSocket = require('ws')
const {
  SIZE,
  cellKey,
  shipCells,
  surroundingCells,
} = require('../../fleet.mjs')
const { createApplication } = require('../application')
const { createGames } = require('../games')
const { openStore } = require('../store')

const password = 'test-password'
const fleet = [
  [0, 0, 4],
  [0, 6, 3],
  [2, 0, 3],
  [2, 5, 2],
  [4, 0, 2],
  [4, 4, 2],
  [6, 0, 1],
  [6, 2, 1],
  [8, 0, 1],
  [8, 2, 1],
].map(([row, col, length]) => ({ row, col, length, direction: 'HORIZONTAL' }))
const reflected = fleet.map((ship) => ({
  ...ship,
  col: 10 - ship.col - ship.length,
}))
const state = `id revision status turnId winnerId players { id name ready }
  turnDeadline serverTime
  yourFleet { row col length direction }
  shots { playerId row col result automatic sunkCells { row col } }`

async function fixture(t) {
  const app = await createApplication({
    dbPath: ':memory:',
    secret: randomBytes(32).toString('hex'),
  })
  t.after(() => app.stop())
  const port = await app.listen(0)

  async function send(query, variables, token) {
    const response = await fetch(`http://127.0.0.1:${port}/graphql`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify({ query, variables }),
    })
    assert.equal(response.status, 200)
    return response.json()
  }

  async function gql(query, variables, token) {
    const result = await send(query, variables, token)
    assert.equal(result.errors, undefined, JSON.stringify(result))
    return result.data
  }

  async function rejects(query, variables, token, code) {
    const result = await send(query, variables, token)
    assert.equal(
      result.errors?.[0]?.extensions?.code,
      code,
      JSON.stringify(result),
    )
  }

  async function account(name, deviceId) {
    await gql(
      'mutation($input: CredentialsInput!) { register(input: $input) { id } }',
      {
        input: { name, password },
      },
    )
    return login(name, deviceId)
  }

  async function login(name, deviceId) {
    const { login } = await gql(
      `mutation($input: LoginInput!) {
      login(input: $input) { user { id name } accessToken refreshToken }
    }`,
      { input: { name, password, deviceId } },
    )
    return login
  }

  function watch(token, id) {
    const client = createClient({
      url: `ws://127.0.0.1:${port}/graphql`,
      webSocketImpl: WebSocket,
      connectionParams: token ? { authorization: `Bearer ${token}` } : {},
      retryAttempts: 0,
    })
    t.after(() => client.dispose())
    return client.iterate({
      query: `subscription($id: ID!) { gameUpdated(id: $id) { ${state} } }`,
      variables: { id },
    })
  }

  return { gql, rejects, account, login, watch }
}

test(
  'JWT-ротация и выход относятся только к одному устройству',
  { timeout: 15000 },
  async (t) => {
    const { gql, rejects, account, login } = await fixture(t)
    const laptop = await account('Капитан', 'laptop')
    const phone = await login('Капитан', 'phone')
    assert.notEqual(laptop.refreshToken, phone.refreshToken)
    const me = '{ me { id name } }'
    await rejects(me, {}, undefined, 'UNAUTHENTICATED')
    await rejects(me, {}, laptop.refreshToken, 'UNAUTHENTICATED')

    const refresh = `mutation($input: RefreshInput!) {
    refresh(input: $input) { accessToken refreshToken }
  }`
    const input = { deviceId: 'laptop', refreshToken: laptop.refreshToken }
    await rejects(
      refresh,
      { input: { ...input, deviceId: 'phone' } },
      undefined,
      'INVALID_REFRESH_TOKEN',
    )
    const { refresh: rotated } = await gql(refresh, { input })
    assert.notEqual(rotated.refreshToken, laptop.refreshToken)
    await rejects(refresh, { input }, undefined, 'INVALID_REFRESH_TOKEN')

    assert.equal(
      (await gql('mutation { logout }', {}, rotated.accessToken)).logout,
      true,
    )
    await rejects(me, {}, rotated.accessToken, 'UNAUTHENTICATED')
    assert.equal((await gql(me, {}, phone.accessToken)).me.id, phone.user.id)
  },
)

test(
  'два игрока получают личные поля и ходы по WebSocket до победы',
  { timeout: 20000 },
  async (t) => {
    const { gql, rejects, account, watch } = await fixture(t)
    const [host, guest, outsider] = await Promise.all([
      account('Первый', 'one'),
      account('Второй', 'two'),
      account('Третий', 'three'),
    ])
    const { createGame: game } = await gql(
      `mutation { createGame { ${state} } }`,
      {},
      host.accessToken,
    )
    const room = { id: game.id }
    const gameQuery = `query($id: ID!) { game(id: $id) { ${state} } }`
    const join = 'mutation($id: ID!) { joinGame(id: $id) { id } }'
    const start = 'mutation($id: ID!) { startGame(id: $id) { status turnId } }'
    const place = `mutation($id: ID!, $ships: [ShipInput!]!) {
    placeFleet(id: $id, ships: $ships) { ${state} }
  }`
    const fire = `mutation($id: ID!, $row: Int!, $col: Int!, $revision: Int) {
    fire(id: $id, row: $row, col: $col, revision: $revision) { ${state} }
  }`

    await rejects(gameQuery, room, outsider.accessToken, 'FORBIDDEN')
    await assert.rejects(
      watch(undefined, game.id).next(),
      (error) => error.code === 4403,
    )
    const forbiddenUpdate = await watch(outsider.accessToken, game.id).next()
    assert.equal(forbiddenUpdate.value.errors[0].extensions.code, 'FORBIDDEN')
    assert.equal(forbiddenUpdate.value.data, undefined)
    await rejects(start, room, host.accessToken, 'NOT_READY')
    await gql(join, room, guest.accessToken)
    await rejects(join, room, outsider.accessToken, 'GAME_FULL')

    const incoming = watch(guest.accessToken, game.id)
    const update = async () => (await incoming.next()).value.data.gameUpdated
    assert.equal((await update()).status, 'SETUP')
    const collision = fleet.map((ship, index) =>
      index === 1 ? { ...ship, col: 4 } : ship,
    )
    await rejects(
      place,
      { ...room, ships: collision },
      host.accessToken,
      'INVALID_FLEET',
    )
    await gql(place, { ...room, ships: fleet }, host.accessToken)
    const hostReady = await update()
    assert.equal(hostReady.players[0].ready, true)
    assert.deepEqual(hostReady.yourFleet, [])

    await gql(place, { ...room, ships: reflected }, guest.accessToken)
    assert.deepEqual((await update()).yourFleet, reflected)
    await rejects(start, room, guest.accessToken, 'FORBIDDEN')
    await gql(start, room, host.accessToken)
    const started = await update()
    assert.equal(started.status, 'ACTIVE')
    assert.equal(started.turnId, host.user.id)
    const remaining =
      Date.parse(started.turnDeadline) - Date.parse(started.serverTime)
    assert.ok(remaining > 59_000 && remaining <= 60_000)
    await rejects(
      fire,
      { ...room, row: 0, col: 0, revision: started.revision - 1 },
      host.accessToken,
      'TURN_EXPIRED',
    )
    await rejects(
      fire,
      { ...room, row: 0, col: 0 },
      guest.accessToken,
      'NOT_YOUR_TURN',
    )

    await gql(fire, { ...room, row: 0, col: 0 }, host.accessToken)
    const miss = await update()
    assert.equal(miss.shots.at(-1).result, 'MISS')
    assert.equal(miss.turnId, guest.user.id)
    await gql(fire, { ...room, row: 0, col: 0 }, guest.accessToken)
    const hit = await update()
    assert.equal(hit.shots.at(-1).result, 'HIT')
    assert.equal(hit.turnId, guest.user.id)
    await rejects(
      fire,
      { ...room, row: 0, col: 0 },
      guest.accessToken,
      'ALREADY_FIRED',
    )
    await gql(fire, { ...room, row: 1, col: 0 }, guest.accessToken)
    assert.equal((await update()).turnId, host.user.id)

    const [firstShip, ...otherShips] = reflected
    for (const cell of shipCells(firstShip)) {
      await gql(fire, { ...room, ...cell }, host.accessToken)
    }
    await rejects(
      fire,
      { ...room, row: 1, col: 5 },
      host.accessToken,
      'ALREADY_FIRED',
    )
    for (const cell of otherShips.flatMap(shipCells)) {
      await gql(fire, { ...room, ...cell }, host.accessToken)
    }
    let final
    for (let index = 0; index < 20; index++) final = await update()
    assert.equal(final.status, 'FINISHED')
    assert.equal(final.winnerId, host.user.id)
    assert.equal(final.turnId, null)
    assert.equal(final.turnDeadline, null)
    assert.equal(final.shots.at(-1).result, 'SUNK')
    assert.equal(final.shots.at(-1).automatic, false)
    assert.deepEqual(final.yourFleet, reflected)
    assert.deepEqual(
      (await gql(gameQuery, room, host.accessToken)).game.yourFleet,
      fleet,
    )
    await rejects(
      fire,
      { ...room, row: 1, col: 0 },
      host.accessToken,
      'GAME_INACTIVE',
    )
    await incoming.return()
  },
)

test(
  'только создатель завершает партию и соперник получает итог по WebSocket',
  { timeout: 15000 },
  async (t) => {
    const { gql, rejects, account, watch } = await fixture(t)
    const [host, guest] = await Promise.all([
      account('Создатель', 'host'),
      account('Приглашённый', 'guest'),
    ])
    const { createGame } = await gql(
      'mutation { createGame { id } }',
      {},
      host.accessToken,
    )
    const room = { id: createGame.id }
    await gql(
      'mutation($id: ID!) { joinGame(id: $id) { id } }',
      room,
      guest.accessToken,
    )
    const place = `mutation($id: ID!, $ships: [ShipInput!]!) {
      placeFleet(id: $id, ships: $ships) { id }
    }`
    await gql(place, { ...room, ships: fleet }, host.accessToken)
    await gql(place, { ...room, ships: reflected }, guest.accessToken)
    await gql(
      'mutation($id: ID!) { startGame(id: $id) { id } }',
      room,
      host.accessToken,
    )

    const updates = watch(guest.accessToken, room.id)
    const started = (await updates.next()).value.data.gameUpdated
    assert.equal(started.status, 'ACTIVE')
    assert.ok(started.turnDeadline)
    const end = `mutation($id: ID!) { endGame(id: $id) { ${state} } }`
    await rejects(end, room, guest.accessToken, 'FORBIDDEN')
    await gql(end, room, host.accessToken)

    const finished = (await updates.next()).value.data.gameUpdated
    assert.equal(finished.status, 'FINISHED')
    assert.equal(finished.revision, started.revision + 1)
    assert.equal(finished.winnerId, null)
    assert.equal(finished.turnId, null)
    assert.equal(finished.turnDeadline, null)
    assert.equal(
      (await gql(end, room, host.accessToken)).endGame.revision,
      finished.revision,
    )
    await rejects(
      'mutation($id: ID!) { fire(id: $id, row: 0, col: 0) { id } }',
      room,
      host.accessToken,
      'GAME_INACTIVE',
    )
    await updates.return()
  },
)

test(
  'при восстановлении просроченного хода автоспуск обходит обстрелянные клетки и соседей потопленных кораблей',
  { timeout: 5000 },
  async (t) => {
    const store = openStore(':memory:')
    const games = createGames(store)
    t.after(() => {
      games.stopTimers()
      store.close()
    })

    const [shooter, opponent] = [
      { id: 1, name: 'Стрелок', fleet },
      { id: 2, name: 'Соперник', fleet: reflected },
    ]
    const sunk = reflected.slice(0, -1).map(shipCells)
    const [lastCell] = shipCells(reflected.at(-1))
    const reserved = new Set(
      [lastCell, ...sunk.flat(), ...sunk.flatMap(surroundingCells)].map(
        cellKey,
      ),
    )
    const shots = []
    for (let row = 0; row < SIZE; row++) {
      for (let col = 0; col < SIZE; col++) {
        if (!reserved.has(cellKey({ row, col }))) {
          shots.push({
            playerId: shooter.id,
            row,
            col,
            result: 'MISS',
            sunkCells: [],
          })
        }
      }
    }
    for (const cells of sunk) {
      cells.forEach((cell, index) => {
        const last = index === cells.length - 1
        shots.push({
          playerId: shooter.id,
          ...cell,
          result: last ? 'SUNK' : 'HIT',
          sunkCells: last ? cells : [],
        })
      })
    }
    const game = {
      id: 'existing-game',
      revision: 90,
      status: 'ACTIVE',
      players: [shooter, opponent],
      turnId: shooter.id,
      turnDeadline: Date.now() - 1,
      winnerId: null,
      shots,
    }
    store.insertGame.run(game.id, JSON.stringify(game), Date.now())
    const updates = games.updates(game.id, opponent)
    t.after(() => updates.return())
    await updates.next()

    const pending = updates.next()
    const watchdog = setTimeout(() => updates.return(), 2000)
    t.after(() => clearTimeout(watchdog))
    games.resumeTimers()

    const { value, done } = await pending
    assert.equal(done, false, 'по истечении времени публикуется новый снимок')
    const [finished] = value
    assert.equal(finished.revision, game.revision + 1)
    assert.equal(finished.status, 'FINISHED')
    assert.equal(finished.winnerId, shooter.id)
    assert.equal(finished.turnDeadline, null)
    assert.deepEqual(finished.shots.at(-1), {
      playerId: shooter.id,
      ...lastCell,
      result: 'SUNK',
      sunkCells: [lastCell],
      automatic: true,
    })
  },
)
