import {
  ApolloClient,
  ApolloLink,
  HttpLink,
  InMemoryCache,
} from '@apollo/client/core'
import { SetContextLink } from '@apollo/client/link/context'
import { GraphQLWsLink } from '@apollo/client/link/subscriptions'
import { createClient } from 'graphql-ws'
import { GAME_UPDATED, REFRESH } from './operations'

const storageKey = 'battleship.session'
const deviceKey = 'battleship.device'
const refreshEarly = 30_000
let session
try {
  session = JSON.parse(sessionStorage.getItem(storageKey))
} catch {
  sessionStorage.removeItem(storageKey)
}
let refreshTimer
let refreshPending
let connectedSocket

function deviceId() {
  let id = sessionStorage.getItem(deviceKey)
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
    sessionStorage.setItem(deviceKey, id)
  }
  return id
}

function announceConnection(connected) {
  window.dispatchEvent(
    new CustomEvent('game-connection', { detail: connected }),
  )
}

const socket = createClient({
  url: new URL('/graphql', location.origin.replace(/^http/, 'ws')).href,
  connectionParams: async () => ({
    authorization: `Bearer ${await currentAccess(false)}`,
  }),
  on: {
    connected(ws) {
      connectedSocket = ws
      announceConnection(true)
    },
    closed() {
      connectedSocket = undefined
      announceConnection(false)
    },
  },
})

const http = new SetContextLink(({ headers = {} }) => ({
  headers: session
    ? { ...headers, Authorization: `Bearer ${session.accessToken}` }
    : headers,
})).concat(new HttpLink({ uri: '/graphql' }))

const apollo = new ApolloClient({
  cache: new InMemoryCache(),
  link: ApolloLink.split(
    ({ operationType }) => operationType === 'subscription',
    new GraphQLWsLink(socket),
    http,
  ),
})

function scheduleRefresh(delay) {
  clearTimeout(refreshTimer)
  if (!session) return
  refreshTimer = setTimeout(
    () => currentAccess().catch(() => {}),
    delay ?? Math.max(0, session.expiresAt - Date.now() - refreshEarly),
  )
}

function saveSession(pair) {
  session = { ...pair, expiresAt: Date.now() + pair.accessExpiresIn * 1000 }
  sessionStorage.setItem(storageKey, JSON.stringify(session))
  scheduleRefresh()
}

function forgetSession() {
  clearTimeout(refreshTimer)
  session = null
  sessionStorage.removeItem(storageKey)
}

function errorCode(error) {
  return error?.errors?.[0]?.extensions?.code ?? error?.extensions?.code
}

async function currentAccess(reconnect = true) {
  if (!session || session.expiresAt - Date.now() > refreshEarly) {
    return session?.accessToken
  }
  if (!refreshPending) {
    const previous = session
    refreshPending = apollo
      .mutate({
        mutation: REFRESH,
        variables: {
          input: { refreshToken: previous.refreshToken, deviceId: deviceId() },
        },
        fetchPolicy: 'no-cache',
      })
      .then(({ data }) => {
        if (session === previous) {
          saveSession(data.refresh)
          if (reconnect && connectedSocket) socket.terminate()
        }
        return session?.accessToken
      })
      .catch((error) => {
        if (session === previous) {
          if (errorCode(error) === 'INVALID_REFRESH_TOKEN') {
            forgetSession()
            window.dispatchEvent(new Event('session-ended'))
          } else {
            scheduleRefresh(5000)
          }
        }
        throw error
      })
      .finally(() => {
        refreshPending = null
      })
  }
  return refreshPending
}

window.addEventListener('online', () => scheduleRefresh())
scheduleRefresh()

export const api = {
  deviceId,
  saveSession,
  forgetSession,
  hasSession: () => Boolean(session),
  errorCode,

  async query(query, variables) {
    await currentAccess()
    return (await apollo.query({ query, variables, fetchPolicy: 'no-cache' }))
      .data
  },

  async mutate(mutation, variables, privateOperation = true) {
    if (privateOperation) await currentAccess()
    return (
      await apollo.mutate({ mutation, variables, fetchPolicy: 'no-cache' })
    ).data
  },

  watch(id, onGame, onError) {
    const subscription = apollo
      .subscribe({
        query: GAME_UPDATED,
        variables: { id },
        fetchPolicy: 'no-cache',
      })
      .subscribe({
        next(result) {
          if (result.error) onError(result.error)
          else if (result.data?.gameUpdated) onGame(result.data.gameUpdated)
        },
        error: onError,
      })
    return () => subscription.unsubscribe()
  },
}
