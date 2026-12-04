'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { db, MINISTRIES } = require('./database');

const BCRYPT_COST = 12;
const SESSION_COOKIE = 'church_session';
const SESSION_MS = 8 * 60 * 60 * 1000; // 8 hours

// On Render (https) the cookie must be "Secure". On your laptop (http) it must not be.
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const SECURE_COOKIE = process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : IS_PRODUCTION;

// ---------- Roles and ministry scopes ----------
const ROLES = {
  super: { label: 'Super Admin', ministries: MINISTRIES.slice() },
  evangelist: { label: 'Evangelist Admin', ministries: ['evangelist', 'general'] },
  youth: { label: 'Youth Admin', ministries: ['youth'] },
  men: { label: "Men's Admin", ministries: ['men', 'fathers'] },
  women: { label: "Women's Admin", ministries: ['women', 'mothers'] },
  sunday_school: { label: 'Sunday School Admin', ministries: ['sunday_school'] }
};

// Only these roles can read prayer requests (change this list if you want more people to see them).
const PRAYER_ROLES = ['super', 'evangelist'];

function ministriesForRole(role) {
  return ROLES[role] ? ROLES[role].ministries : [];
}

function canManage(admin, ministry) {
  return Boolean(admin) && ministriesForRole(admin.role).includes(ministry);
}

function canReadPrayer(admin) {
  return Boolean(admin) && PRAYER_ROLES.includes(admin.role);
}

function canViewActivity(admin) {
  return Boolean(admin) && admin.role === 'super';
}

// ---------- Passwords ----------
// Used when the username does not exist, so the response takes the same time
// as a real login and does not reveal which usernames are real.
const DUMMY_HASH = bcrypt.hashSync('this-is-not-a-real-password', BCRYPT_COST);

function checkNewPassword(password) {
  if (typeof password !== 'string' || password.length < 10) {
    return 'The new password must be at least 10 characters long.';
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return 'The new password is too long. Please use 72 characters or fewer.';
  }
  return null;
}

async function verifyLogin(username, password) {
  const admin = db
    .prepare('SELECT id, username, full_name, password_hash, role, active FROM admins WHERE username = ?')
    .get(username);
  const hash = admin ? admin.password_hash : DUMMY_HASH;
  const passwordOk = await bcrypt.compare(password, hash);
  if (!admin || !passwordOk || !admin.active) return null;
  return admin;
}

// Change-my-password. All the admin's OTHER sessions are signed out.
async function changePassword(adminId, currentSessionId, currentPassword, newPassword) {
  const admin = db.prepare('SELECT id, password_hash FROM admins WHERE id = ? AND active = 1').get(adminId);
  if (!admin) {
    return { ok: false, status: 401, error: 'Your account could not be found. Please sign in again.' };
  }
  if (typeof currentPassword !== 'string' || !(await bcrypt.compare(currentPassword, admin.password_hash))) {
    return { ok: false, status: 400, error: 'Your current password is not correct.' };
  }
  const problem = checkNewPassword(newPassword);
  if (problem) return { ok: false, status: 400, error: problem };
  if (newPassword === currentPassword) {
    return { ok: false, status: 400, error: 'The new password must be different from the current one.' };
  }
  const hash = await bcrypt.hash(newPassword, BCRYPT_COST);
  db.transaction(() => {
    db.prepare("UPDATE admins SET password_hash = ?, password_changed_at = datetime('now') WHERE id = ?").run(hash, adminId);
    db.prepare('DELETE FROM sessions WHERE admin_id = ? AND id <> ?').run(adminId, currentSessionId);
  })();
  return { ok: true };
}

// Render: creates the Super Admin from the ADMIN_USERNAME / ADMIN_PASSWORD / ADMIN_FULL_NAME
// settings when the server starts. If that username already exists, nothing is changed.
async function ensureEnvSuperAdmin() {
  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  const fullName = (process.env.ADMIN_FULL_NAME || '').trim() || 'Super Admin';
  if (!username && !password) return;

  if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) {
    console.error('ADMIN_USERNAME is not allowed. Use 3 to 30 letters, numbers, dots, underscores or dashes.');
    return;
  }
  const problem = checkNewPassword(password);
  if (problem) {
    console.error('ADMIN_PASSWORD is not allowed. ' + problem);
    return;
  }
  if (db.prepare('SELECT id FROM admins WHERE username = ?').get(username)) return;

  const hash = await bcrypt.hash(password, BCRYPT_COST);
  db.prepare('INSERT INTO admins (username, full_name, password_hash, role) VALUES (?, ?, ?, ?)').run(
    username,
    fullName.slice(0, 80),
    hash,
    'super'
  );
  console.log('Super Admin "' + username + '" was created from the ADMIN_USERNAME / ADMIN_PASSWORD settings.');
}

// ---------- Cookies and sessions ----------
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  header.split(';').forEach((part) => {
    const index = part.indexOf('=');
    if (index < 0) return;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch (e) {
      cookies[name] = value;
    }
  });
  return cookies;
}

function setSessionCookie(res, token, maxAgeSeconds) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}` +
      (SECURE_COOKIE ? '; Secure' : '')
  );
}

function deleteExpiredSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
}

function startSession(res, adminId) {
  deleteExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const csrf = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token_hash, admin_id, csrf, expires_at) VALUES (?, ?, ?, ?)').run(
    hashToken(token),
    adminId,
    csrf,
    Date.now() + SESSION_MS
  );
  db.prepare("UPDATE admins SET last_login_at = datetime('now') WHERE id = ?").run(adminId);
  setSessionCookie(res, token, SESSION_MS / 1000);
  return csrf;
}

function endSession(req, res) {
  if (req.session) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.session.id);
  }
  setSessionCookie(res, '', 0);
}

// Middleware: finds the logged-in admin (if any). It never blocks the request.
function loadSession(req, res, next) {
  req.admin = null;
  req.session = null;
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    const row = db
      .prepare(
        `SELECT s.id AS session_id, s.csrf, s.expires_at,
                a.id, a.username, a.full_name, a.role
         FROM sessions s
         JOIN admins a ON a.id = s.admin_id
         WHERE s.token_hash = ? AND a.active = 1`
      )
      .get(hashToken(token));
    if (row && row.expires_at > Date.now()) {
      req.admin = { id: row.id, username: row.username, fullName: row.full_name, role: row.role };
      req.session = { id: row.session_id, csrf: row.csrf };
    } else if (row) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
    }
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.admin) {
    return res.status(401).json({ error: 'Please sign in first.' });
  }
  next();
}

// ---------- CSRF ----------
function safeEqual(a, b) {
  const bufferA = Buffer.from(String(a));
  const bufferB = Buffer.from(String(b));
  if (bufferA.length !== bufferB.length) return false;
  return crypto.timingSafeEqual(bufferA, bufferB);
}

// Must run after requireAdmin. Only POST, PUT and DELETE need the token.
function requireCsrf(req, res, next) {
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'DELETE') {
    const sent = req.get('X-CSRF-Token');
    if (!sent || !req.session || !safeEqual(sent, req.session.csrf)) {
      return res.status(403).json({
        error: 'Your page security token is missing or old. Please refresh the page and try again.'
      });
    }
  }
  next();
}

// ---------- Login rate limiting (5 failures per IP + username in 15 minutes) ----------
const LOGIN_MAX_FAILURES = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map();

function loginKey(ip, username) {
  return `${ip}|${String(username).toLowerCase()}`;
}

function recentFailures(key) {
  const now = Date.now();
  const list = (failures.get(key) || []).filter((time) => now - time < LOGIN_WINDOW_MS);
  if (list.length > 0) failures.set(key, list);
  else failures.delete(key);
  return list;
}

function checkLoginAllowed(key) {
  const list = recentFailures(key);
  if (list.length >= LOGIN_MAX_FAILURES) {
    const seconds = Math.ceil((list[0] + LOGIN_WINDOW_MS - Date.now()) / 1000);
    return { allowed: false, retryAfterSeconds: Math.max(seconds, 1) };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

function recordLoginFailure(key) {
  const list = recentFailures(key);
  list.push(Date.now());
  failures.set(key, list);
}

function clearLoginFailures(key) {
  failures.delete(key);
}

setInterval(() => {
  for (const key of failures.keys()) recentFailures(key);
}, 10 * 60 * 1000).unref();

// ---------- Spam protection for public forms ----------
// 1) Speed limit: each visitor (by IP address) can only do so many of a thing in a time window.
function createLimiter(max, windowMs) {
  const hits = new Map();

  setInterval(() => {
    const now = Date.now();
    for (const [key, list] of hits) {
      const fresh = list.filter((time) => now - time < windowMs);
      if (fresh.length > 0) hits.set(key, fresh);
      else hits.delete(key);
    }
  }, Math.min(windowMs, 10 * 60 * 1000)).unref();

  // Returns 0 if allowed (and counts it), or the number of seconds to wait.
  return function take(key) {
    const now = Date.now();
    const list = (hits.get(key) || []).filter((time) => now - time < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      return Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000));
    }
    list.push(now);
    hits.set(key, list);
    return 0;
  };
}

// Express middleware: rateLimit('comments', 5, 10 * 60 * 1000, 'message')
function rateLimit(name, max, windowMs, message) {
  const take = createLimiter(max, windowMs);
  return (req, res, next) => {
    const wait = take(name + '|' + req.ip);
    if (wait > 0) {
      res.setHeader('Retry-After', String(wait));
      return res.status(429).json({
        error: message || 'You are doing that too fast. Please wait a little and try again.'
      });
    }
    next();
  };
}

// 2) Simple question check ("What is 3 + 4?"). The answer is never stored: the question is
//    signed, so the server can check it later without remembering anything.
const CHALLENGE_SECRET = process.env.CHALLENGE_SECRET || crypto.randomBytes(32).toString('hex');
const CHALLENGE_MS = 30 * 60 * 1000;
const usedChallenges = new Map();

function signChallenge(payload) {
  return crypto.createHmac('sha256', CHALLENGE_SECRET).update(payload).digest('base64url');
}

function createChallenge() {
  const a = 1 + crypto.randomInt(9);
  const b = 1 + crypto.randomInt(9);
  const payload = Buffer.from(JSON.stringify({ a, b, exp: Date.now() + CHALLENGE_MS })).toString('base64url');
  return { question: `What is ${a} + ${b}?`, token: payload + '.' + signChallenge(payload) };
}

// Each question can be tried only ONCE. After a wrong answer, the page must ask for a new question.
function verifyChallenge(token, answer) {
  if (typeof token !== 'string' || token.length > 200) return false;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  if (!safeEqual(parts[1], signChallenge(parts[0]))) return false;

  let data;
  try {
    data = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  } catch (e) {
    return false;
  }
  if (!data || typeof data.exp !== 'number' || data.exp < Date.now()) return false;
  if (usedChallenges.has(token)) return false;
  usedChallenges.set(token, data.exp);

  const given = Number(String(answer).trim());
  return Number.isInteger(given) && given === data.a + data.b;
}

setInterval(() => {
  const now = Date.now();
  for (const [token, expires] of usedChallenges) {
    if (expires < now) usedChallenges.delete(token);
  }
}, 10 * 60 * 1000).unref();

// ---------- Anonymous visitors (for likes) ----------
// The browser keeps a random id and sends it in the X-Visitor-Id header. Only a hash of it is stored.
const VISITOR_SALT = process.env.VISITOR_SALT || 'church-site-visitor-salt';

function visitorHash(req) {
  const sent = req.get('X-Visitor-Id');
  const id = typeof sent === 'string' && /^[a-f0-9]{32}$/.test(sent) ? sent : 'ip:' + req.ip;
  return crypto.createHash('sha256').update(VISITOR_SALT + '|' + id).digest('hex');
}

// ---------- Activity log ----------
function logActivity(admin, action, targetType, targetId, summary) {
  try {
    db.prepare(
      'INSERT INTO activity_log (admin_id, admin_name, action, target_type, target_id, summary) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      admin ? admin.id : null,
      admin ? admin.fullName || admin.username : 'Visitor',
      action,
      targetType || '',
      targetId || null,
      String(summary || '').slice(0, 300)
    );
  } catch (err) {
    console.error('Could not write the activity log:', err.message);
  }
}

// ---------- Security headers ----------
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  'frame-src https://www.youtube-nocookie.com https://www.youtube.com https://www.facebook.com',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  if (IS_PRODUCTION) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
}

module.exports = {
  BCRYPT_COST,
  IS_PRODUCTION,
  ROLES,
  ministriesForRole,
  canManage,
  canReadPrayer,
  canViewActivity,
  checkNewPassword,
  verifyLogin,
  changePassword,
  ensureEnvSuperAdmin,
  startSession,
  endSession,
  loadSession,
  requireAdmin,
  requireCsrf,
  loginKey,
  checkLoginAllowed,
  recordLoginFailure,
  clearLoginFailures,
  rateLimit,
  createChallenge,
  verifyChallenge,
  visitorHash,
  logActivity,
  securityHeaders
};