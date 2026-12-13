const root = document.querySelector('#app')
const storage = 'social.session'
let session
try {
  session = JSON.parse(sessionStorage.getItem(storage))
} catch {
  sessionStorage.removeItem(storage)
}
let refreshPending
let loginAttempt
let busy = false
let profile
let tab = 'feed'
let posts = []
let friends = []
let pending = []
let recommendations = null
let people = []
let inbox = []
let opened = null
let comments = []
let editing

const tabs = {
  feed: 'Лента',
  friends: 'Друзья',
  inbox: 'Уведомления',
  profile: 'Профиль',
}
const label = {
  FRIEND_REQUESTED: 'Новая заявка в друзья',
  FRIEND_ACCEPTED: 'Заявка принята',
  POST_COMMENTED: 'Новый комментарий к посту',
  POST_PUBLISHED: 'Новый пост друга',
  SSO_LOGIN: 'Новый вход через Keycloak',
}
const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  )
const time = (date) =>
  new Date(date).toLocaleString('ru', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
const person = (id) => {
  if (id === profile?.id) return profile.name
  return (
    people.find((item) => item.id === id)?.name ?? `Участник ${id.slice(0, 6)}`
  )
}

function saveSession(data) {
  session = {
    access: data.access_token,
    refresh: data.refresh_token,
    expires: Date.now() + data.expires_in * 1000,
  }
  sessionStorage.setItem(storage, JSON.stringify(session))
}

function signOut() {
  loginAttempt = null
  session = null
  sessionStorage.removeItem(storage)
  profile = undefined
  posts = []
  people = []
  friends = []
  pending = []
  recommendations = null
  inbox = []
  opened = null
  editing = undefined
  tab = 'feed'
  render()
}

async function oauth(path, params) {
  const response = await fetch('/oauth/' + path, {
    method: 'POST',
    body: new URLSearchParams({ client_id: 'social-cli', ...params }),
    signal: AbortSignal.timeout(10000),
  })
  return response.json()
}

async function accessToken() {
  if (!session) throw new Error('Войдите, чтобы продолжить.')
  if (session.expires - Date.now() > 20000) return session.access
  if (!refreshPending) {
    const current = session
    refreshPending = oauth('token', {
      grant_type: 'refresh_token',
      refresh_token: current.refresh,
    })
      .then((result) => {
        if (current !== session) throw new Error('Войдите, чтобы продолжить.')
        if (!result.access_token) {
          signOut()
          throw new Error('Сессия истекла. Войдите снова.')
        }
        saveSession(result)
        return session.access
      })
      .finally(() => {
        refreshPending = undefined
      })
  }
  return refreshPending
}

async function api(path, method = 'GET', body) {
  const response = await fetch('/api/' + path, {
    method,
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: 'Bearer ' + (await accessToken()),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  })
  if (response.status === 204) return null
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401) signOut()
    const error = new Error(result.error ?? 'Сервис временно недоступен.')
    error.status = response.status
    throw error
  }
  return result
}

async function loadView() {
  if (tab === 'feed') {
    posts = await api('posts/posts')
    if (opened) comments = await api(`posts/posts/${opened}/comments`)
  }
  if (tab === 'friends') {
    ;[friends, pending, recommendations] = await Promise.all([
      api('friends/friends'),
      api('friends/friends?status=PENDING'),
      api('recommendations/recommendations').catch((error) => {
        if (error.status === 401) throw error
        return null
      }),
    ])
  }
  if (tab === 'inbox') inbox = await api('users/notifications')
}

async function enter() {
  try {
    profile = await api('users/me')
  } catch (error) {
    if (error.status !== 404) throw error
    profile = null
  }
  render()
  if (profile) await loadView()
}

function action(name, text, id, style = 'subtle') {
  return `<button type="button" class="button ${style}" data-action="${name}" data-id="${escape(id)}">${text}</button>`
}
const empty = (message) =>
  `<p class="py-2 text-sm text-slate-600">${message}</p>`
const errorBox =
  '<p id="error" class="mb-4 hidden rounded-2xl bg-rose-50 p-3 text-sm text-rose-800" role="alert"></p>'

function loginPage() {
  const attempt = loginAttempt
  return `<section class="grid overflow-hidden rounded-[2rem] border border-indigo-100 bg-white shadow-sm md:grid-cols-2">
    <div class="bg-linear-to-br from-indigo-950 via-indigo-800 to-indigo-600 p-8 text-white sm:p-14">
      <h1 class="text-5xl font-black tracking-tight sm:text-6xl">Соседи<span class="text-indigo-300">.</span></h1>
      <p class="mt-5 max-w-sm text-lg leading-relaxed text-indigo-100">Место для постов, разговоров и новых знакомств.</p>
    </div>
    <div class="p-8 sm:p-14">
      <h2 class="text-2xl font-bold tracking-tight">Войти в соцсеть</h2>
      <p class="mt-2 mb-6 leading-relaxed text-slate-600">Создайте аккаунт или войдите через Keycloak, затем вернитесь к ленте.</p>
      ${
        attempt
          ? `<a class="button" href="${escape(attempt.link)}" target="_blank" rel="noopener noreferrer">Открыть Keycloak</a>
        <p class="my-4 text-sm text-slate-600" role="status">Ждём подтверждения. Код для входа <strong class="font-mono text-indigo-900">${escape(attempt.code)}</strong>.</p>
        ${action('cancel', 'Отменить')}`
          : action('login', 'Войти через Keycloak', '', '')
      }
    </div>
  </section>`
}

function profilePage() {
  return `<section class="panel max-w-2xl">
    <h1 class="text-2xl font-bold tracking-tight">${profile ? 'Ваш профиль' : 'Создайте профиль'}</h1>
    <form class="mt-5 grid gap-4" data-form="profile">
      <label class="grid gap-1 font-semibold">Имя <input class="field font-normal" name="name" minlength="2" maxlength="64" required value="${escape(profile?.name)}" /></label>
      <label class="grid gap-1 font-semibold">О себе <textarea class="field font-normal" name="bio" maxlength="500" rows="3">${escape(profile?.bio)}</textarea></label>
      <div><button class="button">Сохранить профиль</button></div>
    </form>
  </section>`
}

function feedPage() {
  return `<h1 class="mb-4 text-3xl font-bold tracking-tight">Лента</h1>
    <section class="panel mb-4"><form data-form="post" class="grid gap-3">
      <label class="grid gap-2 font-semibold">${editing ? 'Редактировать пост' : 'Новый пост'}
        <textarea class="field font-normal" name="text" rows="3" maxlength="4000" required placeholder="Поделитесь новостью…">${escape(editing?.text)}</textarea></label>
      <div class="flex flex-wrap gap-2"><button class="button">${editing ? 'Сохранить пост' : 'Опубликовать'}</button>
        ${editing ? action('cancel-edit', 'Отмена') : ''}</div>
    </form></section>
    <div class="grid gap-4">${
      posts
        .map(
          (post) => `<article class="panel">
      <div class="flex flex-wrap items-baseline justify-between gap-2"><h2 class="font-bold">${escape(person(post.authorId))}</h2><time class="text-xs text-slate-600">${time(post.createdAt)}</time></div>
      <p class="mt-4 mb-5 whitespace-pre-wrap wrap-anywhere">${escape(post.text)}</p>
      <div class="flex flex-wrap gap-2">
        ${action('like', `Лайк · ${post.likesCount}`, post.id)}
        ${action('unlike', 'Убрать лайк', post.id)}
        ${action('comments', `Комментарии · ${post.commentsCount}`, post.id)}
        ${post.authorId === profile.id ? action('edit', 'Изменить', post.id) + action('delete', 'Удалить', post.id) : ''}
      </div>
      ${
        opened === post.id
          ? `<div class="mt-5 grid gap-3 border-t border-slate-200 pt-4">
        ${comments.length ? comments.map((item) => `<div class="rounded-xl bg-slate-50 p-3"><strong class="text-sm">${escape(person(item.authorId))}</strong><p class="mt-1 whitespace-pre-wrap wrap-anywhere">${escape(item.text)}</p></div>`).join('') : empty('Комментариев пока нет.')}
        <form data-form="comment" class="flex flex-wrap items-center gap-2"><input name="text" class="field min-w-36 flex-1" aria-label="Комментарий" placeholder="Написать комментарий…" maxlength="1000" required /><button class="button">Отправить</button></form>
      </div>`
          : ''
      }
    </article>`,
        )
        .join('') ||
      `<div class="panel">${empty('Пока нет постов. Опубликуйте первый.')}</div>`
    }</div>`
}

function recommendationRows() {
  if (!recommendations)
    return empty('Не удалось загрузить рекомендации. Попробуем ещё раз.')
  const includes = (item, id) =>
    item.requesterId === id || item.addresseeId === id
  const candidates = recommendations.filter(
    ({ userId }) => !friends.some((item) => includes(item, userId)),
  )
  if (!candidates.length)
    return empty('Когда появятся общие друзья, здесь будут рекомендации.')
  return `<ul class="divide-y divide-slate-100">${candidates
    .map(({ userId, name, mutualFriends }) => {
      const request = pending.find((item) => includes(item, userId))
      return `<li class="flex flex-wrap items-center justify-between gap-2 py-3">
      <div><strong>${escape(name ?? person(userId))}</strong><p class="text-sm text-slate-600">Общие друзья · ${mutualFriends}</p></div>
      ${
        request
          ? `<span class="text-sm text-slate-600">${request.requesterId === profile.id ? 'Заявка отправлена' : 'Входящая заявка'}</span>`
          : action('invite', 'Добавить в друзья', userId)
      }
    </li>`
    })
    .join('')}</ul>`
}

function friendsPage() {
  const friendRow = (item) => {
    const incoming = item.addresseeId === profile.id
    const name = person(incoming ? item.requesterId : item.addresseeId)
    return `<li class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 py-3">
      <span class="font-semibold">${escape(name)}${item.status === 'PENDING' ? ` <small class="font-normal text-slate-600">${incoming ? 'Входящая' : 'Исходящая'}</small>` : ''}</span>
      <div class="flex flex-wrap gap-2">
        ${incoming && item.status === 'PENDING' ? action('accept', 'Принять', item.id, '') : ''}
        ${action('remove-friend', item.status === 'ACCEPTED' ? 'Удалить' : incoming ? 'Отклонить' : 'Отозвать', item.id)}
      </div>
    </li>`
  }
  return `<h1 class="mb-4 text-3xl font-bold tracking-tight">Друзья</h1>
    <div class="grid gap-4">
      <section class="panel"><h2 class="mb-3 text-xl font-bold">Поиск людей</h2>
      <form data-form="search" class="flex flex-wrap gap-2"><input class="field min-w-36 flex-1" name="q" aria-label="Имя пользователя" placeholder="Поиск по имени" required maxlength="64" /><button class="button">Найти</button></form>
      <ul class="mt-4">${people
        .map((user) => {
          const exists = [...pending, ...friends].some(
            (item) =>
              item.requesterId === user.id || item.addresseeId === user.id,
          )
          return `<li class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 py-3"><div><strong>${escape(user.name)}</strong><p class="text-sm text-slate-600">${escape(user.bio)}</p></div>${exists ? '' : action('invite', 'Добавить в друзья', user.id)}</li>`
        })
        .join('')}</ul></section>
      <section class="panel"><h2 class="mb-3 text-xl font-bold">Рекомендации</h2><div id="recommendation-list" aria-live="polite">${recommendationRows()}</div></section>
      <section class="panel"><h2 class="mb-3 text-xl font-bold">Заявки</h2>${pending.length ? `<ul>${pending.map(friendRow).join('')}</ul>` : empty('Заявок пока нет.')}</section>
      <section class="panel"><h2 class="mb-3 text-xl font-bold">Список друзей</h2>${friends.length ? `<ul>${friends.map(friendRow).join('')}</ul>` : empty('Список пока пуст.')}</section>
    </div>`
}
function inboxPage() {
  return `<div class="mb-4 flex flex-wrap items-center justify-between gap-2"><h1 class="text-3xl font-bold tracking-tight">Уведомления</h1>${action('reload', 'Обновить')}</div>
    <section class="panel">${
      inbox.length
        ? `<ul class="divide-y divide-slate-100">${inbox
            .map(
              (
                item,
              ) => `<li class="flex flex-wrap items-center justify-between gap-2 py-3">
      <div><strong>${escape(label[item.type] ?? item.type)}</strong><p class="text-sm text-slate-600">${escape(person(item.actorId))}</p></div>
      <time class="text-xs text-slate-600">${time(item.createdAt)}</time>
    </li>`,
            )
            .join('')}</ul>`
        : empty('Уведомлений пока нет.')
    }</section>`
}

const views = {
  feed: feedPage,
  friends: friendsPage,
  inbox: inboxPage,
  profile: profilePage,
}
function render() {
  root.innerHTML = `<header class="border-b border-slate-200 bg-white">
    <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div class="text-xl font-black tracking-tight text-indigo-950">Соседи<span class="text-indigo-600">.</span></div>
      ${
        profile
          ? `<nav class="order-3 flex w-full flex-wrap gap-1 sm:order-none sm:w-auto" aria-label="Разделы">${Object.entries(
              tabs,
            )
              .map(
                ([id, name]) =>
                  `<button class="nav" data-action="tab" data-id="${id}" ${tab === id ? 'aria-current="page"' : ''}>${name}</button>`,
              )
              .join('')}</nav>`
          : ''
      }
      ${session ? `<div class="flex items-center gap-2">${profile ? `<span class="max-w-40 truncate text-sm font-bold text-slate-700">${escape(profile.name)}</span>` : ''}${action('logout', 'Выйти')}</div>` : ''}
    </div></header>
    <main class="mx-auto max-w-5xl px-5 py-8">${errorBox}${session ? (profile ? views[tab]() : profilePage()) : loginPage()}</main>`
}

function report(message) {
  const box = document.querySelector('#error')
  box.textContent = message
  box.classList.toggle('hidden', !message)
}

async function run(button, work) {
  if (busy) return
  busy = true
  if (button) button.disabled = true
  report('')
  try {
    await work()
    render()
  } catch (error) {
    report(error.message)
  } finally {
    busy = false
    if (button) button.disabled = false
  }
}

async function watchLogin(attempt) {
  try {
    while (loginAttempt === attempt && Date.now() < attempt.expires) {
      await new Promise((resolve) => setTimeout(resolve, attempt.interval))
      if (loginAttempt !== attempt) return
      const result = await oauth('token', {
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        device_code: attempt.device,
      })
      if (loginAttempt !== attempt) return
      if (result.access_token) {
        loginAttempt = null
        saveSession(result)
        await enter()
        render()
        return
      }
      if (result.error === 'slow_down') attempt.interval += 5000
      else if (result.error !== 'authorization_pending')
        throw new Error('Вход не подтверждён. Попробуйте снова.')
    }
    if (loginAttempt === attempt)
      throw new Error('Срок кода истёк. Начните вход заново.')
  } catch (error) {
    if (loginAttempt === attempt) loginAttempt = null
    render()
    report(error.message)
  }
}

const actions = {
  async login() {
    const device = await oauth('device', { scope: 'openid' })
    if (!device.device_code) throw new Error('Вход через Keycloak недоступен.')
    const link = new URL(
      device.verification_uri_complete ?? device.verification_uri,
    )
    if (!['http:', 'https:'].includes(link.protocol))
      throw new Error('Неверный адрес входа.')
    loginAttempt = {
      link: link.href,
      code: device.user_code,
      device: device.device_code,
      interval: (device.interval ?? 5) * 1000,
      expires: Date.now() + device.expires_in * 1000,
    }
    void watchLogin(loginAttempt)
  },
  cancel() {
    loginAttempt = null
  },
  logout: signOut,
  async tab(id) {
    opened = null
    editing = undefined
    tab = id
    await loadView()
  },
  reload: loadView,
  edit(id) {
    editing = posts.find((post) => post.id === id)
  },
  'cancel-edit'() {
    editing = undefined
  },
  async delete(id) {
    if (!window.confirm('Удалить пост?')) return
    await api(`posts/posts/${id}`, 'DELETE')
    if (opened === id) opened = null
    if (editing?.id === id) editing = undefined
    await loadView()
  },
  async like(id) {
    await api(`posts/posts/${id}/like`, 'PUT')
    await loadView()
  },
  async unlike(id) {
    await api(`posts/posts/${id}/like`, 'DELETE')
    await loadView()
  },
  async comments(id) {
    if (opened === id) opened = null
    else {
      comments = await api(`posts/posts/${id}/comments`)
      opened = id
    }
  },
  async invite(id) {
    await api('friends/friends', 'POST', { userId: id })
    await loadView()
  },
  async accept(id) {
    await api(`friends/friends/${id}/accept`, 'POST')
    await loadView()
  },
  async 'remove-friend'(id) {
    await api(`friends/friends/${id}`, 'DELETE')
    await loadView()
  },
}

const forms = {
  async profile(data) {
    const isNew = !profile
    profile = await api('users/me', 'PUT', data)
    if (isNew) await loadView()
  },
  async post({ text }) {
    if (editing) await api(`posts/posts/${editing.id}`, 'PATCH', { text })
    else await api('posts/posts', 'POST', { text })
    editing = undefined
    await loadView()
  },
  async comment({ text }) {
    await api(`posts/posts/${opened}/comments`, 'POST', { text })
    await loadView()
  },
  async search({ q }) {
    people = await api('friends/people?' + new URLSearchParams({ q }))
  },
}

root.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]')
  if (button)
    void run(button, () => actions[button.dataset.action](button.dataset.id))
})
root.addEventListener('submit', (event) => {
  const { form } = event.target.dataset
  if (!form) return
  event.preventDefault()
  const data = Object.fromEntries(new FormData(event.target))
  void run(event.submitter, () => forms[form](data))
})
render()
if (session) void run(null, enter)

let backgroundRefresh
setInterval(async () => {
  if (
    !profile ||
    !['inbox', 'friends'].includes(tab) ||
    busy ||
    backgroundRefresh ||
    document.hidden
  )
    return
  const currentTab = tab
  const { id } = profile
  const previous = recommendations
  backgroundRefresh = true
  try {
    if (currentTab === 'friends') {
      const updated = await api('recommendations/recommendations')
      if (
        profile?.id === id &&
        tab === currentTab &&
        !busy &&
        previous === recommendations &&
        JSON.stringify(updated) !== JSON.stringify(previous)
      ) {
        recommendations = updated
        root.querySelector('#recommendation-list').innerHTML =
          recommendationRows()
      }
      return
    }
    const updated = await api('users/notifications')
    if (
      profile?.id === id &&
      tab === 'inbox' &&
      !busy &&
      (inbox.length !== updated.length ||
        inbox.some((item, index) => item.id !== updated[index].id))
    ) {
      inbox = updated
      render()
    }
  } catch {
    // Следующее обновление повторит запрос при сетевой ошибке.
  } finally {
    backgroundRefresh = false
  }
}, 2500)
