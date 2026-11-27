const GoogleStrategy = require('passport-google-oauth20').Strategy
const GitHubStrategy = require('passport-github2').Strategy
const OAuth2Strategy = require('passport-oauth2').Strategy

// Общая OAuth2-стратегия + API профиля Яндекс ID.
class YandexStrategy extends OAuth2Strategy {
  constructor(options, verify) {
    super(
      {
        ...options,
        authorizationURL: 'https://oauth.yandex.ru/authorize',
        tokenURL: 'https://oauth.yandex.ru/token',
      },
      verify,
    )
    this.name = 'yandex'
  }
  userProfile(accessToken, done) {
    fetch('https://login.yandex.ru/info?format=json', {
      headers: { Authorization: `OAuth ${accessToken}` },
      signal: AbortSignal.timeout(10000),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Yandex profile request failed')
        const data = await response.json()
        if (!data.id) throw new Error('Yandex profile has no id')
        return {
          provider: 'yandex',
          id: String(data.id),
          username: data.login,
          displayName: data.display_name || data.real_name || data.login,
          emails: data.default_email ? [{ value: data.default_email }] : [],
        }
      })
      .then(
        (profile) => done(null, profile),
        (error) => done(error),
      )
  }
}

function normalizeProfile(profile) {
  return {
    provider: profile.provider,
    id: String(profile.id),
    displayName: profile.displayName || profile.username || String(profile.id),
    username: profile.username || '',
    email: profile.emails?.[0]?.value || '',
  }
}

function setupPassport(passport, env) {
  const baseURL = (
    env.BASE_URL || `http://localhost:${env.PORT || 3000}`
  ).replace(/\/$/, '')
  const providers = [
    {
      id: 'google',
      label: 'Google',
      prefix: 'GOOGLE',
      Strategy: GoogleStrategy,
      scope: ['profile', 'email'],
    },
    {
      id: 'yandex',
      label: 'Яндекс',
      prefix: 'YANDEX',
      Strategy: YandexStrategy,
      scope: ['login:info', 'login:email'],
    },
    {
      id: 'github',
      label: 'GitHub',
      prefix: 'GITHUB',
      Strategy: GitHubStrategy,
      scope: ['user:email'],
    },
  ]
  // Учебное приложение хранит небольшой профиль в серверной сессии, без БД и токенов.
  passport.serializeUser((user, done) => done(null, user))
  passport.deserializeUser((user, done) => done(null, user))
  for (const provider of providers) {
    const clientID = env[`${provider.prefix}_CLIENT_ID`]
    const clientSecret = env[`${provider.prefix}_CLIENT_SECRET`]
    provider.enabled = Boolean(clientID && clientSecret)
    if (!provider.enabled) continue
    passport.use(
      provider.id,
      new provider.Strategy(
        {
          clientID,
          clientSecret,
          callbackURL: `${baseURL}/${provider.id}/callback`,
          scope: provider.scope,
          state: true,
        },
        (accessToken, refreshToken, profile, done) =>
          done(null, normalizeProfile(profile)),
      ),
    )
  }
  return providers
}
module.exports = { setupPassport, normalizeProfile, YandexStrategy }
