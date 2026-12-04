import {
  FLEET,
  LETTERS,
  SIZE,
  cellKey,
  shipCells,
  surroundingCells,
} from '../fleet.mjs'

const punctuation = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const escape = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => punctuation[char])
const coordinates = ({ row, col }) => LETTERS[col] + (row + 1)
const disabled = (value) => (value ? 'disabled' : '')
const statusName = {
  SETUP: 'Расстановка',
  ACTIVE: 'В бою',
  FINISHED: 'Завершена',
}
const shipNames = { 4: 'Линкор', 3: 'Крейсер', 2: 'Эсминец', 1: 'Катер' }
const shotName = { MISS: 'Промах', HIT: 'Попадание', SUNK: 'Потоплен' }

function header({ user }) {
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <a class="brand" href="/" data-action="home"><span class="brand-icon" aria-hidden="true"></span>Морской бой</a>
        <div class="topbar-actions">
          <button class="button quiet" data-action="rules">Правила</button>
          ${
            user
              ? `<span class="account"><span class="avatar" aria-hidden="true">${escape(user.name[0].toUpperCase())}</span><span>${escape(user.name)}</span></span>
          <button class="button quiet sign-out" data-action="logout">Выйти</button>`
              : ''
          }
        </div>
      </div>
    </header>`
}

function accountPage(state) {
  const registering = state.mode === 'register'
  return `
    <div class="entry">
      <section class="sea hero">
        <div class="hero-copy">
          <h1>Морской <br />бой<span>.</span></h1>
          <p>Расставь флот, пригласи соперника и проведи бой в реальном времени.</p>
        </div>
      </section>
      <section class="panel auth-card">
        <div class="switcher" aria-label="Вход или регистрация">
          <button class="tab" data-action="login-mode" aria-pressed="${!registering}">Вход</button>
          <button class="tab" data-action="register-mode" aria-pressed="${registering}">Регистрация</button>
        </div>
        <h2>${registering ? 'Создать аккаунт' : 'Войти в игру'}</h2>
        <p class="muted">${state.invite ? 'Войди, чтобы присоединиться к партии по приглашению.' : registering ? 'Выбери имя, которое увидит соперник.' : 'Войди, чтобы создать партию или продолжить бой.'}</p>
        <form id="credentials">
          <label>Имя<input name="name" autocomplete="username" maxlength="64" required placeholder="Имя игрока" /></label>
          <label>Пароль<input name="password" type="password" autocomplete="${registering ? 'new-password' : 'current-password'}" placeholder="Минимум 8 символов" minlength="8" required /></label>
          ${state.error ? `<p class="form-error" role="alert">${escape(state.error)}</p>` : ''}
          <button class="button primary wide" ${disabled(state.busy)}>${state.busy ? 'Подождите…' : registering ? 'Зарегистрироваться' : 'Войти'}</button>
        </form>
      </section>
    </div>`
}

function lobby({ user, games, busy }) {
  return `
    <section class="sea lobby-hero">
      <div class="hero-copy">
        <h1>Морской бой<span>.</span></h1>
        <p>Создай партию и отправь ссылку второму игроку.</p>
        <button class="button primary" data-action="create" ${disabled(busy)}>Создать партию</button>
      </div>
    </section>
    <section class="games">
      <h2>Мои партии</h2>
      ${
        games.length
          ? `<ul class="game-list">${games
              .map((game) => {
                const opponent = game.players.find(({ id }) => id !== user.id)
                return `<li class="panel list-item">
          <div><h3>${opponent ? escape(opponent.name) : 'Ожидание соперника'}</h3><span class="muted">Партия ${escape(game.id.slice(0, 8).toUpperCase())}</span></div>
          <span class="pill ${game.status === 'ACTIVE' ? 'positive' : ''}">${statusName[game.status]}</span>
          <button class="button secondary" data-action="open" data-id="${escape(game.id)}" ${disabled(busy)}>Открыть</button>
        </li>`
              })
              .join('')}</ul>`
          : '<p class="panel empty">Здесь появятся созданные партии и игры по приглашению.</p>'
      }
    </section>`
}

function board({
  id,
  title,
  caption,
  ships,
  shots,
  select,
  place,
  randomShot,
}) {
  const occupied = new Set(ships.flatMap(shipCells).map(cellKey))
  const fired = new Map(shots.map((shot) => [cellKey(shot), shot.result]))
  const sunk = new Set(shots.flatMap(({ sunkCells }) => sunkCells).map(cellKey))
  const cleared = new Set(
    shots.flatMap(({ sunkCells }) => surroundingCells(sunkCells)).map(cellKey),
  )
  let cells = '<span class="coordinate"></span>'
  for (const letter of LETTERS)
    cells += `<span class="coordinate">${letter}</span>`
  for (let row = 0; row < SIZE; row++) {
    cells += `<span class="coordinate">${row + 1}</span>`
    for (let col = 0; col < SIZE; col++) {
      const key = cellKey({ row, col })
      const shot = sunk.has(key) ? 'SUNK' : fired.get(key)
      const ship = occupied.has(key)
      const clear = cleared.has(key)
      const style = shot
        ? shot.toLowerCase()
        : ship
          ? 'ship'
          : clear
            ? 'clear'
            : 'water'
      const label =
        coordinates({ row, col }) +
        (shot
          ? `, ${shotName[shot].toLowerCase()}`
          : ship
            ? ', корабль'
            : clear
              ? ', свободно вокруг потопленного корабля'
              : '')
      const locked = !select || (place ? ship : Boolean(shot) || clear)
      cells += `<button type="button" class="cell ${style}" data-row="${row}" data-col="${col}" aria-label="${label}" ${disabled(locked)}>${shot === 'MISS' ? '•' : shot ? '×' : clear ? '·' : ''}</button>`
    }
  }
  return `
    <section class="panel board-panel">
      <div class="board-title"><div><h2>${title}</h2><p>${caption}</p></div><span class="field-size">10 × 10</span></div>
      <div class="board" id="${id}" data-place="${Boolean(place)}" data-select="${Boolean(select)}" role="group" aria-label="${title}">${cells}</div>
      ${randomShot ? `<button class="button secondary wide random-shot" data-action="random-shot" ${disabled(!select)}>Случайный выстрел</button>` : ''}
    </section>`
}

function fleetControls({ pending, direction, draft, busy }) {
  const lengths = [4, 3, 2, 1]
  return `
    <section class="panel sidebar-panel">
      <h2>Расстановка</h2>
      <p class="muted">Выбери корабль и клетку, с которой он начнётся.</p>
      <div class="fleet-options" aria-label="Корабли">
        ${lengths
          .map((length) => {
            const left =
              FLEET.filter((value) => value === length).length -
              draft.filter((ship) => ship.length === length).length
            return `<button class="fleet-option" data-action="length" data-length="${length}" aria-pressed="${length === pending && left > 0}" ${disabled(!left || busy)}>
            <span class="mini-ship" aria-hidden="true">${'<i></i>'.repeat(length)}</span><span>${shipNames[length]}</span><span class="fleet-count">${left}</span>
          </button>`
          })
          .join('')}
      </div>
      <div class="fleet-actions">
        <button class="button secondary" data-action="rotate" ${disabled(busy)}>${direction === 'HORIZONTAL' ? 'Горизонтально' : 'Вертикально'}</button>
        <button class="button secondary" data-action="random" ${disabled(busy)}>Случайно</button>
        <button class="button quiet" data-action="undo" ${disabled(busy || !draft.length)}>Отменить последний</button>
      </div>
      <button class="button primary wide" data-action="ready" ${disabled(busy || draft.length !== FLEET.length)}>Подтвердить флот · ${draft.length}/10</button>
    </section>`
}

function playersPanel(state, mine, opponent) {
  const { game, user, busy, connected } = state
  const mayStart =
    game.status === 'SETUP' &&
    game.hostId === user.id &&
    mine.ready &&
    opponent?.ready
  function player({ name, ready }, mine) {
    return `
      <div class="player">
        <span class="avatar" aria-hidden="true">${escape(name[0].toUpperCase())}</span>
        <div><strong>${escape(name)}</strong><small>${mine ? 'Вы' : 'Соперник'}</small></div>
        ${game.status === 'SETUP' ? `<span class="pill ${ready ? 'positive' : ''}">${ready ? 'Готов' : 'Расставляет'}</span>` : ''}
      </div>`
  }
  return `
    <section class="panel sidebar-panel">
      <div class="side-title"><h2>Игроки</h2><span class="stream ${connected ? 'online' : ''}">${connected ? 'В эфире' : 'Соединение…'}</span></div>
      ${player(mine, true)}
      ${opponent ? player(opponent, false) : '<div class="player waiting"><span class="avatar" aria-hidden="true">+</span><div><strong>Свободное место</strong><small>Поделись ссылкой</small></div></div>'}
      ${mayStart ? `<button class="button primary wide" data-action="start" ${disabled(busy)}>Начать бой</button>` : ''}
    </section>`
}

function logPanel({ game, user }) {
  return `
    <section class="panel sidebar-panel">
      <h2>Журнал выстрелов</h2>
      ${
        game.shots.length
          ? `<ul class="shot-log">${game.shots
              .slice(-5)
              .reverse()
              .map(
                (shot) => `<li>
        <span class="log-cell ${shot.result.toLowerCase()}">${coordinates(shot)}</span>
        <span>${shot.automatic ? (shot.playerId === user.id ? 'Ваш автовыстрел' : 'Автовыстрел соперника') : shot.playerId === user.id ? 'Ваш выстрел' : 'Выстрел соперника'}</span>
        <strong>${shotName[shot.result]}</strong>
      </li>`,
              )
              .join('')}</ul>`
          : '<p class="muted">Выстрелов пока нет.</p>'
      }
    </section>`
}

function room(state) {
  const { game, user, busy, draft } = state
  const mine = game.players.find(({ id }) => id === user.id)
  const opponent = game.players.find(({ id }) => id !== user.id)
  const setup = game.status === 'SETUP'
  const finished = game.status === 'FINISHED'
  const placing = setup && !mine.ready
  const myTurn = game.status === 'ACTIVE' && game.turnId === user.id
  let next
  if (finished) {
    if (game.winnerId === null) next = 'Партия завершена'
    else next = game.winnerId === user.id ? 'Вы победили' : 'Соперник победил'
  } else if (!setup) next = myTurn ? 'Ваш ход' : 'Ход соперника'
  else if (placing) next = 'Расставьте корабли'
  else if (!opponent) next = 'Ждём соперника'
  else if (!opponent.ready) next = 'Ждём готовности соперника'
  else
    next =
      game.hostId === user.id
        ? 'Оба флота готовы'
        : 'Создатель может начать бой'
  const invitation =
    setup && !opponent
      ? `<div class="invite"><label for="invite-link">Ссылка для второго игрока</label><div><input id="invite-link" value="${escape(location.href)}" readonly /><button class="button secondary" data-action="copy">Копировать</button></div></div>`
      : ''

  return `
    <div class="room-nav">
      <button class="button quiet" data-action="home">Мои партии</button>
      ${game.hostId === user.id && !finished ? `<button class="button quiet end-game" data-action="end-game" ${disabled(busy)}>Завершить игру</button>` : ''}
    </div>
    <section class="sea room-hero">
      <div class="hero-copy">
        <span class="pill ${myTurn || (finished && game.winnerId !== null) ? 'positive' : ''}">${statusName[game.status]}</span>
        <h1 aria-live="polite">${next}</h1>
      </div>
      ${invitation}
      ${game.turnDeadline ? '<div class="turn-timer"><span>Время на выстрел</span><strong id="turn-clock" role="timer" aria-label="Оставшееся время"></strong></div>' : ''}
    </section>
    <div class="arena">
      <div class="boards">
        ${board({ id: 'your-board', title: 'Ваш флот', caption: placing ? 'Нажмите на клетку, чтобы поставить корабль' : 'Положение ваших кораблей', ships: placing ? draft : game.yourFleet, shots: game.shots.filter(({ playerId }) => playerId !== user.id), select: placing && !busy && draft.length < FLEET.length, place: placing })}
        ${board({ id: 'enemy-board', title: 'Поле соперника', caption: myTurn ? 'Выберите клетку для выстрела' : setup ? 'Откроется после начала боя' : 'История ваших выстрелов', ships: [], shots: game.shots.filter(({ playerId }) => playerId === user.id), select: myTurn && !busy, randomShot: myTurn })}
        <div class="legend" aria-label="Обозначения"><span><i class="ship"></i> Корабль</span><span><i class="miss">•</i> Промах</span><span><i class="hit">×</i> Попадание</span><span><i class="sunk">×</i> Потоплен</span><span><i class="clear">·</i> Свободно вокруг корабля</span></div>
      </div>
      <aside class="sidebar">
        ${playersPanel(state, mine, opponent)}
        ${placing ? fleetControls(state) : setup ? '' : logPanel(state)}
      </aside>
    </div>`
}

export function paint(element, state) {
  element.innerHTML = `${header(state)}
    <main class="shell">
      ${state.user && state.error ? `<div class="alert" role="alert">${escape(state.error)}<button class="button quiet" data-action="dismiss" aria-label="Закрыть сообщение">×</button></div>` : ''}
      ${state.booting ? '<p class="panel empty">Подключаемся…</p>' : state.game ? room(state) : state.user ? lobby(state) : accountPage(state)}
    </main>
    <div class="toast ${state.notice ? 'visible' : ''}" role="status">${escape(state.notice)}</div>`
}
