const ISSUER = new URL('https://accounts.google.com');
const REDIRECT_URI = 'http://localhost:3000/google/callback';
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID
  || '185543948440-2hnkf9pr298kr8esmga0fijmnn1hvkgr.apps.googleusercontent.com';
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET
  || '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';

let configPromise;

function getConfig(client) {
  if (!configPromise) {
    configPromise = client.discovery(ISSUER, CLIENT_ID, CLIENT_SECRET).catch((err) => {
      configPromise = undefined;
      throw err;
    });
  }
  return configPromise;
}

async function ready() {
  const client = await import('openid-client');
  await getConfig(client);
}

async function beginLogin() {
  const client = await import('openid-client');
  const config = await getConfig(client);
  const codeVerifier = client.randomPKCECodeVerifier();
  const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
  const state = client.randomState();
  const nonce = client.randomNonce();

  const redirectTo = client.buildAuthorizationUrl(config, {
    redirect_uri: REDIRECT_URI,
    scope: 'openid profile email',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
    nonce,
  });

  return {
    url: redirectTo.href,
    codeVerifier,
    state,
    nonce,
  };
}

async function completeLogin(currentUrl, checks) {
  const client = await import('openid-client');
  const config = await getConfig(client);
  const tokens = await client.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: checks.codeVerifier,
    expectedState: checks.state,
    expectedNonce: checks.nonce,
    idTokenExpected: true,
  });

  const claims = tokens.claims();
  if (!claims) {
    throw new Error('ID Token missing from token response');
  }
  if (!claims.email) {
    throw new Error('Email is not listed on Google');
  }
  if (claims.email_verified === false) {
    throw new Error('Google email is not verified');
  }
  return claims;
}

module.exports = { ready, beginLogin, completeLogin };
