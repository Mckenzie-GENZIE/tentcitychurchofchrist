'use strict';

const webpush = require('web-push');
const { db, getSetting, setSetting } = require('./database');
const security = require('./security');

// Set VAPID_SUBJECT in Render to your real email, written like: mailto:you@gmail.com
const SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';

let pushReady = false;
let publicKey = '';

// Phone notifications need a pair of keys. They are made once and kept in the database.
function initPush() {
  try {
    let pub = process.env.VAPID_PUBLIC_KEY || getSetting('vapid_public');
    let priv = process.env.VAPID_PRIVATE_KEY || getSetting('vapid_private');
    if (!pub || !priv) {
      const keys = webpush.generateVAPIDKeys();
      pub = keys.publicKey;
      priv = keys.privateKey;
      setSetting('vapid_public', pub);
      setSetting('vapid_private', priv);
    }
    webpush.setVapidDetails(SUBJECT, pub, priv);
    publicKey = pub;
    pushReady = true;
  } catch (err) {
    console.error('Phone notifications are turned off: ' + err.message);
  }
}
initPush();

function isPushReady() {
  return pushReady;
}

function getPublicKey() {
  return publicKey;
}

function clip(value, max) {
  const s = String(value || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '\u2026' : s;
}

// ---------- Who should be told ----------
function adminIdsForRoles(roles) {
  if (roles.length === 0) return [];
  return db
    .prepare(`SELECT id FROM admins WHERE active = 1 AND role IN (${roles.map(() => '?').join(', ')})`)
    .all(...roles)
    .map((row) => row.id);
}

// Every admin who manages this ministry (the Super Admin always does).
function adminIdsForMinistry(ministry) {
  const roles = Object.keys(security.ROLES).filter((role) => security.ROLES[role].ministries.includes(ministry));
  return adminIdsForRoles(roles);
}

// Admins who are allowed to read prayer requests.
function adminIdsForPrayer() {
  const roles = Object.keys(security.ROLES).filter((role) => security.canReadPrayer({ role: role }));
  return adminIdsForRoles(roles);
}

// ---------- Sending ----------
async function sendPush(adminId, payload) {
  if (!pushReady) return;
  let subs;
  try {
    subs = db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE admin_id = ?').all(adminId);
  } catch (err) {
    return;
  }
  if (subs.length === 0) return;

  const message = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: '/panel/dashboard#' + (payload.tab || 'notifications'),
    tab: payload.tab || 'notifications',
    tag: 'church-' + (payload.tab || 'notifications')
  });

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        message,
        { TTL: 86400 }
      );
    } catch (err) {
      if (err && (err.statusCode === 404 || err.statusCode === 410)) {
        // The phone removed its permission: forget it.
        db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(sub.endpoint);
      } else {
        console.error('A phone notification could not be sent: ' + (err && err.message ? err.message : err));
      }
    }
  }
}

// notice = { kind, title, body, tab }   (tab = the dashboard tab to open: comments, prayer, requests)
function notifyAdmins(adminIds, notice) {
  const ids = Array.from(new Set(adminIds));
  if (ids.length === 0) return;
  const title = clip(notice.title, 100);
  const body = clip(notice.body, 200);
  const tab = notice.tab || '';

  try {
    const insert = db.prepare('INSERT INTO notifications (admin_id, kind, title, body, tab) VALUES (?, ?, ?, ?, ?)');
    db.transaction(() => {
      ids.forEach((id) => insert.run(id, notice.kind || 'info', title, body, tab));
    })();
  } catch (err) {
    console.error('Could not save a notification: ' + err.message);
    return;
  }

  ids.forEach((id) => {
    sendPush(id, { title: title, body: body, tab: tab }).catch(() => {});
  });
}

// ---------- Phones that allowed notifications ----------
function saveSubscription(adminId, sub) {
  const keys = sub && sub.keys;
  const endpointOk = sub && typeof sub.endpoint === 'string' && sub.endpoint.indexOf('https://') === 0 && sub.endpoint.length <= 600;
  const keyOk = (value) => typeof value === 'string' && value.length > 0 && value.length <= 200 && /^[A-Za-z0-9_=-]+$/.test(value);
  if (!endpointOk || !keys || !keyOk(keys.p256dh) || !keyOk(keys.auth)) {
    return { ok: false, error: 'That phone notification setup is not valid. Please try turning notifications on again.' };
  }
  db.prepare(
    `INSERT INTO push_subscriptions (admin_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET admin_id = excluded.admin_id, p256dh = excluded.p256dh, auth = excluded.auth`
  ).run(adminId, sub.endpoint, keys.p256dh, keys.auth);
  return { ok: true };
}

function removeSubscription(adminId, endpoint) {
  if (typeof endpoint !== 'string') return;
  db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND admin_id = ?').run(endpoint, adminId);
}

function subscriptionCount(adminId) {
  return db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE admin_id = ?').get(adminId).n;
}

module.exports = {
  isPushReady,
  getPublicKey,
  adminIdsForMinistry,
  adminIdsForPrayer,
  notifyAdmins,
  saveSubscription,
  removeSubscription,
  subscriptionCount
};