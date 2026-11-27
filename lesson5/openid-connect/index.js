const express = require('express');
const app = express();
const cors = require('cors');
const bodyParser = require('body-parser');
const session = require('express-session');
const { ready, beginLogin, completeLogin } = require('./oidc-client');

app.use(cors());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());

app.use(session({
  secret: 'secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax',
  },
}));

const isLoggedIn = (req, res, next) => {
  if (req.session.user) {
    next();
  } else {
    res.sendStatus(401);
  }
};

function currentUrl(req) {
  return new URL(`${req.protocol}://${req.get('host')}${req.originalUrl}`);
}

function toUser(claims) {
  return {
    id: claims.sub,
    displayName: claims.name || claims.email,
    emails: [{ value: claims.email, verified: claims.email_verified === true }],
    photos: claims.picture ? [{ value: claims.picture }] : [],
    provider: 'google',
  };
}

app.get('/', (req, res) => res.send('You are not logged in!'));
app.get('/failed', (req, res) => res.send('You Failed to log on!'));
app.get('/good', isLoggedIn, (req, res) => res.send(`Welcome mr ${req.session.user.displayName}`));

app.get('/google', async (req, res, next) => {
  try {
    const login = await beginLogin();
    req.session.state = login.state;
    req.session.nonce = login.nonce;
    req.session.codeVerifier = login.codeVerifier;
    req.session.save((err) => {
      if (err) return next(err);
      res.redirect(login.url);
    });
  } catch (err) {
    next(err);
  }
});

app.get('/google/callback', async (req, res, next) => {
  const { state, nonce, codeVerifier } = req.session;
  delete req.session.state;
  delete req.session.nonce;
  delete req.session.codeVerifier;

  try {
    if (!state || !nonce || !codeVerifier) {
      return res.redirect('/failed');
    }

    const claims = await completeLogin(currentUrl(req), { state, nonce, codeVerifier });
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = toUser(claims);
      req.session.claims = claims;
      res.redirect('/good');
    });
  } catch (err) {
    console.error('OIDC callback failed:', err.message);
    res.redirect('/failed');
  }
});

app.get('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.redirect('/');
  });
});

app.get('/oidc-info', isLoggedIn, (req, res) => {
  const claims = req.session.claims;
  res.json({
    authenticated: true,
    id_token: {
      validated: true,
      claims,
    },
    user: {
      id: req.session.user.id,
      displayName: req.session.user.displayName,
      email: req.session.user.emails?.[0]?.value,
      provider: req.session.user.provider,
      name: req.session.user.displayName,
      email_verified: claims.email_verified === true,
      picture: req.session.user.photos?.[0]?.value,
    },
    session: {
      id: req.sessionID,
      cookie: req.session.cookie,
    },
  });
});

ready()
  .then(() => {
    app.listen(3000, () => console.log('App listening on port 3000'));
  })
  .catch((err) => {
    console.error('OIDC discovery failed:', err);
    process.exit(1);
  });
