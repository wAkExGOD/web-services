const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { ApolloServer } = require('@apollo/server')
const { startStandaloneServer } = require('@apollo/server/standalone')
const { openDatabase } = require('./db')
const { createLoaders } = require('./loaders')
const { resolvers } = require('./resolvers')

async function main() {
  const port = Number(process.env.PORT ?? 4000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT должен быть целым числом от 1 до 65535.')
  }
  const db = openDatabase(
    process.env.DB_PATH ?? join(__dirname, 'data', 'gallery.sqlite'),
  )
  const typeDefs = readFileSync(join(__dirname, 'schema.graphql'), 'utf8')
  const server = new ApolloServer({ typeDefs, resolvers })
  const { url } = await startStandaloneServer(server, {
    listen: { host: '127.0.0.1', port },
    context: async () => ({ db, loaders: createLoaders(db) }),
  })
  console.log(`GraphQL: ${url}`)
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
