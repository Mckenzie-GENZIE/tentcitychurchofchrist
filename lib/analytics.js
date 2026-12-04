'use strict';

const crypto = require('crypto');
const { db } = require('./database');
const { IS_PRODUCTION } = require('./security');

// Days follow this time zone. Change it on Render with a SITE_TIMEZONE setting if needed.
const SITE_TIMEZONE = process.env.SITE_TIMEZONE || 'Pacific/Port_Moresby';
const COOKIE = 'church_vid';
const ID_PATTERN = /^[a-f0-9]{32}$/;
const SALT = process.env.VISITOR_SALT || 'church-site-visitor-salt';
const BOT_PATTERN = /bot|crawl|spider|slurp|preview|monitor|uptime|lighthouse|headless|facebookexternalhit/i;

db.exec(`
  CREATE TABLE IF NOT EXISTS daily_visitors (
    day          TEXT NOT NULL,
    visitor_hash TEXT NOT NULL,
    first_seen   TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (day, visitor_hash)
  );
  CREATE TABLE IF NOT EXISTS daily_stats (
    day      TEXT PRIMARY KEY,
    visitors INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_daily_visitors_hash ON daily_visitors(visitor_hash);
`);

function makeFormatter(zone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
}

let formatter;
try {
  formatter = makeFormatter(SITE_TIMEZONE);
  formatter.format(new Date());
} catch (e) {
  console.error('SITE_TIMEZONE "' + SITE_TIMEZONE + '" is not valid. Using UTC instead.');
  formatter = makeFormatter('UTC');
}

// Today's date (YYYY-MM-DD) in the website's time zone.
function dayString(date) {
  return formatter.format(date || new Date());
}

function addDays(day, count) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + count)).toISOString().slice(0, 10);
}

function weekStartOf(day) {
  const [y, m, d] = day.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(day, -((weekday + 6) % 7)); // weeks start on Monday
}

function isBot(userAgent) {
  return BOT_PATTERN.test(String(userAgent || ''));
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

// A first-party visitor id kept in a cookie (and in the browser's storage by site.js).
// Only a hash of it is stored in the database.
function visitorKey(req, res) {
  let id = readCookie(req, COOKIE);
  if (!id || !ID_PATTERN.test(id)) {
    const sent = req.get('X-Visitor-Id');
    id = sent && ID_PATTERN.test(sent) ? sent : crypto.randomBytes(16).toString('hex');
    res.append(
      'Set-Cookie',
      `${COOKIE}=${id}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${IS_PRODUCTION ? '; Secure' : ''}`
    );
  }
  return crypto.createHash('sha256').update(SALT + '|visit|' + id).digest('hex');
}

// One visitor counts once per day. The primary key makes duplicates impossible,
// and the transaction keeps the daily total in step with it.
const insertVisitor = db.prepare('INSERT OR IGNORE INTO daily_visitors (day, visitor_hash) VALUES (?, ?)');
const bumpDay = db.prepare(
  'INSERT INTO daily_stats (day, visitors) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET visitors = visitors + 1'
);
const record = db.transaction((day, hash) => {
  if (insertVisitor.run(day, hash).changes === 1) {
    bumpDay.run(day);
    return true;
  }
  return false;
});

function recordVisit(hash) {
  return record(dayString(), hash);
}

function getStats() {
  const today = dayString();
  const weekStart = weekStartOf(today);
  const monthStart = today.slice(0, 8) + '01';
  const one = (sql, ...params) => db.prepare(sql).get(...params).n;

  const todayCount = one('SELECT COALESCE(SUM(visitors), 0) AS n FROM daily_stats WHERE day = ?', today);
  const week = one('SELECT COUNT(DISTINCT visitor_hash) AS n FROM daily_visitors WHERE day >= ?', weekStart);
  const month = one('SELECT COUNT(DISTINCT visitor_hash) AS n FROM daily_visitors WHERE day >= ?', monthStart);
  const total = one('SELECT COUNT(DISTINCT visitor_hash) AS n FROM daily_visitors');

  // Last 30 days
  const dailyMap = {};
  db.prepare('SELECT day, visitors FROM daily_stats WHERE day >= ?')
    .all(addDays(today, -29))
    .forEach((row) => {
      dailyMap[row.day] = row.visitors;
    });
  const daily = [];
  for (let i = 29; i >= 0; i--) {
    const day = addDays(today, -i);
    daily.push({ day: day, visitors: dailyMap[day] || 0 });
  }

  // Last 12 weeks (each bar adds up the daily unique visitors)
  const weekRows = db.prepare('SELECT day, visitors FROM daily_stats WHERE day >= ?').all(addDays(weekStart, -77));
  const weekly = [];
  for (let i = 11; i >= 0; i--) {
    const start = addDays(weekStart, -7 * i);
    const end = addDays(start, 6);
    let sum = 0;
    weekRows.forEach((row) => {
      if (row.day >= start && row.day <= end) sum += row.visitors;
    });
    weekly.push({ start: start, visitors: sum });
  }

  // Last 12 months
  const [ty, tm] = today.split('-').map(Number);
  const firstMonth = new Date(Date.UTC(ty, tm - 12, 1)).toISOString().slice(0, 10);
  const monthMap = {};
  db.prepare('SELECT substr(day, 1, 7) AS month, SUM(visitors) AS visitors FROM daily_stats WHERE day >= ? GROUP BY substr(day, 1, 7)')
    .all(firstMonth)
    .forEach((row) => {
      monthMap[row.month] = row.visitors;
    });
  const monthly = [];
  for (let i = 11; i >= 0; i--) {
    const key = new Date(Date.UTC(ty, tm - 1 - i, 1)).toISOString().slice(0, 7);
    monthly.push({ month: key, visitors: monthMap[key] || 0 });
  }

  const history = db.prepare('SELECT day, visitors FROM daily_stats ORDER BY day DESC LIMIT 90').all();

  return { timezone: SITE_TIMEZONE, today: todayCount, week, month, total, daily, weekly, monthly, history };
}

module.exports = { SITE_TIMEZONE, dayString, isBot, visitorKey, recordVisit, getStats };