import { setTimeout as delay } from 'node:timers/promises'

const issuer = process.env.OIDC_ISSUER ?? 'http://localhost:8180/realms/social'
const client_id = 'social-cli'

async function post(endpoint, data) {
  const response = await fetch(endpoint, {
    method: 'POST',
    body: new URLSearchParams({ client_id, ...data }),
    signal: AbortSignal.timeout(10000),
  })
  return response.json()
}

async function main() {
  const response = await fetch(`${issuer}/.well-known/openid-configuration`, {
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error(`OAuth2 discovery: HTTP ${response.status}`)
  const config = await response.json()
  const device = await post(config.device_authorization_endpoint, {
    scope: 'openid',
  })
  if (!device.device_code)
    throw new Error(
      device.error_description ?? 'Не удалось получить код устройства',
    )
  console.error(
    `Откройте ${device.verification_uri_complete ?? device.verification_uri}\nКод: ${device.user_code}`,
  )
  const expires = Date.now() + device.expires_in * 1000
  let interval = (device.interval ?? 5) * 1000
  while (Date.now() < expires) {
    await delay(interval)
    const result = await post(config.token_endpoint, {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      device_code: device.device_code,
    })
    if (result.access_token) {
      console.log(result.access_token)
      return
    }
    if (result.error === 'slow_down') interval += 5000
    else if (result.error !== 'authorization_pending')
      throw new Error(result.error_description ?? result.error)
  }
  throw new Error('Время подтверждения истекло')
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
