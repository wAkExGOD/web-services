'use strict'

const { loadConfig } = require('../config')
const { issueToken } = require('../auth')
try {
  console.log(issueToken(loadConfig().secret))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
