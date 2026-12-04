'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const {
  db,
  MINISTRIES,
  MINISTRY_LABELS,
  MAIN_MINISTRIES,
  NOTICE_STATUSES,
  NOTICE_CATEGORIES,
  EVENT_STATUSES,
  REQUEST_TYPES,
  ENGAGEMENT_TARGETS,
  VIEW_SECTIONS,
  UPLOADS_DIR,
  REQUESTS_DIR,
  getSetting,
  setSetting
} = require('./database');
const security = require('./security');
const notify = require('./notify');
const analytics = require('./analytics');
const { ROLES, canManage, ministriesForRole, loadSession, requireAdmin, requireCsrf, logActivity } = security;

const router = express.Router();

// ---------- Small helpers ----------
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function wrap(handler) {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };
}

function text(value, label, options) {
  const max = options.max;
  const required = Boolean(options.required);
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw new ApiError(400, `${label} must be text.`);
  const clean = value.trim();
  if (required && clean.length === 0) throw new ApiError(400, `${label} is required.`);
  if (clean.length > max) throw new ApiError(400, `${label} is too long (maximum ${max} characters).`);
  return clean;
}

function dateText(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, `${label} must be a date written as YYYY-MM-DD.`);
  }
  const [y, m, d] = value.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  const real = check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
  if (!real || y < 2000 || y > 2100) {
    throw new ApiError(400, `${label} is not a valid date between the years 2000 and 2100.`);
  }
  return value;
}

function optionalDate(value, label) {
  if (value === undefined || value === null || value === '') return null;
  return dateText(value, label);
}

function flag(value) {
  return value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0;
}

function optionalMinistry(value) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string' || !MINISTRIES.includes(value)) throw new ApiError(400, 'Unknown ministry.');
  return value;
}

function ministryFor(admin, value) {
  if (typeof value !== 'string' || !MINISTRIES.includes(value)) {
    throw new ApiError(400, 'Please choose a valid ministry.');
  }
  if (!canManage(admin, value)) {
    throw new ApiError(403, 'You are not allowed to manage that ministry.');
  }
  return value;
}

function idValue(value, message) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new ApiError(400, message || 'That item number is not valid.');
  return id;
}

function idParam(req) {
  return idValue(req.params.id);
}

function scopeClause(admin, alias) {
  const list = ministriesForRole(admin.role);
  const prefix = alias ? alias + '.' : '';
  return { sql: `${prefix}ministry IN (${list.map(() => '?').join(', ')})`, params: list };
}

function loadOwnedRow(table, req) {
  const id = idParam(req);
  const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  if (!row) throw new ApiError(404, 'That item was not found. It may already have been deleted.');
  if (!canManage(req.admin, row.ministry)) {
    throw new ApiError(403, 'You are not allowed to change items that belong to another ministry.');
  }
  return row;
}

function todayString() {
  return analytics.dayString();
}

function removeFile(filePath) {
  try {
    fs.unlinkSync(filePath);
  } catch (e) {
    // Already gone.
  }
}

function shorten(value, length) {
  const s = String(value || '');
  return s.length > length ? s.slice(0, length - 1) + '\u2026' : s;
}

function countsSql(type, alias) {
  return (
    `(SELECT COUNT(*) FROM likes l WHERE l.target_type = '${type}' AND l.target_id = ${alias}.id) AS like_count, ` +
    `(SELECT COUNT(*) FROM comments c WHERE c.target_type = '${type}' AND c.target_id = ${alias}.id) AS comment_count`
  );
}

function likedSql(type, alias) {
  return (
    `(SELECT COUNT(*) FROM likes l2 WHERE l2.target_type = '${type}' AND l2.target_id = ${alias}.id ` +
    `AND l2.visitor_hash = ?) AS liked`
  );
}

function targetType(value) {
  if (typeof value !== 'string' || !Object.prototype.hasOwnProperty.call(ENGAGEMENT_TARGETS, value)) {
    throw new ApiError(400, 'You can only like or comment on announcements, notices and photos.');
  }
  return value;
}

function targetVisible(type, id) {
  const row = db.prepare(`SELECT * FROM ${ENGAGEMENT_TARGETS[type]} WHERE id = ?`).get(id);
  if (!row) return false;
  if (type === 'photo') return true;
  if (!row.published) return false;
  if (type === 'notice' && row.expires_at && row.expires_at < todayString()) return false;
  return true;
}

// ---------- Video links (YouTube and Facebook only) ----------
function parseVideoUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch (e) {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

  if (host === 'youtu.be' || host === 'youtube.com') {
    let id = null;
    if (host === 'youtu.be') {
      id = url.pathname.slice(1).split('/')[0];
    } else if (url.pathname === '/watch') {
      id = url.searchParams.get('v');
    } else {
      const match = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/);
      id = match ? match[1] : null;
    }
    if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
    return { url: url.href, embed: 'https://www.youtube-nocookie.com/embed/' + id };
  }

  if (host === 'facebook.com' || host === 'fb.watch') {
    return {
      url: url.href,
      embed: 'https://www.facebook.com/plugins/video.php?show_text=false&href=' + encodeURIComponent(url.href)
    };
  }
  return null;
}

// ---------- Main Bible verse ----------
const DEFAULT_VERSE = {
  reference: 'Romans 16:16',
  text: 'Salute one another with an holy kiss. The churches of Christ salute you.'
};

function readMainVerse() {
  return {
    mode: getSetting('verse_mode', 'manual') === 'auto' ? 'auto' : 'manual',
    reference: getSetting('verse_reference', DEFAULT_VERSE.reference),
    text: getSetting('verse_text', DEFAULT_VERSE.text)
  };
}

function canManageMainVerse(admin) {
  return Boolean(admin) && (admin.role === 'super' || admin.role === 'evangelist');
}

router.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// =====================================================================
// PUBLIC ROUTES  (/api/public/*  - no login)
// The limits below are very high on purpose. They only stop a robot from flooding the site;
// normal members will never see them.
// =====================================================================
const commentCap = security.rateLimit('comments', 300, 10 * 60 * 1000, 'Too many comments are coming in right now. Please try again in a few minutes.');
const likeCap = security.rateLimit('likes', 600, 10 * 60 * 1000);
const viewCap = security.rateLimit('views', 1200, 10 * 60 * 1000);
const prayerCap = security.rateLimit('prayer', 100, 60 * 60 * 1000, 'Too many requests are coming in right now. Please try again in a little while.');
const memberRequestCap = security.rateLimit('member-requests', 60, 60 * 60 * 1000, 'Too many requests are coming in right now. Please try again in a little while.');

router.get(
  '/public/main-verse',
  wrap((req, res) => {
    const setting = readMainVerse();
    if (setting.mode === 'auto') {
      const total = db.prepare('SELECT COUNT(*) AS n FROM verses WHERE published = 1').get().n;
      if (total > 0) {
        const [y, m, d] = todayString().split('-').map(Number);
        const dayNumber = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
        const row = db
          .prepare('SELECT reference, text FROM verses WHERE published = 1 ORDER BY id LIMIT 1 OFFSET ?')
          .get(dayNumber % total);
        return res.json({ mode: 'auto', reference: row.reference, text: row.text });
      }
    }
    res.json({ mode: setting.mode, reference: setting.reference, text: setting.text });
  })
);

router.get(
  '/public/announcements',
  wrap((req, res) => {
    const ministry = optionalMinistry(req.query.ministry);
    const items = db
      .prepare(
        `SELECT a.id, a.ministry, a.title, a.description, a.bible_reference, a.created_at,
                ${countsSql('announcement', 'a')}, ${likedSql('announcement', 'a')}
         FROM announcements a
         WHERE a.published = 1 AND (? IS NULL OR a.ministry = ?)
         ORDER BY a.created_at DESC, a.id DESC LIMIT 200`
      )
      .all(security.visitorHash(req), ministry, ministry);
    res.json({ items });
  })
);

function noticeAttachments(noticeId) {
  return db
    .prepare('SELECT id, filename, original_name, mime FROM notice_attachments WHERE notice_id = ? ORDER BY id')
    .all(noticeId)
    .map((a) => ({ id: a.id, name: a.original_name, mime: a.mime, url: '/uploads/' + a.filename }));
}

function eventToJson(row) {
  return {
    id: row.id,
    ministry: row.ministry,
    title: row.title,
    description: row.description,
    event_date: row.event_date,
    event_time: row.event_time,
    location: row.location,
    status: row.status,
    published: row.published,
    created_at: row.created_at,
    poster_url: row.poster_file ? '/uploads/' + row.poster_file : ''
  };
}

router.get(
  '/public/notices',
  wrap((req, res) => {
    const ministry = optionalMinistry(req.query.ministry);
    const category =
      typeof req.query.category === 'string' && NOTICE_CATEGORIES.includes(req.query.category) ? req.query.category : null;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 100);
    const items = db
      .prepare(
        `SELECT n.id, n.ministry, n.title, n.body, n.category, n.pinned, n.urgent, n.expires_at, n.created_at,
                (SELECT COUNT(*) FROM notice_attachments a WHERE a.notice_id = n.id) AS attachment_count,
                ${countsSql('notice', 'n')}, ${likedSql('notice', 'n')}
         FROM notices n
         WHERE n.published = 1 AND n.status = 'published'
           AND (n.expires_at IS NULL OR n.expires_at >= ?)
           AND (? IS NULL OR n.ministry = ?)
           AND (? IS NULL OR n.category = ?)
         ORDER BY n.pinned DESC, n.urgent DESC, n.created_at DESC, n.id DESC LIMIT ?`
      )
      .all(security.visitorHash(req), todayString(), ministry, ministry, category, category, limit);
    res.json({ items });
  })
);

router.get(
  '/public/notices/:id',
  wrap((req, res) => {
    const id = idParam(req);
    const row = db
      .prepare(
        `SELECT n.id, n.ministry, n.title, n.body, n.category, n.pinned, n.urgent, n.expires_at, n.created_at,
                ${countsSql('notice', 'n')}, ${likedSql('notice', 'n')}
         FROM notices n
         WHERE n.id = ? AND n.published = 1 AND n.status = 'published'
           AND (n.expires_at IS NULL OR n.expires_at >= ?)`
      )
      .get(security.visitorHash(req), id, todayString());
    if (!row) throw new ApiError(404, 'That notice was not found.');
    res.json({ item: Object.assign({}, row, { attachments: noticeAttachments(row.id) }) });
  })
);

// ?when=upcoming (default) | past | all
router.get(
  '/public/events',
  wrap((req, res) => {
    const ministry = optionalMinistry(req.query.ministry);
    const when = req.query.when === 'past' ? 'past' : req.query.when === 'all' ? 'all' : 'upcoming';
    const today = todayString();
    let where = '1 = 1';
    let order = 'event_date ASC, event_time ASC, id ASC';
    const params = [];
    if (when === 'upcoming') {
      where = "status = 'scheduled' AND event_date >= ?";
      params.push(today);
    } else if (when === 'past') {
      where = "(status <> 'scheduled' OR event_date < ?)";
      order = 'event_date DESC, event_time DESC, id DESC';
      params.push(today);
    }
    const rows = db
      .prepare(
        `SELECT * FROM events
         WHERE published = 1 AND (? IS NULL OR ministry = ?) AND ${where}
         ORDER BY ${order} LIMIT 100`
      )
      .all(ministry, ministry, ...params);
    res.json({ items: rows.map(eventToJson) });
  })
);

router.get(
  '/public/events/:id',
  wrap((req, res) => {
    const row = db.prepare('SELECT * FROM events WHERE id = ? AND published = 1').get(idParam(req));
    if (!row) throw new ApiError(404, 'That event was not found.');
    res.json({ item: eventToJson(row) });
  })
);

router.get(
  '/public/verses',
  wrap((req, res) => {
    const ministry = optionalMinistry(req.query.ministry);
    const items = db
      .prepare(
        `SELECT id, ministry, reference, text
         FROM verses
         WHERE published = 1 AND (? IS NULL OR ministry = ?)
         ORDER BY id DESC LIMIT 200`
      )
      .all(ministry, ministry);
    res.json({ items });
  })
);

router.get(
  '/public/verse-of-the-day',
  wrap((req, res) => {
    const total = db.prepare('SELECT COUNT(*) AS n FROM verses WHERE published = 1').get().n;
    if (total === 0) return res.json({ item: null });
    const [y, m, d] = todayString().split('-').map(Number);
    const dayNumber = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    const item = db
      .prepare('SELECT ministry, reference, text FROM verses WHERE published = 1 ORDER BY id LIMIT 1 OFFSET ?')
      .get(dayNumber % total);
    res.json({ item });
  })
);

router.get(
  '/public/photos',
  wrap((req, res) => {
    const ministry = optionalMinistry(req.query.ministry);
    const rows = db
      .prepare(
        `SELECT p.id, p.ministry, p.caption, p.filename, p.created_at,
                ${countsSql('photo', 'p')}, ${likedSql('photo', 'p')}
         FROM photos p
         WHERE (? IS NULL OR p.ministry = ?)
         ORDER BY p.id DESC LIMIT 500`
      )
      .all(security.visitorHash(req), ministry, ministry);
    res.json({ items: rows.map(photoToJson) });
  })
);

router.get(
  '/public/sermons',
  wrap((req, res) => {
    const ministry = optionalMinistry(req.query.ministry);
    const rows = db
      .prepare(
        `SELECT * FROM sermons
         WHERE published = 1 AND (? IS NULL OR ministry = ?)
         ORDER BY sermon_date DESC, id DESC LIMIT 200`
      )
      .all(ministry, ministry);
    res.json({ items: rows.map(sermonToJson) });
  })
);

router.get(
  '/public/sermons/:id',
  wrap((req, res) => {
    const row = db.prepare('SELECT * FROM sermons WHERE id = ? AND published = 1').get(idParam(req));
    if (!row) throw new ApiError(404, 'That sermon was not found.');
    res.json({ item: sermonToJson(row) });
  })
);

const CHURCH_INFO_KEYS = ['church_intro', 'church_history', 'church_mission', 'church_vision'];

function readChurchInfo() {
  return {
    intro: getSetting('church_intro', ''),
    history: getSetting('church_history', ''),
    mission: getSetting('church_mission', ''),
    vision: getSetting('church_vision', '')
  };
}

function profileOrder(rows) {
  return MAIN_MINISTRIES.map((key) => rows.find((r) => r.ministry === key)).filter(Boolean);
}

function evangelistToJson(row) {
  return {
    name: row.name,
    title: row.title,
    biography: row.biography,
    photo_url: row.photo_file ? '/uploads/' + row.photo_file : '',
    updated_at: row.updated_at
  };
}

router.get(
  '/public/church-info',
  wrap((req, res) => {
    res.json(readChurchInfo());
  })
);

router.get(
  '/public/ministries',
  wrap((req, res) => {
    const rows = db
      .prepare('SELECT ministry, name, summary, leadership, activities, meeting_info FROM ministry_profiles')
      .all();
    res.json({ items: profileOrder(rows) });
  })
);

router.get(
  '/public/ministries/:key',
  wrap((req, res) => {
    const key = req.params.key;
    if (!MAIN_MINISTRIES.includes(key)) throw new ApiError(404, 'That ministry was not found.');
    const row = db
      .prepare('SELECT ministry, name, summary, leadership, activities, meeting_info FROM ministry_profiles WHERE ministry = ?')
      .get(key);
    if (!row) throw new ApiError(404, 'That ministry was not found.');
    res.json({ item: row });
  })
);

router.get(
  '/public/evangelist',
  wrap((req, res) => {
    const row = db.prepare('SELECT * FROM evangelist_profile WHERE id = 1').get();
    res.json({ item: evangelistToJson(row) });
  })
);

// ----- Comments (no puzzle, no waiting: just a name and a comment) -----
router.get(
  '/public/comments',
  wrap((req, res) => {
    const type = targetType(req.query.type);
    const id = idValue(req.query.id);
    if (!targetVisible(type, id)) throw new ApiError(404, 'That item was not found.');
    const items = db
      .prepare(
        `SELECT id, name, body, created_at FROM comments
         WHERE target_type = ? AND target_id = ?
         ORDER BY id ASC LIMIT 200`
      )
      .all(type, id);
    res.json({ items });
  })
);

const TARGET_LABELS = { announcement: 'announcement', notice: 'notice', photo: 'photo' };

router.post(
  '/public/comments',
  commentCap,
  wrap((req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const type = targetType(body.type);
    const id = idValue(body.id);
    if (!targetVisible(type, id)) throw new ApiError(404, 'That item was not found.');
    const name = text(body.name, 'Your name', { max: 40, required: true });
    const comment = text(body.body, 'Your comment', { max: 500, required: true });
    const info = db
      .prepare('INSERT INTO comments (target_type, target_id, name, body, visitor_hash) VALUES (?, ?, ?, ?, ?)')
      .run(type, id, name, comment, security.visitorHash(req));
    const item = db
      .prepare('SELECT id, name, body, created_at FROM comments WHERE id = ?')
      .get(info.lastInsertRowid);

    // Tell the admins who manage this ministry.
    const target = db.prepare(`SELECT ministry FROM ${ENGAGEMENT_TARGETS[type]} WHERE id = ?`).get(id);
    if (target) {
      notify.notifyAdmins(notify.adminIdsForMinistry(target.ministry), {
        kind: 'comment',
        title: 'New comment on a ' + TARGET_LABELS[type],
        body: name + ': ' + comment,
        tab: 'comments'
      });
    }
    res.status(201).json({ item });
  })
);

// ----- Likes (tap again to remove your like) -----
router.post(
  '/public/likes',
  likeCap,
  wrap((req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const type = targetType(body.type);
    const id = idValue(body.id);
    if (!targetVisible(type, id)) throw new ApiError(404, 'That item was not found.');
    const visitor = security.visitorHash(req);
    const existing = db
      .prepare('SELECT id FROM likes WHERE target_type = ? AND target_id = ? AND visitor_hash = ?')
      .get(type, id, visitor);
    let liked;
    if (existing) {
      db.prepare('DELETE FROM likes WHERE id = ?').run(existing.id);
      liked = false;
    } else {
      db.prepare('INSERT INTO likes (target_type, target_id, visitor_hash) VALUES (?, ?, ?)').run(type, id, visitor);
      liked = true;
    }
    const likeCount = db
      .prepare('SELECT COUNT(*) AS n FROM likes WHERE target_type = ? AND target_id = ?')
      .get(type, id).n;
    res.json({ liked, like_count: likeCount });
  })
);

// ----- Views: every visit is counted (only admins can see the numbers) -----
// ----- Visits: one unique visitor is counted once per day, however often they refresh -----
router.post(
  '/public/views',
  viewCap,
  wrap((req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (typeof body.section !== 'string' || !VIEW_SECTIONS.includes(body.section)) {
      throw new ApiError(400, 'Unknown section.');
    }
    if (!analytics.isBot(req.get('User-Agent'))) {
      analytics.recordVisit(analytics.visitorKey(req, res));
      db.prepare(
        `INSERT INTO view_stats (section, day, views) VALUES (?, ?, 1)
         ON CONFLICT (section, day) DO UPDATE SET views = views + 1`
      ).run(body.section, analytics.dayString());
    }
    res.json({ ok: true });
  })
);

// ----- Prayer requests (no waiting between requests) -----
router.post(
  '/public/prayer-requests',
  prayerCap,
  wrap((req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const name = text(body.name, 'Your name', { max: 60, required: true });
    const contact = text(body.contact, 'Contact', { max: 100, required: false });
    const message = text(body.message, 'Prayer request', { max: 1000, required: true });
    db.prepare('INSERT INTO prayer_requests (name, contact, message) VALUES (?, ?, ?)').run(name, contact, message);
    notify.notifyAdmins(notify.adminIdsForPrayer(), {
      kind: 'prayer',
      title: 'New prayer request',
      body: name + ': ' + message,
      tab: 'prayer'
    });
    res.status(201).json({ ok: true });
  })
);

// ----- Member requests: post, photo, voice note, video, file, or admin access -----
const REQUEST_TYPE_LABELS = {
  post: 'post',
  photo: 'photo',
  voice: 'voice note',
  video: 'video',
  file: 'file',
  access: 'admin access request',
  other: 'message'
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const OFFICE_TYPES = {
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};

function readFirstBytes(filePath, length) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const bytes = Buffer.alloc(length);
    fs.readSync(fd, bytes, 0, length, 0);
    return bytes;
  } catch (e) {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

// Looks at the first bytes of the file, so a renamed program cannot pass as a picture or recording.
function detectAttachment(filePath, reqType, originalName) {
  const b = readFirstBytes(filePath, 16);
  if (!b) return null;
  const at = (start, end) => b.toString('latin1', start, end);

  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { category: 'image', ext: '.jpg', mime: 'image/jpeg' };
  if (b.subarray(0, 8).equals(PNG_SIGNATURE)) return { category: 'image', ext: '.png', mime: 'image/png' };
  if (at(0, 6) === 'GIF87a' || at(0, 6) === 'GIF89a') return { category: 'image', ext: '.gif', mime: 'image/gif' };
  if (at(0, 4) === 'RIFF' && at(8, 12) === 'WEBP') return { category: 'image', ext: '.webp', mime: 'image/webp' };
  if (at(0, 4) === 'RIFF' && at(8, 12) === 'WAVE') return { category: 'audio', ext: '.wav', mime: 'audio/wav' };
  if (at(0, 4) === 'OggS') return { category: 'audio', ext: '.ogg', mime: 'audio/ogg' };
  if (at(0, 5) === '#!AMR') return { category: 'audio', ext: '.amr', mime: 'audio/amr' };

  // MP4 family: iPhone voice notes (.m4a) and phone videos (.mp4 / .mov)
  if (at(4, 8) === 'ftyp') {
    if (reqType === 'voice') return { category: 'audio', ext: '.m4a', mime: 'audio/mp4' };
    if (at(8, 12) === 'qt  ') return { category: 'video', ext: '.mov', mime: 'video/quicktime' };
    return { category: 'video', ext: '.mp4', mime: 'video/mp4' };
  }

  // WebM: voice notes recorded in Chrome and Android, and some videos
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    if (reqType === 'voice') return { category: 'audio', ext: '.webm', mime: 'audio/webm' };
    return { category: 'video', ext: '.webm', mime: 'video/webm' };
  }

  if (at(0, 4) === '%PDF') return { category: 'doc', ext: '.pdf', mime: 'application/pdf' };

  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) {
    const ext = path.extname(String(originalName || '')).toLowerCase();
    if (OFFICE_TYPES[ext]) return { category: 'doc', ext: ext, mime: OFFICE_TYPES[ext] };
    return null;
  }

  if (at(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) {
    return { category: 'audio', ext: '.mp3', mime: 'audio/mpeg' };
  }
  return null;
}

function safeFileName(original, ext) {
  const base =
    path
      .basename(String(original || 'file'))
      .replace(/\.[^.]*$/, '')
      .replace(/[^A-Za-z0-9 _()-]/g, '')
      .trim()
      .slice(0, 60) || 'file';
  return base + ext;
}

function categoryOfMime(mime) {
  if (String(mime).indexOf('image/') === 0) return 'image';
  if (String(mime).indexOf('audio/') === 0) return 'audio';
  if (String(mime).indexOf('video/') === 0) return 'video';
  return 'doc';
}

const requestUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, REQUESTS_DIR),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + '.upload')
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 }
});

function receiveRequestFile(req, res, next) {
  requestUpload.single('attachment')(req, res, (err) => {
    if (!err) return next();
    next(uploadError(err, 'That file is bigger than 25 MB. Please choose a smaller one.', 'Please send one file at a time.'));
  });
}

const NEEDED_CATEGORY = { photo: 'image', voice: 'audio', video: 'video', file: 'doc' };
const NEEDED_TEXT = {
  photo: 'a picture (JPG, PNG, WEBP or GIF)',
  voice: 'a voice recording',
  video: 'a video',
  file: 'a PDF, Word, Excel or PowerPoint file'
};

router.post(
  '/public/member-requests',
  memberRequestCap,
  receiveRequestFile,
  wrap((req, res) => {
    const file = req.file;
    let finalPath = null;
    try {
      const body = req.body || {};
      if (typeof body.ministry !== 'string' || !MINISTRIES.includes(body.ministry)) {
        throw new ApiError(400, 'Please choose a valid ministry section.');
      }
      if (typeof body.req_type !== 'string' || !REQUEST_TYPES.includes(body.req_type)) {
        throw new ApiError(400, 'Please choose what you want to send.');
      }
      const ministry = body.ministry;
      const reqType = body.req_type;
      const name = text(body.name, 'Your name', { max: 60, required: true });
      const contact = text(body.contact, 'Contact', { max: 100, required: false });
      const title = text(body.title, 'Title', { max: 150, required: false });
      const message = text(body.message, 'Message', { max: 3000, required: false });

      if (NEEDED_CATEGORY[reqType] && !file) {
        throw new ApiError(400, 'Please choose or record ' + NEEDED_TEXT[reqType] + ' first.');
      }
      if (reqType === 'post' && !message) throw new ApiError(400, 'Please write your post.');
      if (!file && !message && !title) throw new ApiError(400, 'Please write a message.');

      let attachment = { name: '', file: '', mime: '' };
      if (file) {
        const kind = detectAttachment(file.path, reqType, file.originalname);
        if (!kind) {
          throw new ApiError(400, 'That file type is not allowed. You can send pictures, voice notes, videos, PDF, Word, Excel or PowerPoint files.');
        }
        if (NEEDED_CATEGORY[reqType] && kind.category !== NEEDED_CATEGORY[reqType]) {
          throw new ApiError(400, 'That file is not ' + NEEDED_TEXT[reqType] + '.');
        }
        finalPath = file.path.replace(/\.upload$/, '') + kind.ext;
        fs.renameSync(file.path, finalPath);
        attachment = {
          name: safeFileName(file.originalname, kind.ext),
          file: path.basename(finalPath),
          mime: kind.mime
        };
      }

      db.prepare(
        `INSERT INTO member_requests
           (ministry, req_type, name, contact, title, message, attachment_name, attachment_file, attachment_mime)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(ministry, reqType, name, contact, title, message, attachment.name, attachment.file, attachment.mime);

      notify.notifyAdmins(notify.adminIdsForMinistry(ministry), {
        kind: 'request',
        title: 'New ' + REQUEST_TYPE_LABELS[reqType] + ' for ' + MINISTRY_LABELS[ministry],
        body: name + ': ' + (title || message || attachment.name || 'sent something for you to review'),
        tab: 'requests'
      });

      res.status(201).json({ ok: true });
    } catch (err) {
      if (file) removeFile(finalPath || file.path);
      throw err;
    }
  })
);

// =====================================================================
// ADMIN ROUTES  (/api/admin/*)
// =====================================================================
router.use('/admin', loadSession);

// The ONE admin route that does not need a login (it is how you log in).
router.post(
  '/admin/login',
  wrap(async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password || username.length > 50 || password.length > 200) {
      throw new ApiError(400, 'Please type your username and your password.');
    }

    const key = security.loginKey(req.ip, username);
    const gate = security.checkLoginAllowed(key);
    if (!gate.allowed) {
      res.setHeader('Retry-After', String(gate.retryAfterSeconds));
      const minutes = Math.ceil(gate.retryAfterSeconds / 60);
      throw new ApiError(
        429,
        `Too many wrong attempts. Please wait about ${minutes} minute${minutes === 1 ? '' : 's'} and try again.`
      );
    }

    const admin = await security.verifyLogin(username, password);
    if (!admin) {
      security.recordLoginFailure(key);
      throw new ApiError(401, 'Wrong username or password.');
    }

    security.clearLoginFailures(key);
    security.startSession(res, admin.id);
    logActivity({ id: admin.id, fullName: admin.full_name, username: admin.username }, 'login', 'admin', admin.id, 'Signed in');
    res.json({ ok: true });
  })
);

// Everything below this line needs a login. Changes also need the CSRF token.
router.use('/admin', requireAdmin);
router.use('/admin', requireCsrf);

router.post(
  '/admin/logout',
  wrap((req, res) => {
    logActivity(req.admin, 'logout', 'admin', req.admin.id, 'Signed out');
    security.endSession(req, res);
    res.json({ ok: true });
  })
);

router.get(
  '/admin/me',
  wrap((req, res) => {
    const role = ROLES[req.admin.role];
        res.json({
      username: req.admin.username,
      fullName: req.admin.fullName,
      role: req.admin.role,
      roleLabel: role.label,
      ministries: role.ministries.map((key) => ({ key, label: MINISTRY_LABELS[key] })),
      mainMinistries: MAIN_MINISTRIES.filter((key) => canManage(req.admin, key)).map((key) => ({
        key,
        label: MINISTRY_LABELS[key]
      })),
      canReadPrayer: security.canReadPrayer(req.admin),
      canViewActivity: security.canViewActivity(req.admin),
      canManageMainVerse: canManageMainVerse(req.admin),
      canEditChurchInfo: canManageMainVerse(req.admin),
      canManageEvangelist: canManage(req.admin, 'evangelist'),
      csrfToken: req.session.csrf
    });
  })
);

const passwordLimit = security.rateLimit('password', 5, 15 * 60 * 1000, 'Too many tries. Please wait a few minutes.');

router.post(
  '/admin/change-password',
  passwordLimit,
  wrap(async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const result = await security.changePassword(req.admin.id, req.session.id, body.current_password, body.new_password);
    if (!result.ok) throw new ApiError(result.status === 401 ? 400 : result.status, result.error);
    logActivity(req.admin, 'password_changed', 'admin', req.admin.id, 'Changed own password');
    res.json({ ok: true });
  })
);

router.get(
  '/admin/overview',
  wrap((req, res) => {
    const scope = scopeClause(req.admin);
    const count = (table, extra) =>
      db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${scope.sql}${extra || ''}`).get(...scope.params).n;

    const engagementTotal = (tableName) => {
      let total = 0;
      Object.keys(ENGAGEMENT_TARGETS).forEach((type) => {
        const source = ENGAGEMENT_TARGETS[type];
        total += db
          .prepare(
            `SELECT COUNT(*) AS n FROM ${tableName}
             WHERE target_type = ? AND target_id IN (SELECT id FROM ${source} WHERE ${scope.sql})`
          )
          .get(type, ...scope.params).n;
      });
      return total;
    };

    const sections = req.admin.role === 'super' ? VIEW_SECTIONS : ministriesForRole(req.admin.role);
    const marks = sections.map(() => '?').join(', ');
    const today = todayString();
    const rows = db
      .prepare(
        `SELECT section, SUM(views) AS total, SUM(CASE WHEN day = ? THEN views ELSE 0 END) AS today
         FROM view_stats WHERE section IN (${marks})
         GROUP BY section ORDER BY total DESC`
      )
      .all(today, ...sections);

    const response = {
      announcements: { total: count('announcements'), published: count('announcements', ' AND published = 1') },
      notices: { total: count('notices'), published: count('notices', ' AND published = 1') },
      photos: { total: count('photos') },
      verses: { total: count('verses'), published: count('verses', ' AND published = 1') },
      events: {
        total: count('events'),
        published: count('events', ' AND published = 1'),
                upcoming: count('events', " AND published = 1 AND status = 'scheduled' AND event_date >= '" + today + "'")
      },
      sermons: { total: count('sermons'), published: count('sermons', ' AND published = 1') },
      comments: engagementTotal('comments'),
      likes: engagementTotal('likes'),
      prayer: null,
            ministryCount: MAIN_MINISTRIES.filter((key) => canManage(req.admin, key)).length,
      visitors: analytics.getStats(),
      views: {
        total: rows.reduce((sum, row) => sum + row.total, 0),
        today: rows.reduce((sum, row) => sum + row.today, 0),
        sections: rows
      },
      recent: []
    };
    if (security.canReadPrayer(req.admin)) {
      response.prayer = {
        unread: db.prepare("SELECT COUNT(*) AS n FROM prayer_requests WHERE status = 'new'").get().n
      };
    }
       response.recent = security.canViewActivity(req.admin)
      ? db
          .prepare('SELECT admin_name, action, summary, created_at FROM activity_log ORDER BY id DESC LIMIT 8')
          .all()
      : db
          .prepare(
            'SELECT admin_name, action, summary, created_at FROM activity_log WHERE admin_id = ? ORDER BY id DESC LIMIT 8'
          )
          .all(req.admin.id);
    res.json(response);
  })
);
// ---------- Main Bible verse (Super Admin and Evangelist Admin) ----------
router.get(
  '/admin/main-verse',
  wrap((req, res) => {
    const setting = readMainVerse();
    res.json({ mode: setting.mode, reference: setting.reference, text: setting.text, canEdit: canManageMainVerse(req.admin) });
  })
);

router.put(
  '/admin/main-verse',
  wrap((req, res) => {
    if (!canManageMainVerse(req.admin)) {
      throw new ApiError(403, 'Only the Super Admin and the Evangelist Admin can change the main Bible verse.');
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.mode !== 'manual' && body.mode !== 'auto') {
      throw new ApiError(400, 'Please choose Manual or Auto.');
    }
    const reference = text(body.reference, 'Reference', { max: 100, required: body.mode === 'manual' });
    const verseText = text(body.text, 'Verse text', { max: 600, required: body.mode === 'manual' });

    setSetting('verse_mode', body.mode);
    if (reference) setSetting('verse_reference', reference);
    if (verseText) setSetting('verse_text', verseText);

    const current = readMainVerse();
    logActivity(
      req.admin,
      'updated',
      'main verse',
      null,
      body.mode === 'auto' ? 'Set the main verse to Auto (changes every day)' : `Set the main verse to ${current.reference}`
    );
    res.json({ mode: current.mode, reference: current.reference, text: current.text, canEdit: true });
  })
);

// ---------- Notifications (on the website and on phones) ----------
function unreadCount(adminId) {
  return db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE admin_id = ? AND is_read = 0').get(adminId).n;
}

router.get(
  '/admin/counts',
  wrap((req, res) => {
    const scope = scopeClause(req.admin);
    const requests = db
      .prepare(`SELECT COUNT(*) AS n FROM member_requests WHERE status = 'new' AND ${scope.sql}`)
      .get(...scope.params).n;
    res.json({ notifications: unreadCount(req.admin.id), requests });
  })
);

router.get(
  '/admin/notifications',
  wrap((req, res) => {
    const items = db
      .prepare(
        `SELECT id, kind, title, body, tab, is_read, created_at FROM notifications
         WHERE admin_id = ? ORDER BY id DESC LIMIT 100`
      )
      .all(req.admin.id);
    res.json({ items, unread: unreadCount(req.admin.id) });
  })
);

router.post(
  '/admin/notifications/read-all',
  wrap((req, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE admin_id = ?').run(req.admin.id);
    res.json({ ok: true });
  })
);

router.post(
  '/admin/notifications/clear-read',
  wrap((req, res) => {
    db.prepare('DELETE FROM notifications WHERE admin_id = ? AND is_read = 1').run(req.admin.id);
    res.json({ ok: true });
  })
);

router.post(
  '/admin/notifications/:id/read',
  wrap((req, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND admin_id = ?').run(idParam(req), req.admin.id);
    res.json({ ok: true });
  })
);

router.get(
  '/admin/push/public-key',
  wrap((req, res) => {
    res.json({
      enabled: notify.isPushReady(),
      publicKey: notify.getPublicKey(),
      subscribed: notify.subscriptionCount(req.admin.id) > 0
    });
  })
);

router.post(
  '/admin/push/subscribe',
  wrap((req, res) => {
    if (!notify.isPushReady()) throw new ApiError(400, 'Phone notifications are not available on this server.');
    const result = notify.saveSubscription(req.admin.id, req.body);
    if (!result.ok) throw new ApiError(400, result.error);
    res.json({ ok: true });
  })
);

router.post(
  '/admin/push/unsubscribe',
  wrap((req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    notify.removeSubscription(req.admin.id, body.endpoint);
    res.json({ ok: true });
  })
);

// ---------- Announcements, notices, verses and events share the same pattern ----------
function readFields(body, admin, fields) {
  const source = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const cols = [];
  const values = [];
  fields.forEach((field) => {
    const raw = source[field.col];
    let value;
    if (field.type === 'ministry') value = ministryFor(admin, raw);
    else if (field.type === 'date') value = dateText(raw, field.label);
    else if (field.type === 'date_optional') value = optionalDate(raw, field.label);
    else if (field.type === 'flag') value = flag(raw);
    else value = text(raw, field.label, { max: field.max, required: field.required });
    cols.push(field.col);
    values.push(value);
  });
  return { cols, values };
}

function addCrud(opts) {
  const base = '/admin/' + opts.route;
  const table = opts.table;

  router.get(
    base,
    wrap((req, res) => {
      const scope = scopeClause(req.admin, 't');
      const extra = opts.engagement ? ', ' + countsSql(opts.engagement, 't') : '';
      const items = db
        .prepare(`SELECT t.*${extra} FROM ${table} t WHERE ${scope.sql} ORDER BY ${opts.orderBy}`)
        .all(...scope.params);
      res.json({ items });
    })
  );

  router.post(
    base,
    wrap((req, res) => {
      const { cols, values } = readFields(req.body, req.admin, opts.fields);
      const info = db
        .prepare(
          `INSERT INTO ${table} (${cols.join(', ')}, created_by)
           VALUES (${cols.map(() => '?').join(', ')}, ?)`
        )
        .run(...values, req.admin.id);
      const item = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(info.lastInsertRowid);
      logActivity(req.admin, 'created', opts.noun, item.id, `Added ${opts.noun} "${shorten(item[opts.labelCol], 80)}"`);
      res.status(201).json({ item });
    })
  );

  router.put(
    base + '/:id',
    wrap((req, res) => {
      const row = loadOwnedRow(table, req);
      const { cols, values } = readFields(req.body, req.admin, opts.fields);
      db.prepare(
        `UPDATE ${table} SET ${cols.map((c) => c + ' = ?').join(', ')}, updated_at = datetime('now') WHERE id = ?`
      ).run(...values, row.id);
      const item = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(row.id);
      logActivity(req.admin, 'updated', opts.noun, item.id, `Edited ${opts.noun} "${shorten(item[opts.labelCol], 80)}"`);
      res.json({ item });
    })
  );

  router.delete(
    base + '/:id',
    wrap((req, res) => {
      const row = loadOwnedRow(table, req);
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(row.id);
      logActivity(req.admin, 'deleted', opts.noun, row.id, `Deleted ${opts.noun} "${shorten(row[opts.labelCol], 80)}"`);
      res.json({ ok: true });
    })
  );
}

addCrud({
  route: 'announcements',
  table: 'announcements',
  noun: 'announcement',
  labelCol: 'title',
  engagement: 'announcement',
  orderBy: 't.created_at DESC, t.id DESC',
  fields: [
    { col: 'ministry', type: 'ministry' },
    { col: 'title', type: 'text', label: 'Title', max: 150, required: true },
    { col: 'description', type: 'text', label: 'Description', max: 5000, required: true },
    { col: 'bible_reference', type: 'text', label: 'Bible reference', max: 100, required: false },
    { col: 'published', type: 'flag' }
  ]
});

addCrud({
  route: 'notices',
  table: 'notices',
  noun: 'notice',
  labelCol: 'title',
  engagement: 'notice',
  orderBy: 't.pinned DESC, t.created_at DESC, t.id DESC',
  fields: [
    { col: 'ministry', type: 'ministry' },
    { col: 'title', type: 'text', label: 'Title', max: 150, required: true },
    { col: 'body', type: 'text', label: 'Notice text', max: 3000, required: true },
    { col: 'pinned', type: 'flag' },
    { col: 'urgent', type: 'flag' },
    { col: 'expires_at', type: 'date_optional', label: 'Expiry date' },
    { col: 'published', type: 'flag' }
  ]
});

addCrud({
  route: 'verses',
  table: 'verses',
  noun: 'verse',
  labelCol: 'reference',
  orderBy: 't.id DESC',
  fields: [
    { col: 'ministry', type: 'ministry' },
    { col: 'reference', type: 'text', label: 'Reference', max: 100, required: true },
    { col: 'text', type: 'text', label: 'Verse text', max: 1000, required: true },
    { col: 'published', type: 'flag' }
  ]
});

addCrud({
  route: 'events',
  table: 'events',
  noun: 'event',
  labelCol: 'title',
  orderBy: 't.event_date DESC, t.id DESC',
  fields: [
    { col: 'ministry', type: 'ministry' },
    { col: 'title', type: 'text', label: 'Title', max: 150, required: true },
    { col: 'description', type: 'text', label: 'Description', max: 2000, required: false },
    { col: 'event_date', type: 'date', label: 'Event date' },
    { col: 'location', type: 'text', label: 'Location', max: 150, required: false },
    { col: 'published', type: 'flag' }
  ]
});

// ---------- Upload helpers ----------
function uploadError(err, sizeMessage, countMessage) {
  if (err instanceof ApiError) return err;
  if (err instanceof multer.MulterError) {
    const messages = {
      LIMIT_FILE_SIZE: sizeMessage,
      LIMIT_FILE_COUNT: countMessage,
      LIMIT_UNEXPECTED_FILE: countMessage
    };
    return new ApiError(400, messages[err.code] || 'The upload could not be read: ' + err.message);
  }
  return err;
}

// ---------- Photos ----------
const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

const photoStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    cb(null, crypto.randomBytes(16).toString('hex') + EXT_BY_MIME[file.mimetype]);
  }
});

const uploadPhotos = multer({
  storage: photoStorage,
  limits: { fileSize: 5 * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) => {
    if (EXT_BY_MIME[file.mimetype]) return cb(null, true);
    cb(new ApiError(400, `"${file.originalname}" is not allowed. Only JPG, PNG, WEBP and GIF pictures can be uploaded.`));
  }
});

function receivePhotos(req, res, next) {
  uploadPhotos.array('photos', 10)(req, res, (err) => {
    if (!err) return next();
    next(
      uploadError(
        err,
        'One of the photos is bigger than 5 MB. Please choose smaller photos.',
        'You can upload at most 10 photos at a time.'
      )
    );
  });
}

function detectImageType(filePath) {
  const kind = detectAttachment(filePath, 'photo', '');
  return kind && kind.category === 'image' ? kind.mime : null;
}

function photoToJson(row) {
  return {
    id: row.id,
    ministry: row.ministry,
    caption: row.caption,
    created_at: row.created_at,
    url: '/uploads/' + row.filename,
    like_count: row.like_count,
    comment_count: row.comment_count,
    liked: row.liked ? 1 : 0
  };
}

router.get(
  '/admin/photos',
  wrap((req, res) => {
    const scope = scopeClause(req.admin, 'p');
    const rows = db
      .prepare(`SELECT p.*, ${countsSql('photo', 'p')} FROM photos p WHERE ${scope.sql} ORDER BY p.id DESC`)
      .all(...scope.params);
    res.json({ items: rows.map(photoToJson) });
  })
);

router.post(
  '/admin/photos',
  receivePhotos,
  wrap((req, res) => {
    const files = req.files || [];
    try {
      if (files.length === 0) throw new ApiError(400, 'Please choose at least one photo.');
      const body = req.body || {};
      const ministry = ministryFor(req.admin, body.ministry);
      const caption = text(body.caption, 'Caption', { max: 200, required: false });

      files.forEach((file) => {
        if (detectImageType(file.path) !== file.mimetype) {
          throw new ApiError(400, `"${file.originalname}" is not a real picture file, so nothing was uploaded.`);
        }
      });

      const insert = db.prepare('INSERT INTO photos (ministry, caption, filename, created_by) VALUES (?, ?, ?, ?)');
      const saved = [];
      db.transaction(() => {
        files.forEach((file) => {
          const info = insert.run(ministry, caption, file.filename, req.admin.id);
          saved.push(db.prepare('SELECT * FROM photos WHERE id = ?').get(info.lastInsertRowid));
        });
      })();

      logActivity(req.admin, 'created', 'photo', saved[0].id, `Uploaded ${saved.length} photo${saved.length === 1 ? '' : 's'} to ${MINISTRY_LABELS[ministry]}`);
      res.status(201).json({ items: saved.map(photoToJson) });
    } catch (err) {
      files.forEach((file) => removeFile(file.path));
      throw err;
    }
  })
);

router.put(
  '/admin/photos/:id',
  wrap((req, res) => {
    const row = loadOwnedRow('photos', req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const caption = text(body.caption, 'Caption', { max: 200, required: false });
    const ministry = body.ministry === undefined ? row.ministry : ministryFor(req.admin, body.ministry);
    db.prepare("UPDATE photos SET caption = ?, ministry = ?, updated_at = datetime('now') WHERE id = ?").run(
      caption,
      ministry,
      row.id
    );
    const item = db.prepare('SELECT * FROM photos WHERE id = ?').get(row.id);
    logActivity(req.admin, 'updated', 'photo', row.id, `Edited photo caption "${shorten(caption, 60)}"`);
    res.json({ item: photoToJson(item) });
  })
);

function deletePhotoRows(rows) {
  const remove = db.prepare('DELETE FROM photos WHERE id = ?');
  db.transaction(() => {
    rows.forEach((row) => remove.run(row.id));
  })();
  rows.forEach((row) => removeFile(path.join(UPLOADS_DIR, path.basename(row.filename))));
}

router.post(
  '/admin/photos/delete-many',
  wrap((req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (!Array.isArray(body.ids) || body.ids.length === 0) {
      throw new ApiError(400, 'Please select at least one photo.');
    }
    if (body.ids.length > 100) throw new ApiError(400, 'You can delete at most 100 photos at once.');
    const ids = Array.from(new Set(body.ids.map((value) => idValue(value, 'One of the photo numbers is not valid.'))));
    const rows = ids.map((id) => db.prepare('SELECT * FROM photos WHERE id = ?').get(id));
    if (rows.some((row) => !row)) {
      throw new ApiError(404, 'One of the photos was not found. Please refresh the page.');
    }
    if (rows.some((row) => !canManage(req.admin, row.ministry))) {
      throw new ApiError(403, 'You are not allowed to delete photos that belong to another ministry. Nothing was deleted.');
    }
    deletePhotoRows(rows);
    logActivity(req.admin, 'deleted', 'photo', null, `Deleted ${rows.length} photo${rows.length === 1 ? '' : 's'}`);
    res.json({ ok: true, deleted: rows.length });
  })
);

router.delete(
  '/admin/photos/:id',
  wrap((req, res) => {
    const row = loadOwnedRow('photos', req);
    deletePhotoRows([row]);
    logActivity(req.admin, 'deleted', 'photo', row.id, `Deleted photo "${shorten(row.caption || row.filename, 60)}"`);
    res.json({ ok: true });
  })
);
// =====================================================================
// NOTICES (draft / published / archived, category, attachments)
// =====================================================================
function choice(value, list, message) {
  if (typeof value !== 'string' || !list.includes(value)) throw new ApiError(400, message);
  return value;
}

function timeText(value, label) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new ApiError(400, `${label} must be a time written as HH:MM.`);
  }
  return value;
}

function readNotice(req) {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const rawStatus = body.status === undefined ? (flag(body.published) ? 'published' : 'draft') : body.status;
  const status = choice(rawStatus, NOTICE_STATUSES, 'Please choose Draft, Published or Archived.');
  return {
    ministry: ministryFor(req.admin, body.ministry),
    title: text(body.title, 'Title', { max: 150, required: true }),
    body: text(body.body, 'Notice text', { max: 3000, required: true }),
    category: choice(body.category === undefined || body.category === '' ? 'general' : body.category, NOTICE_CATEGORIES, 'Please choose a valid category.'),
    pinned: flag(body.pinned),
    urgent: flag(body.urgent),
    expires_at: optionalDate(body.expires_at, 'Expiry date'),
    status,
    published: status === 'published' ? 1 : 0
  };
}

function noticeWithFiles(row) {
  return Object.assign({}, row, { attachments: noticeAttachments(row.id) });
}

router.get(
  '/admin/notices',
  wrap((req, res) => {
    const scope = scopeClause(req.admin, 't');
    const rows = db
      .prepare(
        `SELECT t.*, ${countsSql('notice', 't')} FROM notices t
         WHERE ${scope.sql} ORDER BY t.pinned DESC, t.created_at DESC, t.id DESC`
      )
      .all(...scope.params);
    res.json({ items: rows.map(noticeWithFiles) });
  })
);

router.post(
  '/admin/notices',
  wrap((req, res) => {
    const n = readNotice(req);
    const info = db
      .prepare(
        `INSERT INTO notices (ministry, title, body, category, pinned, urgent, expires_at, status, published, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(n.ministry, n.title, n.body, n.category, n.pinned, n.urgent, n.expires_at, n.status, n.published, req.admin.id);
    const item = db.prepare('SELECT * FROM notices WHERE id = ?').get(info.lastInsertRowid);
    logActivity(req.admin, 'created', 'notice', item.id, `Added notice "${shorten(item.title, 80)}" (${item.status})`);
    res.status(201).json({ item: noticeWithFiles(item) });
  })
);

router.put(
  '/admin/notices/:id',
  wrap((req, res) => {
    const row = loadOwnedRow('notices', req);
    const n = readNotice(req);
    db.prepare(
      `UPDATE notices SET ministry = ?, title = ?, body = ?, category = ?, pinned = ?, urgent = ?,
              expires_at = ?, status = ?, published = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(n.ministry, n.title, n.body, n.category, n.pinned, n.urgent, n.expires_at, n.status, n.published, row.id);
    const item = db.prepare('SELECT * FROM notices WHERE id = ?').get(row.id);
    logActivity(req.admin, 'updated', 'notice', row.id, `Edited notice "${shorten(item.title, 80)}" (${item.status})`);
    res.json({ item: noticeWithFiles(item) });
  })
);

router.delete(
  '/admin/notices/:id',
  wrap((req, res) => {
    const row = loadOwnedRow('notices', req);
    const files = db.prepare('SELECT filename FROM notice_attachments WHERE notice_id = ?').all(row.id);
    db.prepare('DELETE FROM notices WHERE id = ?').run(row.id); // attachment rows go with it (ON DELETE CASCADE)
    files.forEach((f) => removeFile(path.join(UPLOADS_DIR, path.basename(f.filename))));
    logActivity(req.admin, 'deleted', 'notice', row.id, `Deleted notice "${shorten(row.title, 80)}"`);
    res.json({ ok: true });
  })
);

const noticeUpload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOADS_DIR),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + '.upload')
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 }
});

function receiveNoticeFiles(req, res, next) {
  noticeUpload.array('attachments', 5)(req, res, (err) => {
    if (!err) return next();
    next(uploadError(err, 'One of the files is bigger than 10 MB.', 'You can attach at most 5 files at a time.'));
  });
}

router.post(
  '/admin/notices/:id/attachments',
  receiveNoticeFiles,
  wrap((req, res) => {
    const files = req.files || [];
    const moved = [];
    try {
      if (files.length === 0) throw new ApiError(400, 'Please choose at least one file.');
      const row = loadOwnedRow('notices', req);
      const existing = db.prepare('SELECT COUNT(*) AS n FROM notice_attachments WHERE notice_id = ?').get(row.id).n;
      if (existing + files.length > 10) throw new ApiError(400, 'A notice can have at most 10 attachments.');

      const kinds = files.map((file) => {
        const kind = detectAttachment(file.path, 'file', file.originalname);
        if (!kind || (kind.category !== 'image' && kind.category !== 'doc')) {
          throw new ApiError(400, `"${file.originalname}" is not allowed. Attach pictures, PDF, Word, Excel or PowerPoint files.`);
        }
        return kind;
      });

      const insert = db.prepare(
        'INSERT INTO notice_attachments (notice_id, filename, original_name, mime) VALUES (?, ?, ?, ?)'
      );
      files.forEach((file, i) => {
        const finalPath = file.path.replace(/\.upload$/, '') + kinds[i].ext;
        fs.renameSync(file.path, finalPath);
        moved.push(finalPath);
      });
      db.transaction(() => {
        files.forEach((file, i) => {
          insert.run(row.id, path.basename(moved[i]), safeFileName(file.originalname, kinds[i].ext), kinds[i].mime);
        });
      })();
      logActivity(req.admin, 'updated', 'notice', row.id, `Attached ${files.length} file${files.length === 1 ? '' : 's'} to "${shorten(row.title, 60)}"`);
      res.status(201).json({ attachments: noticeAttachments(row.id) });
    } catch (err) {
      files.forEach((file) => removeFile(file.path));
      moved.forEach((p) => removeFile(p));
      throw err;
    }
  })
);

router.delete(
  '/admin/notices/:id/attachments/:attId',
  wrap((req, res) => {
    const row = loadOwnedRow('notices', req);
    const att = db
      .prepare('SELECT * FROM notice_attachments WHERE id = ? AND notice_id = ?')
      .get(idValue(req.params.attId), row.id);
    if (!att) throw new ApiError(404, 'That attachment was not found.');
    db.prepare('DELETE FROM notice_attachments WHERE id = ?').run(att.id);
    removeFile(path.join(UPLOADS_DIR, path.basename(att.filename)));
    logActivity(req.admin, 'updated', 'notice', row.id, `Removed an attachment from "${shorten(row.title, 60)}"`);
    res.json({ ok: true });
  })
);

// =====================================================================
// EVENTS (time, poster, scheduled / completed / cancelled)
// =====================================================================
function readEvent(req) {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? body_(req) : {};
  return {
    ministry: ministryFor(req.admin, body.ministry),
    title: text(body.title, 'Title', { max: 150, required: true }),
    description: text(body.description, 'Description', { max: 2000, required: false }),
    event_date: dateText(body.event_date, 'Event date'),
    event_time: timeText(body.event_time, 'Event time'),
    location: text(body.location, 'Venue', { max: 150, required: false }),
    status: choice(body.status === undefined || body.status === '' ? 'scheduled' : body.status, EVENT_STATUSES, 'Please choose Scheduled, Completed or Cancelled.'),
    published: flag(body.published)
  };
}
function body_(req) {
  return req.body;
}

router.get(
  '/admin/events',
  wrap((req, res) => {
    const scope = scopeClause(req.admin, 't');
    const rows = db
      .prepare(`SELECT t.* FROM events t WHERE ${scope.sql} ORDER BY t.event_date DESC, t.event_time DESC, t.id DESC`)
      .all(...scope.params);
    res.json({ items: rows.map(eventToJson) });
  })
);

router.post(
  '/admin/events',
  wrap((req, res) => {
    const e = readEvent(req);
    const info = db
      .prepare(
        `INSERT INTO events (ministry, title, description, event_date, event_time, location, status, published, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(e.ministry, e.title, e.description, e.event_date, e.event_time, e.location, e.status, e.published, req.admin.id);
    const item = db.prepare('SELECT * FROM events WHERE id = ?').get(info.lastInsertRowid);
    logActivity(req.admin, 'created', 'event', item.id, `Added event "${shorten(item.title, 80)}"`);
    res.status(201).json({ item: eventToJson(item) });
  })
);

router.put(
  '/admin/events/:id',
  wrap((req, res) => {
    const row = loadOwnedRow('events', req);
    const e = readEvent(req);
    db.prepare(
      `UPDATE events SET ministry = ?, title = ?, description = ?, event_date = ?, event_time = ?,
              location = ?, status = ?, published = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(e.ministry, e.title, e.description, e.event_date, e.event_time, e.location, e.status, e.published, row.id);
    const item = db.prepare('SELECT * FROM events WHERE id = ?').get(row.id);
    logActivity(req.admin, 'updated', 'event', row.id, `Edited event "${shorten(item.title, 80)}" (${item.status})`);
    res.json({ item: eventToJson(item) });
  })
);

router.delete(
  '/admin/events/:id',
  wrap((req, res) => {
    const row = loadOwnedRow('events', req);
    db.prepare('DELETE FROM events WHERE id = ?').run(row.id);
    if (row.poster_file) removeFile(path.join(UPLOADS_DIR, path.basename(row.poster_file)));
    logActivity(req.admin, 'deleted', 'event', row.id, `Deleted event "${shorten(row.title, 80)}"`);
    res.json({ ok: true });
  })
);

// One picture upload (used for event posters and the evangelist photo).
function receiveImage(field) {
  const upload = multer({
    storage: photoStorage,
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
      if (EXT_BY_MIME[file.mimetype]) return cb(null, true);
      cb(new ApiError(400, 'Only JPG, PNG, WEBP and GIF pictures can be uploaded.'));
    }
  });
  return (req, res, next) => {
    upload.single(field)(req, res, (err) => {
      if (!err) return next();
      next(uploadError(err, 'The picture is bigger than 5 MB. Please choose a smaller one.', 'Please upload one picture at a time.'));
    });
  };
}

router.post(
  '/admin/events/:id/poster',
  receiveImage('poster'),
  wrap((req, res) => {
    const file = req.file;
    try {
      if (!file) throw new ApiError(400, 'Please choose a poster picture.');
      const row = loadOwnedRow('events', req);
      if (detectImageType(file.path) !== file.mimetype) {
        throw new ApiError(400, 'That is not a real picture file.');
      }
      db.prepare("UPDATE events SET poster_file = ?, updated_at = datetime('now') WHERE id = ?").run(file.filename, row.id);
      if (row.poster_file) removeFile(path.join(UPLOADS_DIR, path.basename(row.poster_file)));
      logActivity(req.admin, 'updated', 'event', row.id, `Uploaded a poster for "${shorten(row.title, 60)}"`);
      res.json({ item: eventToJson(db.prepare('SELECT * FROM events WHERE id = ?').get(row.id)) });
    } catch (err) {
      if (file) removeFile(file.path);
      throw err;
    }
  })
);

router.delete(
  '/admin/events/:id/poster',
  wrap((req, res) => {
    const row = loadOwnedRow('events', req);
    db.prepare("UPDATE events SET poster_file = '', updated_at = datetime('now') WHERE id = ?").run(row.id);
    if (row.poster_file) removeFile(path.join(UPLOADS_DIR, path.basename(row.poster_file)));
    logActivity(req.admin, 'updated', 'event', row.id, `Removed the poster of "${shorten(row.title, 60)}"`);
    res.json({ ok: true });
  })
);

// =====================================================================
// MINISTRY PROFILES, EVANGELIST PROFILE, CHURCH INFO
// =====================================================================
router.get(
  '/admin/ministry-profiles',
  wrap((req, res) => {
    const rows = db.prepare('SELECT * FROM ministry_profiles').all();
    res.json({ items: profileOrder(rows).filter((r) => canManage(req.admin, r.ministry)) });
  })
);

router.put(
  '/admin/ministry-profiles/:ministry',
  wrap((req, res) => {
    const key = req.params.ministry;
    if (!MAIN_MINISTRIES.includes(key)) throw new ApiError(404, 'That ministry was not found.');
    if (!canManage(req.admin, key)) throw new ApiError(403, 'You are not allowed to manage that ministry.');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const name = text(body.name, 'Ministry name', { max: 80, required: true });
    const summary = text(body.summary, 'Information', { max: 3000, required: false });
    const leadership = text(body.leadership, 'Leadership', { max: 3000, required: false });
    const activities = text(body.activities, 'Activities', { max: 3000, required: false });
    const meetingInfo = text(body.meeting_info, 'Meeting information', { max: 500, required: false });
    db.prepare(
      `INSERT INTO ministry_profiles (ministry, name, summary, leadership, activities, meeting_info, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT (ministry) DO UPDATE SET name = excluded.name, summary = excluded.summary,
         leadership = excluded.leadership, activities = excluded.activities,
         meeting_info = excluded.meeting_info, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
    ).run(key, name, summary, leadership, activities, meetingInfo, req.admin.id);
    logActivity(req.admin, 'updated', 'ministry', null, `Updated the ${MINISTRY_LABELS[key]} page`);
    res.json({ item: db.prepare('SELECT * FROM ministry_profiles WHERE ministry = ?').get(key) });
  })
);

function requireEvangelistAccess(req, res, next) {
  if (!canManage(req.admin, 'evangelist')) {
    return next(new ApiError(403, 'Only the Super Admin and the Evangelist Admin can manage the evangelist profile.'));
  }
  next();
}

router.get(
  '/admin/evangelist-profile',
  requireEvangelistAccess,
  wrap((req, res) => {
    res.json({ item: evangelistToJson(db.prepare('SELECT * FROM evangelist_profile WHERE id = 1').get()) });
  })
);

router.put(
  '/admin/evangelist-profile',
  requireEvangelistAccess,
  wrap((req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const name = text(body.name, 'Name', { max: 100, required: true });
    const title = text(body.title, 'Title', { max: 100, required: false });
    const biography = text(body.biography, 'Biography', { max: 6000, required: false });
    db.prepare(
      "UPDATE evangelist_profile SET name = ?, title = ?, biography = ?, updated_by = ?, updated_at = datetime('now') WHERE id = 1"
    ).run(name, title, biography, req.admin.id);
    logActivity(req.admin, 'updated', 'evangelist', 1, 'Updated the evangelist profile');
    res.json({ item: evangelistToJson(db.prepare('SELECT * FROM evangelist_profile WHERE id = 1').get()) });
  })
);

router.post(
  '/admin/evangelist-profile/photo',
  requireEvangelistAccess,
  receiveImage('photo'),
  wrap((req, res) => {
    const file = req.file;
    try {
      if (!file) throw new ApiError(400, 'Please choose a photograph.');
      if (detectImageType(file.path) !== file.mimetype) throw new ApiError(400, 'That is not a real picture file.');
      const old = db.prepare('SELECT photo_file FROM evangelist_profile WHERE id = 1').get();
      db.prepare(
        "UPDATE evangelist_profile SET photo_file = ?, updated_by = ?, updated_at = datetime('now') WHERE id = 1"
      ).run(file.filename, req.admin.id);
      if (old && old.photo_file) removeFile(path.join(UPLOADS_DIR, path.basename(old.photo_file)));
      logActivity(req.admin, 'updated', 'evangelist', 1, 'Changed the evangelist photograph');
      res.json({ item: evangelistToJson(db.prepare('SELECT * FROM evangelist_profile WHERE id = 1').get()) });
    } catch (err) {
      if (file) removeFile(file.path);
      throw err;
    }
  })
);

function requireChurchInfoAccess(req, res, next) {
  if (!canManageMainVerse(req.admin)) {
    return next(new ApiError(403, 'Only the Super Admin and the Evangelist Admin can edit the church information.'));
  }
  next();
}

router.get(
  '/admin/church-info',
  requireChurchInfoAccess,
  wrap((req, res) => {
    res.json(readChurchInfo());
  })
);

router.put(
  '/admin/church-info',
  requireChurchInfoAccess,
  wrap((req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    setSetting('church_intro', text(body.intro, 'Introduction', { max: 3000, required: false }));
    setSetting('church_history', text(body.history, 'Church history', { max: 10000, required: false }));
    setSetting('church_mission', text(body.mission, 'Mission', { max: 2000, required: false }));
    setSetting('church_vision', text(body.vision, 'Vision', { max: 2000, required: false }));
    logActivity(req.admin, 'updated', 'church info', null, 'Updated the church introduction, history, mission and vision');
    res.json(readChurchInfo());
  })
);

// ---------- Sermons (MP3 upload or YouTube / Facebook link) ----------
const audioStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + '.mp3')
});

const uploadAudio = multer({
  storage: audioStorage,
  limits: { fileSize: 30 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'audio/mpeg' || file.mimetype === 'audio/mp3') return cb(null, true);
    cb(new ApiError(400, `"${file.originalname}" is not allowed. Only MP3 audio files can be uploaded.`));
  }
});

function receiveAudio(req, res, next) {
  uploadAudio.single('audio')(req, res, (err) => {
    if (!err) return next();
    next(uploadError(err, 'The MP3 file is bigger than 30 MB. Please choose a smaller file.', 'Please upload one MP3 file at a time.'));
  });
}

function looksLikeMp3(filePath) {
  const bytes = readFirstBytes(filePath, 3);
  if (!bytes) return false;
  if (bytes.toString('latin1', 0, 3) === 'ID3') return true;
  return bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
}

function sermonToJson(row) {
  const parsed = row.kind === 'video' ? parseVideoUrl(row.video_url) : null;
  return {
    id: row.id,
    ministry: row.ministry,
    title: row.title,
    speaker: row.speaker,
    sermon_date: row.sermon_date,
    description: row.description,
    kind: row.kind,
    published: row.published,
    created_at: row.created_at,
    audio_url: row.kind === 'audio' && row.filename ? '/uploads/' + row.filename : '',
    video_url: row.kind === 'video' ? row.video_url : '',
    embed_url: parsed ? parsed.embed : ''
  };
}

router.get(
  '/admin/sermons',
  wrap((req, res) => {
    const scope = scopeClause(req.admin);
    const rows = db
      .prepare(`SELECT * FROM sermons WHERE ${scope.sql} ORDER BY sermon_date DESC, id DESC`)
      .all(...scope.params);
    res.json({ items: rows.map(sermonToJson) });
  })
);

router.post(
  '/admin/sermons',
  receiveAudio,
  wrap((req, res) => {
    const file = req.file;
    try {
       const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const ministry = ministryFor(req.admin, body.ministry);
      const title = text(body.title, 'Title', { max: 150, required: true });
      const speaker = text(body.speaker, 'Speaker', { max: 100, required: false });
      const sermonDate = dateText(body.sermon_date, 'Sermon date');
      const description = text(body.description, 'Description', { max: 2000, required: false });
      const published = flag(body.published);
      const kind = body.kind;
      if (kind !== 'audio' && kind !== 'video') {
        throw new ApiError(400, 'Please choose whether this sermon is an audio file or a video link.');
      }

      let filename = null;
      let videoUrl = '';
      if (kind === 'audio') {
        if (!file) throw new ApiError(400, 'Please choose an MP3 file.');
        if (!looksLikeMp3(file.path)) throw new ApiError(400, 'That file is not a real MP3 audio file.');
        filename = file.filename;
      } else {
        if (file) removeFile(file.path);
        const parsed = parseVideoUrl(text(body.video_url, 'Video link', { max: 300, required: true }));
        if (!parsed) {
          throw new ApiError(400, 'The video link must be a full https:// link from YouTube or Facebook.');
        }
        videoUrl = parsed.url;
      }

      const info = db
        .prepare(
          `INSERT INTO sermons (ministry, title, speaker, sermon_date, description, kind, filename, video_url, published, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(ministry, title, speaker, sermonDate, description, kind, filename, videoUrl, published, req.admin.id);
      const item = db.prepare('SELECT * FROM sermons WHERE id = ?').get(info.lastInsertRowid);
      logActivity(req.admin, 'created', 'sermon', item.id, `Added sermon "${shorten(title, 80)}"`);
      res.status(201).json({ item: sermonToJson(item) });
    } catch (err) {
      if (file) removeFile(file.path);
      throw err;
    }
  })
);

router.put(
  '/admin/sermons/:id',
  wrap((req, res) => {
    const row = loadOwnedRow('sermons', req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const ministry = ministryFor(req.admin, body.ministry);
    const title = text(body.title, 'Title', { max: 150, required: true });
    const speaker = text(body.speaker, 'Speaker', { max: 100, required: false });
    const sermonDate = dateText(body.sermon_date, 'Sermon date');
    const description = text(body.description, 'Description', { max: 2000, required: false });
    const published = flag(body.published);
    let videoUrl = row.video_url;
    if (row.kind === 'video') {
      const parsed = parseVideoUrl(text(body.video_url, 'Video link', { max: 300, required: true }));
      if (!parsed) throw new ApiError(400, 'The video link must be a full https:// link from YouTube or Facebook.');
      videoUrl = parsed.url;
    }
    db.prepare(
      `UPDATE sermons SET ministry = ?, title = ?, speaker = ?, sermon_date = ?, description = ?,
              video_url = ?, published = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(ministry, title, speaker, sermonDate, description, videoUrl, published, row.id);
    const item = db.prepare('SELECT * FROM sermons WHERE id = ?').get(row.id);
    logActivity(req.admin, 'updated', 'sermon', row.id, `Edited sermon "${shorten(title, 80)}"`);
    res.json({ item: sermonToJson(item) });
  })
);

router.delete(
  '/admin/sermons/:id',
  wrap((req, res) => {
    const row = loadOwnedRow('sermons', req);
    db.prepare('DELETE FROM sermons WHERE id = ?').run(row.id);
    if (row.filename) removeFile(path.join(UPLOADS_DIR, path.basename(row.filename)));
    logActivity(req.admin, 'deleted', 'sermon', row.id, `Deleted sermon "${shorten(row.title, 80)}"`);
    res.json({ ok: true });
  })
);

// ---------- Visitor comments (admins can delete) ----------
router.get(
  '/admin/comments',
  wrap((req, res) => {
    const scope = scopeClause(req.admin, 't');
    const items = [];
    [
      ['announcement', 'announcements', 'title'],
      ['notice', 'notices', 'title'],
      ['photo', 'photos', 'caption']
    ].forEach(([type, table, labelCol]) => {
      const rows = db
        .prepare(
          `SELECT c.id, c.target_type, c.target_id, c.name, c.body, c.created_at,
                  t.${labelCol} AS target_label, t.ministry
           FROM comments c JOIN ${table} t ON t.id = c.target_id
           WHERE c.target_type = ? AND ${scope.sql}`
        )
        .all(type, ...scope.params);
      rows.forEach((row) => items.push(row));
    });
    items.sort((a, b) => b.id - a.id);
    res.json({ items: items.slice(0, 300) });
  })
);

router.delete(
  '/admin/comments/:id',
  wrap((req, res) => {
    const id = idParam(req);
    const comment = db.prepare('SELECT * FROM comments WHERE id = ?').get(id);
    if (!comment) throw new ApiError(404, 'That comment was not found. It may already have been deleted.');
    const table = ENGAGEMENT_TARGETS[comment.target_type];
    const target = db.prepare(`SELECT ministry FROM ${table} WHERE id = ?`).get(comment.target_id);
    if (!target || !canManage(req.admin, target.ministry)) {
      throw new ApiError(403, 'You are not allowed to delete comments that belong to another ministry.');
    }
    db.prepare('DELETE FROM comments WHERE id = ?').run(id);
    logActivity(req.admin, 'deleted', 'comment', id, `Deleted a comment by "${shorten(comment.name, 40)}"`);
    res.json({ ok: true });
  })
);

// ---------- Member requests (review, approve, reject, delete) ----------
function requestToJson(row) {
  const hasFile = Boolean(row.attachment_file);
  return {
    id: row.id,
    ministry: row.ministry,
    req_type: row.req_type,
    name: row.name,
    contact: row.contact,
    title: row.title,
    message: row.message,
    status: row.status,
    created_at: row.created_at,
    has_file: hasFile,
    file_name: row.attachment_name,
    file_category: hasFile ? categoryOfMime(row.attachment_mime) : '',
    file_url: hasFile ? '/api/admin/member-requests/' + row.id + '/file' : ''
  };
}

router.get(
  '/admin/member-requests',
  wrap((req, res) => {
    const scope = scopeClause(req.admin);
    const rows = db
      .prepare(
        `SELECT * FROM member_requests WHERE ${scope.sql}
         ORDER BY CASE status WHEN 'new' THEN 0 ELSE 1 END, id DESC LIMIT 300`
      )
      .all(...scope.params);
    res.json({ items: rows.map(requestToJson) });
  })
);

// Only a signed-in admin of that ministry can open a member's file.
router.get(
  '/admin/member-requests/:id/file',
  wrap((req, res, next) => {
    const row = loadOwnedRow('member_requests', req);
    if (!row.attachment_file) throw new ApiError(404, 'This request has no file.');
    const filePath = path.join(REQUESTS_DIR, path.basename(row.attachment_file));
    if (!fs.existsSync(filePath)) throw new ApiError(404, 'The file is no longer on the server.');
    const inline = categoryOfMime(row.attachment_mime) !== 'doc';
    res.sendFile(
      filePath,
      {
        headers: {
          'Content-Type': row.attachment_mime,
          'Content-Disposition': (inline ? 'inline' : 'attachment') + '; filename="' + row.attachment_name + '"',
                    'Content-Security-Policy': 'sandbox',
          'Cache-Control': 'private, no-store'
        }
      },
      (err) => {
        if (err && !res.headersSent) next(err);
      }
    );
  })
);

router.post(
  '/admin/member-requests/:id/approve',
  wrap((req, res) => {
    const row = loadOwnedRow('member_requests', req);
    if (row.status === 'approved') throw new ApiError(400, 'This request was already approved.');
    let published = null;

    if (row.req_type === 'post') {
      const title = row.title || shorten(row.message, 80);
      const info = db
        .prepare('INSERT INTO announcements (ministry, title, description, published, created_by) VALUES (?, ?, ?, 1, ?)')
        .run(row.ministry, title, row.message || title, req.admin.id);
      published = 'announcement';
      logActivity(req.admin, 'created', 'announcement', info.lastInsertRowid, `Published a member post "${shorten(title, 60)}"`);
    } else if (row.req_type === 'photo') {
      if (!row.attachment_file || categoryOfMime(row.attachment_mime) !== 'image') {
        throw new ApiError(400, 'This request has no picture to publish.');
      }
      const source = path.join(REQUESTS_DIR, path.basename(row.attachment_file));
      if (!fs.existsSync(source)) throw new ApiError(404, 'The picture is no longer on the server.');
      const filename = crypto.randomBytes(16).toString('hex') + path.extname(row.attachment_file);
      fs.copyFileSync(source, path.join(UPLOADS_DIR, filename));
      const caption = shorten(row.title || row.message, 200);
      const info = db
        .prepare('INSERT INTO photos (ministry, caption, filename, created_by) VALUES (?, ?, ?, ?)')
        .run(row.ministry, caption, filename, req.admin.id);
      published = 'photo';
      logActivity(req.admin, 'created', 'photo', info.lastInsertRowid, 'Published a member photo to the gallery');
    } else {
      logActivity(req.admin, 'updated', 'member request', row.id, `Approved a ${REQUEST_TYPE_LABELS[row.req_type]} from ${shorten(row.name, 40)}`);
    }

    db.prepare("UPDATE member_requests SET status = 'approved', reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?").run(
      req.admin.id,
      row.id
    );
    res.json({ ok: true, published });
  })
);

router.post(
  '/admin/member-requests/:id/reject',
  wrap((req, res) => {
    const row = loadOwnedRow('member_requests', req);
    db.prepare("UPDATE member_requests SET status = 'rejected', reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?").run(
      req.admin.id,
      row.id
    );
    logActivity(req.admin, 'updated', 'member request', row.id, `Rejected a ${REQUEST_TYPE_LABELS[row.req_type]} from ${shorten(row.name, 40)}`);
    res.json({ ok: true });
  })
);

router.delete(
  '/admin/member-requests/:id',
  wrap((req, res) => {
    const row = loadOwnedRow('member_requests', req);
    db.prepare('DELETE FROM member_requests WHERE id = ?').run(row.id);
    if (row.attachment_file) removeFile(path.join(REQUESTS_DIR, path.basename(row.attachment_file)));
    logActivity(req.admin, 'deleted', 'member request', row.id, `Deleted a ${REQUEST_TYPE_LABELS[row.req_type]} request from ${shorten(row.name, 40)}`);
    res.json({ ok: true });
  })
);

// ---------- Prayer requests ----------
function requirePrayerAccess(req, res, next) {
  if (!security.canReadPrayer(req.admin)) {
    return next(new ApiError(403, 'Only the Super Admin and the Evangelist Admin can read prayer requests.'));
  }
  next();
}

router.get(
  '/admin/prayer-requests',
  requirePrayerAccess,
  wrap((req, res) => {
    const items = db
      .prepare(
        `SELECT id, name, contact, message, status, created_at FROM prayer_requests
         ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'read' THEN 1 ELSE 2 END, id DESC LIMIT 300`
      )
      .all();
    res.json({ items });
  })
);

router.put(
  '/admin/prayer-requests/:id',
  requirePrayerAccess,
  wrap((req, res) => {
    const id = idParam(req);
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (!['new', 'read', 'archived'].includes(body.status)) {
      throw new ApiError(400, 'The status must be new, read or archived.');
    }
    const info = db.prepare('UPDATE prayer_requests SET status = ? WHERE id = ?').run(body.status, id);
    if (info.changes === 0) throw new ApiError(404, 'That prayer request was not found.');
    logActivity(req.admin, 'updated', 'prayer request', id, `Marked a prayer request as ${body.status}`);
    res.json({ ok: true });
  })
);

router.delete(
  '/admin/prayer-requests/:id',
  requirePrayerAccess,
  wrap((req, res) => {
    const id = idParam(req);
    const info = db.prepare('DELETE FROM prayer_requests WHERE id = ?').run(id);
    if (info.changes === 0) throw new ApiError(404, 'That prayer request was not found. It may already have been deleted.');
    logActivity(req.admin, 'deleted', 'prayer request', id, 'Deleted a prayer request');
    res.json({ ok: true });
  })
);

// ---------- Activity log (Super Admin only) ----------
router.get(
  '/admin/activity',
  wrap((req, res) => {
    if (!security.canViewActivity(req.admin)) {
      throw new ApiError(403, 'Only the Super Admin can see the activity log.');
    }
    const items = db
      .prepare(
        `SELECT id, admin_name, action, target_type, target_id, summary, created_at
         FROM activity_log ORDER BY id DESC LIMIT 300`
      )
      .all();
    res.json({ items });
  })
);

// ---------- Not found and errors ----------
router.use((req, res) => {
  res.status(404).json({ error: 'That address does not exist.' });
});

router.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server. Please look at the terminal for details.' });
});

module.exports = router;