'use strict';

const path = require('path');
const express = require('express');
const { db, UPLOADS_DIR } = require('./lib/database');
const security = require('./lib/security');
const api = require('./lib/api');

const IS_PRODUCTION = security.IS_PRODUCTION;
const PORT = Number(process.env.PORT) || 3000;
// On your laptop: this computer only. On Render: it must listen on all addresses.
const HOST = process.env.HOST || (IS_PRODUCTION ? '0.0.0.0' : '127.0.0.1');

const app = express();
app.disable('x-powered-by');

// Render sits behind a proxy: trust it so visitor IP addresses and https are read correctly.
if (IS_PRODUCTION) app.set('trust proxy', 1);

// Render health check (no database, no login).
app.get('/healthz', (req, res) => {
  res.type('text/plain').send('ok');
});

// On Render, send http visitors to https.
if (IS_PRODUCTION) {
  app.use((req, res, next) => {
    if (req.secure) return next();
    res.redirect(301, 'https://' + req.headers.host + req.originalUrl);
  });
}

app.use(security.securityHeaders);
app.use(express.json({ limit: '100kb' }));

// Admin entry points (these come BEFORE the static files on purpose).
app.get(['/panel', '/panel/'], (req, res) => {
  res.redirect('/panel/sign-in.html');
});

app.get('/panel/dashboard', security.loadSession, (req, res) => {
  if (!req.admin) return res.redirect('/panel/sign-in.html');
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'pages', 'admin-panel.html'));
});

app.use('/api', api);

// Uploaded photos and sermon audio (audio supports skipping forward and back).
// Pictures, audio and notice attachments. PDF and Office files are forced to download,
// and every upload is sandboxed so an uploaded file can never run scripts on the site.
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    index: false,
    dotfiles: 'ignore',
    maxAge: '1h',
    acceptRanges: true,
    setHeaders: (res, filePath) => {
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
      if (/\.(pdf|docx|xlsx|pptx)$/i.test(filePath)) {
        res.setHeader('Content-Disposition', 'attachment');
      }
    }
  })
);

// Public site. "extensions: html" lets /notices open notices.html, /sermons open sermons.html, and so on.
app.use(
  express.static(path.join(__dirname, 'public'), {
    extensions: ['html'],
    setHeaders: (res, filePath) => {
      if (/\.(html)$/i.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
    }
  })
);

app.use((req, res) => {
  res.status(404).type('text/plain').send('Page not found. Go back to the home page: /');
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  let status = 500;
  let message = 'Something went wrong on the server. Please look at the terminal for details.';
  if (err && err.type === 'entity.parse.failed') {
    status = 400;
    message = 'The data that was sent could not be read.';
  } else if (err && err.type === 'entity.too.large') {
    status = 413;
    message = 'The data that was sent is too large.';
  } else {
    console.error(err);
  }
  if (req.path.startsWith('/api')) return res.status(status).json({ error: message });
  res.status(status).type('text/plain').send(message);
});

const server = app.listen(PORT, HOST, () => {
  console.log('Church site is running.');
  if (IS_PRODUCTION) {
    console.log('  Mode        : production (Render)');
    console.log('  Listening on: ' + HOST + ':' + PORT);
  } else {
    console.log('  Public site : http://localhost:' + PORT);
    console.log('  Admin login : http://localhost:' + PORT + '/panel');
  }

  // Render: create the Super Admin from the ADMIN_USERNAME / ADMIN_PASSWORD settings.
  security
    .ensureEnvSuperAdmin()
    .catch((err) => console.error('Could not create the Super Admin from the settings: ' + err.message))
    .then(() => {
      const adminCount = db.prepare('SELECT COUNT(*) AS n FROM admins').get().n;
      if (adminCount === 0) {
        console.log('');
        if (IS_PRODUCTION) {
          console.log('NOTE: There is no administrator yet. Set ADMIN_USERNAME, ADMIN_PASSWORD and ADMIN_FULL_NAME in Render, then restart.');
        } else {
          console.log('NOTE: There is no administrator yet. Stop the server (Ctrl+C) and run:  npm run add-admin');
        }
      }
      console.log('');
      console.log('Press Ctrl+C to stop the server.');
    });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error('Port ' + PORT + ' is already being used. Another copy of this server may still be running.');
    console.error('Close the other terminal (or press Ctrl+C in it) and try again.');
  } else {
    console.error('The server could not start:', err.message);
  }
  process.exit(1);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);