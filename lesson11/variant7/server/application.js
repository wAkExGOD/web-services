const { once } = require('node:events')
const { readFileSync } = require('node:fs')
const { createServer } = require('node:http')
const { join } = require('node:path')
const { ApolloServer } = require('@apollo/server')
const {
  ApolloServerPluginDrainHttpServer,
} = require('@apollo/server/plugin/drainHttpServer')
const { expressMiddleware } = require('@as-integrations/express5')
const { makeExecutableSchema } = require('@graphql-tools/schema')
const express = require('express')
const { useServer } = require('graphql-ws/use/ws')
const { WebSocketServer } = require('ws')
const { createAuth } = require('./auth')
const { createGames, viewGame } = require('./games')
const { openStore } = require('./store')

async function createApplication({ dbPath, secret, turnDuration }) {
  const store = openStore(dbPath)
  const auth = createAuth(store, secret)
  const games = createGames(store, { turnDuration })

  const schema = makeExecutableSchema({
    typeDefs: readFileSync(join(__dirname, 'schema.graphql'), 'utf8'),
    resolvers: {
      Game: { serverTime: () => new Date().toISOString() },
      Shot: { automatic: (shot) => shot.automatic ?? false },
      Query: {
        me: (_, args, ctx) => ctx.requireAuth().user,
        myGames: (_, args, ctx) => games.list(ctx.requireAuth().user),
        game: (_, { id }, ctx) => games.get(id, ctx.requireAuth().user),
      },
      Mutation: {
        register: (_, { input }) => auth.register(input),
        login: (_, { input }) => auth.login(input),
        refresh: (_, { input }) => auth.refresh(input),
        logout: (_, args, ctx) => auth.logout(ctx.requireAuth()),
        createGame: (_, args, ctx) => games.create(ctx.requireAuth().user),
        joinGame: (_, { id }, ctx) => games.join(id, ctx.requireAuth().user),
        placeFleet: (_, { id, ships }, ctx) =>
          games.placeFleet(id, ctx.requireAuth().user, ships),
        startGame: (_, { id }, ctx) => games.start(id, ctx.requireAuth().user),
        endGame: (_, { id }, ctx) => games.end(id, ctx.requireAuth().user),
        fire: (_, { id, row, col, revision }, ctx) =>
          games.fire(id, ctx.requireAuth().user, { row, col }, revision),
      },
      Subscription: {
        gameUpdated: {
          subscribe: (_, { id }, ctx) =>
            games.updates(id, ctx.requireAuth().user),
          resolve: ([game], args, ctx) =>
            viewGame(game, ctx.requireAuth().user.id),
        },
      },
    },
  })

  const app = express()
  app.disable('x-powered-by')
  const httpServer = createServer(app)
  const ws = new WebSocketServer({
    server: httpServer,
    path: '/graphql',
    maxPayload: 64 * 1024,
  })
  const context = (authorization) => ({
    requireAuth: () => auth.authenticate(authorization),
  })
  const cleanup = useServer(
    {
      schema,
      onConnect({ connectionParams }) {
        try {
          auth.authenticate(connectionParams?.authorization)
        } catch {
          return false
        }
      },
      context: ({ connectionParams }) =>
        context(connectionParams?.authorization),
    },
    ws,
  )

  const apollo = new ApolloServer({
    schema,
    includeStacktraceInErrorResponses: false,
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer }),
      {
        async serverWillStart() {
          return { drainServer: () => cleanup.dispose() }
        },
      },
    ],
  })
  await apollo.start()

  app.use(
    '/graphql',
    express.json({ limit: '64kb' }),
    expressMiddleware(apollo, {
      context: async ({ req }) => context(req.get('Authorization')),
    }),
  )
  app.use(express.static(join(__dirname, '..', 'client', 'dist')))

  return {
    async listen(port, host = '127.0.0.1') {
      httpServer.listen(port, host)
      await once(httpServer, 'listening')
      games.resumeTimers()
      return httpServer.address().port
    },
    async stop() {
      try {
        await apollo.stop()
      } finally {
        games.stopTimers()
        store.close()
      }
    },
  }
}

module.exports = { createApplication }
