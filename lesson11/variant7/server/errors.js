const { GraphQLError } = require('graphql')

function fail(code, message) {
  throw new GraphQLError(message, { extensions: { code } })
}

module.exports = { fail }
