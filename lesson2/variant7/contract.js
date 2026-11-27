'use strict'

const fs = require('node:fs')
const path = require('node:path')
const YAML = require('yaml')
const Ajv = require('ajv')
const addFormats = require('ajv-formats')

const contract = YAML.parse(
  fs.readFileSync(path.join(__dirname, 'openapi.yaml'), 'utf8'),
)
const ajv = new Ajv({ allErrors: true, strict: false })
addFormats(ajv)
ajv.addSchema({
  $id: 'urn:photo-gallery:schemas',
  components: contract.components,
})
const validators = Object.fromEntries(
  Object.keys(contract.components.schemas).map((name) => [
    name,
    ajv.compile({
      $ref: `urn:photo-gallery:schemas#/components/schemas/${name}`,
    }),
  ]),
)

function formatErrors(errors) {
  return ajv.errorsText(errors)
}

module.exports = { contract, validators, formatErrors }
