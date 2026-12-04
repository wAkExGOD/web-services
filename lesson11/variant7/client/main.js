import '@fontsource-variable/manrope'
import './styles.css'
import { FLEET, canPlace, randomFleet, shipCells } from '../fleet.mjs'
import { api } from './api'
import {
  CREATE,
  END,
  FIRE,
  GET_GAME,
  JOIN,
  LOGIN,
  LOGOUT,
  ME,
  MY_GAMES,
  PLACE,
  REGISTER,
  START,
} from './operations'
import { paint } from './view'

const root = document.querySelector('#app')
const rules = document.querySelector('#rules')
const queryGameId = () => new URL(location.href).searchParams.get('game')
const state = {
  user: null,
  game: null,
  games: [],
  mode: 'login',
  draft: [],
  pending: 4,
  direction: 'HORIZONTAL',
  invite: queryGameId(),
  booting: api.hasSession(),
  busy: false,
  connected: false,
  notice: '',
  error: '',
}
let unsubscribe
let noticeTimer
let localDeadline = 0

function syncClock({ turnDeadline, serverTime }) {
  localDeadline = turnDeadline
    ? performance.now() + Date.parse(turnDeadline) - Date.parse(serverTime)
    : 0
}

function updateCountdown() {
  const timer = root.querySelector('#turn-clock')
  if (!timer) return
  const seconds = Math.max(
    0,
    Math.ceil((localDeadline - performance.now()) / 1000),
  )
  const label = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  if (timer.textContent === label) return
  timer.textContent = label
  timer.classList.toggle('urgent', seconds <= 10)
  if (seconds === 0) {
    root
      .querySelectorAll(
        '#enemy-board .cell:not(:disabled), [data-action="random-shot"]',
      )
      .forEach((button) => {
        button.disabled = true
      })
  }
}

function render() {
  paint(root, state)
  updateCountdown()
}

function setRoute(id, replace = false) {
  const url = new URL(location.href)
  if (id) url.searchParams.set('game', id)
  else url.searchParams.delete('game')
  if (url.href !== location.href)
    history[replace ? 'replaceState' : 'pushState']({}, '', url)
  state.invite = id
}

function notify(message) {
  clearTimeout(noticeTimer)
  state.notice = message
  render()
  noticeTimer = setTimeout(() => {
    state.notice = ''
    const toast = root.querySelector('.toast')
    toast.classList.remove('visible')
    toast.textContent = ''
  }, 2700)
}

function disconnectGame() {
  unsubscribe?.()
  unsubscribe = undefined
  state.connected = false
}

function resetSession(message = '') {
  disconnectGame()
  api.forgetSession()
  Object.assign(state, {
    user: null,
    game: null,
    games: [],
    mode: 'login',
    error: message,
    notice: '',
  })
  render()
}

function showError(error) {
  const message = error?.message || 'Не удалось связаться с сервером.'
  if (
    ['UNAUTHENTICATED', 'INVALID_REFRESH_TOKEN'].includes(
      api.errorCode(error),
    ) &&
    state.user
  ) {
    resetSession(message)
  } else {
    state.error = message
    render()
  }
}

async function run(action) {
  if (state.busy) return
  state.busy = true
  state.error = ''
  render()
  try {
    await action()
  } catch (error) {
    showError(error)
  } finally {
    state.busy = false
    render()
  }
}

function applyGame(game) {
  if (state.game?.id !== game.id || state.game.revision >= game.revision) return
  state.game = game
  syncClock(game)
  render()
}

function openSubscription(id) {
  unsubscribe?.()
  unsubscribe = api.watch(id, applyGame, async (error) => {
    if (state.game?.id !== id) return
    state.connected = false
    if (api.errorCode(error) === 'TOKEN_EXPIRED') {
      try {
        const { game } = await api.query(GET_GAME, { id })
        if (state.game?.id === id) {
          applyGame(game)
          openSubscription(id)
        }
      } catch (refreshError) {
        showError(refreshError)
      }
    } else {
      showError(error)
    }
  })
}

function enterGame(game, replace = false) {
  disconnectGame()
  Object.assign(state, { game, draft: [], pending: 4, direction: 'HORIZONTAL' })
  syncClock(game)
  setRoute(game.id, replace)
  openSubscription(game.id)
  render()
}

async function lobby(replace = false) {
  disconnectGame()
  state.game = null
  setRoute(null, replace)
  const { myGames } = await api.query(MY_GAMES)
  state.games = myGames
  render()
}

async function restoreRoute() {
  const id = queryGameId()
  if (!id) {
    await lobby(true)
    return
  }
  try {
    const { joinGame } = await api.mutate(JOIN, { id })
    enterGame(joinGame, true)
  } catch (error) {
    if (['NOT_FOUND', 'GAME_FULL'].includes(api.errorCode(error)))
      await lobby(true)
    throw error
  }
}

async function signOut() {
  try {
    await api.mutate(LOGOUT)
  } catch (error) {
    if (
      !['UNAUTHENTICATED', 'TOKEN_EXPIRED', 'INVALID_REFRESH_TOKEN'].includes(
        api.errorCode(error),
      )
    )
      throw error
  }
  setRoute(null, true)
  resetSession()
}

function selectShip() {
  const hasShip = (length) =>
    FLEET.filter((value) => value === length).length >
    state.draft.filter((ship) => ship.length === length).length
  if (!hasShip(state.pending)) state.pending = FLEET.find(hasShip) ?? 4
}

function rotate() {
  state.direction = state.direction === 'HORIZONTAL' ? 'VERTICAL' : 'HORIZONTAL'
  render()
}

async function copyInvite() {
  const field = document.querySelector('#invite-link')
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(field.value)
    else {
      field.select()
      if (!document.execCommand('copy')) throw new Error()
    }
    notify('Ссылка скопирована')
  } catch {
    field.focus()
    field.select()
  }
}

const actions = {
  rules: () => rules.showModal(),
  home: () => {
    if (state.user) return run(lobby)
    setRoute(null)
    render()
  },
  'login-mode': () => {
    state.mode = 'login'
    state.error = ''
    render()
  },
  'register-mode': () => {
    state.mode = 'register'
    state.error = ''
    render()
  },
  dismiss: () => {
    state.error = ''
    render()
  },
  logout: () => run(signOut),
  create: () =>
    run(async () => enterGame((await api.mutate(CREATE)).createGame)),
  open: (button) =>
    run(async () =>
      enterGame((await api.query(GET_GAME, { id: button.dataset.id })).game),
    ),
  copy: copyInvite,
  rotate,
  length: (button) => {
    state.pending = Number(button.dataset.length)
    render()
  },
  random: () => {
    state.draft = randomFleet()
    render()
  },
  undo: () => {
    state.pending = state.draft.pop().length
    render()
  },
  ready: () =>
    run(async () => {
      const { placeFleet } = await api.mutate(PLACE, {
        id: state.game.id,
        ships: state.draft,
      })
      applyGame(placeFleet)
    }),
  start: () =>
    run(async () => {
      const { startGame } = await api.mutate(START, { id: state.game.id })
      applyGame(startGame)
    }),
  'end-game': () => {
    if (!window.confirm('Завершить партию для обоих игроков без победителя?'))
      return
    run(async () => {
      const { endGame } = await api.mutate(END, { id: state.game.id })
      applyGame(endGame)
    })
  },
  'random-shot': () => {
    const cells = root.querySelectorAll('#enemy-board .cell:not(:disabled)')
    cells[Math.floor(Math.random() * cells.length)]?.click()
  },
}

function cellFrom(button) {
  return { row: Number(button.dataset.row), col: Number(button.dataset.col) }
}

function placeAt(cell) {
  const ship = { ...cell, length: state.pending, direction: state.direction }
  if (!canPlace(ship, state.draft)) {
    notify('Корабль должен помещаться на поле и не касаться других кораблей')
    return
  }
  state.draft.push(ship)
  selectShip()
  render()
}

root.addEventListener('click', (event) => {
  const control = event.target.closest('[data-action]')
  if (control) {
    event.preventDefault()
    if (state.busy && !['rules', 'dismiss'].includes(control.dataset.action))
      return
    actions[control.dataset.action]?.(control)
    return
  }
  const button = event.target.closest('.cell:not(:disabled)')
  if (!button || state.busy) return
  const cell = cellFrom(button)
  if (button.closest('#your-board')) placeAt(cell)
  else
    run(async () => {
      const { id, revision } = state.game
      const { fire } = await api.mutate(FIRE, { id, revision, ...cell })
      applyGame(fire)
    })
})

root.addEventListener('submit', (event) => {
  if (event.target.id !== 'credentials') return
  event.preventDefault()
  const { name, password } = Object.fromEntries(new FormData(event.target))
  run(async () => {
    if (state.mode === 'register')
      await api.mutate(REGISTER, { input: { name, password } }, false)
    const { login } = await api.mutate(
      LOGIN,
      { input: { name, password, deviceId: api.deviceId() } },
      false,
    )
    api.saveSession(login)
    state.user = login.user
    await restoreRoute()
  })
})

function removePreview() {
  root
    .querySelectorAll('.preview, .invalid')
    .forEach((cell) => cell.classList.remove('preview', 'invalid'))
}

function preview(event) {
  const button = event.target.closest('#your-board[data-select="true"] .cell')
  removePreview()
  if (!button) return
  const ship = {
    ...cellFrom(button),
    length: state.pending,
    direction: state.direction,
  }
  const style = canPlace(ship, state.draft) ? 'preview' : 'invalid'
  for (const { row, col } of shipCells(ship)) {
    root
      .querySelector(`#your-board [data-row="${row}"][data-col="${col}"]`)
      ?.classList.add(style)
  }
}

root.addEventListener('pointerover', preview)
root.addEventListener('focusin', preview)
document.addEventListener('keydown', (event) => {
  if (
    event.code === 'KeyR' &&
    !event.repeat &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !rules.open &&
    root.querySelector('#your-board[data-select="true"]')
  ) {
    if (event.target.matches?.('input')) return
    event.preventDefault()
    rotate()
  }
})
window.addEventListener('game-connection', ({ detail }) => {
  if (!state.game) return
  state.connected = detail
  const badge = root.querySelector('.stream')
  if (badge) {
    badge.classList.toggle('online', detail)
    badge.textContent = detail ? 'В эфире' : 'Соединение…'
  }
})
window.addEventListener('session-ended', () =>
  resetSession('Сессия истекла. Войдите снова.'),
)
window.addEventListener('popstate', () => {
  state.invite = queryGameId()
  if (state.user) run(restoreRoute)
  else render()
})

async function boot() {
  render()
  if (!state.booting) return
  try {
    const { me } = await api.query(ME)
    state.user = me
    await restoreRoute()
  } catch (error) {
    if (!state.user && api.errorCode(error) === 'UNAUTHENTICATED')
      resetSession(error.message)
    else showError(error)
  } finally {
    state.booting = false
    render()
  }
}

setInterval(updateCountdown, 250)
boot()
