require('dotenv').config({ path: require('node:path').join(__dirname, '.env') })
const crypto = require('node:crypto')
const express = require('express')
const session = require('express-session')
const { Passport } = require('passport')
const { setupPassport } = require('./passport-setup')

function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  )
}

function page(title, content) {
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title><style>
    body{font:18px/1.6 system-ui,sans-serif;background:#f1f5f9;color:#172033;margin:0;padding:40px 20px}
    main{max-width:760px;margin:auto;background:white;padding:32px;border-radius:16px}
    a{color:#2456bc}.button,button{display:inline-block;padding:10px 18px;margin:6px 6px 6px 0;
    border:0;border-radius:8px;background:#2456bc;color:white;text-decoration:none;font:inherit;cursor:pointer}
    li{margin:12px 0}dt{font-weight:bold}dd{margin:0 0 12px;overflow-wrap:anywhere}
    code{background:#edf2f7;padding:2px 5px}
    </style></head><body><main>${content}</main></body></html>`
}

function createApp(env = process.env) {
  const app = express()
  const passport = new Passport()
  const providers = setupPassport(passport, env)
  const production = env.NODE_ENV === 'production'
  if (production && !env.SESSION_SECRET)
    throw new Error('Задайте SESSION_SECRET')
  app.disable('x-powered-by')
  app.use(
    session({
      name: 'oauth-lab.sid',
      secret: env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: production,
        maxAge: 60 * 60 * 1000,
      },
    }),
  )
  app.use(passport.initialize())
  app.use(passport.session())
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  const isLoggedIn = (req, res, next) => {
    if (req.isAuthenticated()) return next()
    res
      .status(401)
      .send(
        page(
          'Нет доступа',
          '<h1>401 — требуется вход</h1><p>Эта страница доступна после авторизации.</p><a href="/">Выбрать сервис</a>',
        ),
      )
  }
  app.get('/', (req, res) => {
    const choices = providers
      .map(
        (provider) =>
          `<li>${
            provider.enabled
              ? `<a class="button" href="/${provider.id}">Войти через ${provider.label}</a>`
              : `${provider.label} — не настроен. Заполните <code>${provider.prefix}_CLIENT_ID</code> и <code>${provider.prefix}_CLIENT_SECRET</code> в .env.`
          }</li>`,
      )
      .join('')
    res.send(
      page(
        'Лабораторная № 3 — OAuth 2.0',
        `<h1>Вход через OAuth 2.0</h1>
      <p>Один сервер, три способа входа: Google, Яндекс и GitHub.</p>
      <p>${req.user ? `Вы вошли как <strong>${escapeHtml(req.user.displayName)}</strong>. <a href="/good">Открыть профиль</a>` : 'Вы ещё не вошли в приложение.'}</p>
      <ul>${choices}</ul><p><a href="/good">Проверить защищённую страницу</a></p>`,
      ),
    )
  })
  app.get('/good', isLoggedIn, (req, res) => {
    req.session.logoutToken ||= crypto.randomBytes(24).toString('hex')
    const user = req.user
    res.send(
      page(
        'Профиль',
        `<h1>Здравствуйте, ${escapeHtml(user.displayName)}!</h1>
      <dl><dt>Сервис</dt><dd>${escapeHtml(user.provider)}</dd>
      <dt>ID в сервисе</dt><dd>${escapeHtml(user.id)}</dd>
      <dt>Логин</dt><dd>${escapeHtml(user.username || 'Не предоставлен')}</dd>
      <dt>Email</dt><dd>${escapeHtml(user.email || 'Не предоставлен')}</dd></dl>
      <p>Эта страница защищена проверкой сессии.</p><a href="/">На главную</a>
      <form method="post" action="/logout"><input type="hidden" name="token" value="${req.session.logoutToken}">
      <button type="submit">Выйти</button></form>`,
      ),
    )
  })
  app.get('/failed', (req, res) =>
    res
      .status(401)
      .send(
        page(
          'Ошибка входа',
          '<h1>Не удалось войти</h1><p>Доступ отклонён или проверка OAuth не пройдена. Начните вход заново.</p><a href="/">На главную</a>',
        ),
      ),
  )
  for (const provider of providers) {
    const configured = (req, res, next) =>
      provider.enabled
        ? next()
        : res
            .status(503)
            .send(
              page(
                'Сервис не настроен',
                `<h1>${provider.label}: настройте OAuth-клиент</h1><p>Заполните ${provider.prefix}_CLIENT_ID и ${provider.prefix}_CLIENT_SECRET в .env и перезапустите сервер.</p><a href="/">На главную</a>`,
              ),
            )
    app.get(
      `/${provider.id}`,
      configured,
      passport.authenticate(provider.id, { scope: provider.scope }),
    )
    app.get(
      `/${provider.id}/callback`,
      configured,
      passport.authenticate(provider.id, { failureRedirect: '/failed' }),
      (req, res) => res.redirect('/good'),
    )
  }
  // GET из исходного примера открывает страницу с кнопкой подтверждения выхода.
  app.get('/logout', isLoggedIn, (req, res) => res.redirect('/good'))
  app.post(
    '/logout',
    express.urlencoded({ extended: false }),
    (req, res, next) => {
      if (
        !req.session.logoutToken ||
        req.body.token !== req.session.logoutToken
      )
        return res.sendStatus(403)
      req.logout((error) => {
        if (error) return next(error)
        req.session.destroy((error) => {
          if (error) return next(error)
          res.clearCookie('oauth-lab.sid', { path: '/' })
          res.redirect('/')
        })
      })
    },
  )
  app.use((error, req, res, next) => {
    // Ошибка провайдера может содержать токен или код: не выводим её текст.
    console.error('Ошибка OAuth/сессии:', error.name)
    res
      .status(500)
      .send(
        page(
          'Ошибка сервера',
          '<h1>Ошибка при обработке входа</h1><p>Проверьте ключи, callback URL и доступность сервиса.</p><a href="/">Попробовать снова</a>',
        ),
      )
  })
  return app
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000)
  createApp().listen(port, () =>
    console.log(
      `Приложение: ${process.env.BASE_URL || `http://localhost:${port}`}`,
    ),
  )
}
module.exports = { createApp }
