'use strict'

const path = require('node:path')
const SwaggerParser = require('@apidevtools/swagger-parser')
SwaggerParser.validate(path.join(__dirname, '..', 'openapi.yaml'))
  .then(() => console.log('OpenAPI: OK'))
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
