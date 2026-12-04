'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const ROOT_DIR = path.join(__dirname, '..');
// DATA_DIR and UPLOADS_DIR can be changed with environment settings (useful on Render later).
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.join(ROOT_DIR, 'uploads');
// Files sent by members are kept here. This folder is PRIVATE: the website never serves it.
const REQUESTS_DIR = path.join(DATA_DIR, 'requests');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(REQUESTS_DIR, { recursive: true });

// Kept unchanged so existing records and CHECK constraints stay valid
// (mothers/fathers are legacy values and are not shown as public ministries).
const MINISTRY_LABELS = {
  general: 'General Announcements',
  evangelist: 'Evangelist and Sermons',
  youth: 'Youth Ministry',
  men: "Men's Ministry",
  women: "Women's Ministry",
  sunday_school: 'Sunday School',
  mothers: "Mothers' Fellowship",
  fathers: "Fathers' Fellowship"
};
const MINISTRIES = Object.keys(MINISTRY_LABELS);
const ROLE_KEYS = ['super', 'evangelist', 'youth', 'men', 'women', 'sunday_school'];

// The four public ministries (each has its own page, profile and gallery).
const MAIN_MINISTRIES = ['youth', 'men', 'women', 'sunday_school'];

// Notice Board and Event workflow values (validated in lib/api.js).
const NOTICE_STATUSES = ['draft', 'published', 'archived'];
const NOTICE_CATEGORIES = ['general', 'service', 'meeting', 'urgent', 'community', 'other'];
const EVENT_STATUSES = ['scheduled', 'completed', 'cancelled'];

// What a member can ask for from their ministry section.
const REQUEST_TYPES = ['post', 'photo', 'voice', 'video', 'file', 'access', 'other'];

// Things visitors can like and comment on  ->  the table that holds them.
const ENGAGEMENT_TARGETS = {
  announcement: 'announcements',
  notice: 'notices',
  photo: 'photos'
};

// Every website section whose visits are counted.
const VIEW_SECTIONS = [
  'home', 'about', 'ministries', 'events', 'notices', 'sermons', 'verses', 'gallery', 'prayer', 'contact'
].concat(MINISTRIES);

const db = new Database(path.join(DATA_DIR, 'church.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Returns true only when the column was actually added (used for one-time backfills).
function addColumnIfMissing(table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (exists) return false;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  return true;
}

function createTables() {
  const ministryList = MINISTRIES.map((m) => `'${m}'`).join(', ');
  const roleList = ROLE_KEYS.map((r) => `'${r}'`).join(', ');
  const targetList = Object.keys(ENGAGEMENT_TARGETS).map((t) => `'${t}'`).join(', ');
  const requestTypeList = REQUEST_TYPES.map((t) => `'${t}'`).join(', ');

  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
      full_name     TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL CHECK (role IN (${roleList})),
      active        INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      admin_id   INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
      csrf       TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      ministry        TEXT NOT NULL CHECK (ministry IN (${ministryList})),
      title           TEXT NOT NULL,
      description     TEXT NOT NULL,
      bible_reference TEXT NOT NULL DEFAULT '',
      published       INTEGER NOT NULL DEFAULT 1,
      created_by      INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notices (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      ministry   TEXT NOT NULL CHECK (ministry IN (${ministryList})),
      title      TEXT NOT NULL,
      body       TEXT NOT NULL,
      pinned     INTEGER NOT NULL DEFAULT 0,
      urgent     INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      published  INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS photos (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      ministry   TEXT NOT NULL CHECK (ministry IN (${ministryList})),
      caption    TEXT NOT NULL DEFAULT '',
      filename   TEXT NOT NULL UNIQUE,
      created_by INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS verses (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      ministry   TEXT NOT NULL CHECK (ministry IN (${ministryList})),
      reference  TEXT NOT NULL,
      text       TEXT NOT NULL,
      published  INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS events (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      ministry    TEXT NOT NULL CHECK (ministry IN (${ministryList})),
      title       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      event_date  TEXT NOT NULL,
      location    TEXT NOT NULL DEFAULT '',
      published   INTEGER NOT NULL DEFAULT 1,
      created_by  INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sermons (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      ministry    TEXT NOT NULL CHECK (ministry IN (${ministryList})),
      title       TEXT NOT NULL,
      speaker     TEXT NOT NULL DEFAULT '',
      sermon_date TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      kind        TEXT NOT NULL CHECK (kind IN ('audio', 'video')),
      filename    TEXT UNIQUE,
      video_url   TEXT NOT NULL DEFAULT '',
      published   INTEGER NOT NULL DEFAULT 1,
      created_by  INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS prayer_requests (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      contact    TEXT NOT NULL DEFAULT '',
      message    TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'archived')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS comments (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      target_type  TEXT NOT NULL CHECK (target_type IN (${targetList})),
      target_id    INTEGER NOT NULL,
      name         TEXT NOT NULL,
      body         TEXT NOT NULL,
      visitor_hash TEXT NOT NULL DEFAULT '',
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS likes (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      target_type  TEXT NOT NULL CHECK (target_type IN (${targetList})),
      target_id    INTEGER NOT NULL,
      visitor_hash TEXT NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (target_type, target_id, visitor_hash)
    );

    -- Historical page-view counts (kept as-is; never deleted by the upgrade).
    CREATE TABLE IF NOT EXISTS view_stats (
      section TEXT NOT NULL,
      day     TEXT NOT NULL,
      views   INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (section, day)
    );


    CREATE TABLE IF NOT EXISTS activity_log (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id    INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      admin_name  TEXT NOT NULL,
      action      TEXT NOT NULL,
      target_type TEXT NOT NULL DEFAULT '',
      target_id   INTEGER,
      summary     TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Small settings: main Bible verse mode and text, phone notification keys,
    -- church history / mission / vision text.
    CREATE TABLE IF NOT EXISTS site_settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- One editable profile per public ministry (information, leadership, activities).
    CREATE TABLE IF NOT EXISTS ministry_profiles (
      ministry    TEXT PRIMARY KEY CHECK (ministry IN (${ministryList})),
      name        TEXT NOT NULL DEFAULT '',
      summary     TEXT NOT NULL DEFAULT '',
      leadership  TEXT NOT NULL DEFAULT '',
      activities  TEXT NOT NULL DEFAULT '',
      meeting_info TEXT NOT NULL DEFAULT '',
      updated_by  INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- The single evangelist profile (row id is always 1).
    CREATE TABLE IF NOT EXISTS evangelist_profile (
      id         INTEGER PRIMARY KEY CHECK (id = 1),
      name       TEXT NOT NULL DEFAULT '',
      title      TEXT NOT NULL DEFAULT '',
      biography  TEXT NOT NULL DEFAULT '',
      photo_file TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Several attachments per notice. Removed automatically when the notice is deleted.
    CREATE TABLE IF NOT EXISTS notice_attachments (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      notice_id     INTEGER NOT NULL REFERENCES notices(id) ON DELETE CASCADE,
      filename      TEXT NOT NULL UNIQUE,
      original_name TEXT NOT NULL DEFAULT '',
      mime          TEXT NOT NULL DEFAULT '',
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Requests from members: a post, photo, voice, video or file for their ministry's admin,
    -- or a request for admin access. Files are kept privately in data/requests.
    CREATE TABLE IF NOT EXISTS member_requests (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      ministry        TEXT NOT NULL CHECK (ministry IN (${ministryList})),
      req_type        TEXT NOT NULL CHECK (req_type IN (${requestTypeList})),
      name            TEXT NOT NULL,
      contact         TEXT NOT NULL DEFAULT '',
      title           TEXT NOT NULL DEFAULT '',
      message         TEXT NOT NULL DEFAULT '',
      attachment_name TEXT NOT NULL DEFAULT '',
      attachment_file TEXT NOT NULL DEFAULT '',
      attachment_mime TEXT NOT NULL DEFAULT '',
      status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'approved', 'rejected')),
      reviewed_by     INTEGER REFERENCES admins(id) ON DELETE SET NULL,
      reviewed_at     TEXT,
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Notifications shown on the website for the admins who should see them.
    CREATE TABLE IF NOT EXISTS notifications (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id   INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL,
      title      TEXT NOT NULL,
      body       TEXT NOT NULL DEFAULT '',
      tab        TEXT NOT NULL DEFAULT '',
      is_read    INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Phones and browsers that allowed push notifications.
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id   INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
      endpoint   TEXT NOT NULL UNIQUE,
      p256dh     TEXT NOT NULL,
      auth       TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_announcements_ministry ON announcements(ministry, published);
    CREATE INDEX IF NOT EXISTS idx_notices_board ON notices(published, pinned, expires_at);
    CREATE INDEX IF NOT EXISTS idx_photos_ministry ON photos(ministry);
    CREATE INDEX IF NOT EXISTS idx_verses_ministry ON verses(ministry, published);
    CREATE INDEX IF NOT EXISTS idx_events_date ON events(event_date, published);
    CREATE INDEX IF NOT EXISTS idx_sermons_date ON sermons(sermon_date, published);
    CREATE INDEX IF NOT EXISTS idx_prayer_status ON prayer_requests(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_comments_target ON comments(target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_likes_target ON likes(target_type, target_id);
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at);
    CREATE INDEX IF NOT EXISTS idx_requests_status ON member_requests(ministry, status, id);
    CREATE INDEX IF NOT EXISTS idx_notifications_admin ON notifications(admin_id, is_read, id);
    CREATE INDEX IF NOT EXISTS idx_notice_attachments_notice ON notice_attachments(notice_id);
  `);

  // When an announcement, notice or photo is deleted, its comments and likes go with it.
  Object.keys(ENGAGEMENT_TARGETS).forEach((type) => {
    const table = ENGAGEMENT_TARGETS[type];
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS trg_${table}_cleanup
      AFTER DELETE ON ${table}
      BEGIN
        DELETE FROM comments WHERE target_type = '${type}' AND target_id = OLD.id;
        DELETE FROM likes    WHERE target_type = '${type}' AND target_id = OLD.id;
      END;
    `);
  });

  // Upgrades for databases made by earlier versions of this project.
  addColumnIfMissing('photos', 'updated_at', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('admins', 'password_changed_at', 'TEXT');
  addColumnIfMissing('admins', 'last_login_at', 'TEXT');

  // Notices: workflow status, category. Existing `published` column is kept and must
  // stay in sync (published = 1 only when status = 'published').
  const addedNoticeStatus = addColumnIfMissing('notices', 'status', "TEXT NOT NULL DEFAULT 'published'");
  addColumnIfMissing('notices', 'category', "TEXT NOT NULL DEFAULT 'general'");
  if (addedNoticeStatus) {
    // One-time backfill: legacy unpublished notices become drafts.
    db.exec("UPDATE notices SET status = 'draft' WHERE published = 0");
  }

  // Events: time, poster image, lifecycle status.
  addColumnIfMissing('events', 'event_time', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('events', 'poster_file', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing('events', 'status', "TEXT NOT NULL DEFAULT 'scheduled'");

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_notices_status ON notices(status, category);
    CREATE INDEX IF NOT EXISTS idx_events_status ON events(status, event_date);
  `);

  // Seed missing profile rows only (INSERT OR IGNORE never overwrites existing data).
  const seedProfile = db.prepare('INSERT OR IGNORE INTO ministry_profiles (ministry, name) VALUES (?, ?)');
  MAIN_MINISTRIES.forEach((m) => seedProfile.run(m, MINISTRY_LABELS[m]));
  db.prepare('INSERT OR IGNORE INTO evangelist_profile (id) VALUES (1)').run();
    // Fold legacy fellowships into the four public ministries so their photos and posts appear on those pages.
  ['photos', 'announcements', 'notices', 'events', 'verses'].forEach((table) => {
    db.prepare(`UPDATE ${table} SET ministry = 'women' WHERE ministry = 'mothers'`).run();
    db.prepare(`UPDATE ${table} SET ministry = 'men' WHERE ministry = 'fathers'`).run();
  });
}

// Safe to run every time: "IF NOT EXISTS" never touches existing data.
createTables();

function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM site_settings WHERE key = ?').get(key);
  return row ? row.value : fallback === undefined ? '' : fallback;
}

function setSetting(key, value) {
  db.prepare(
    'INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}

module.exports = {
  db,
  createTables,
  getSetting,
  setSetting,
  MINISTRIES,
  MINISTRY_LABELS,
  MAIN_MINISTRIES,
  ROLE_KEYS,
  REQUEST_TYPES,
  NOTICE_STATUSES,
  NOTICE_CATEGORIES,
  EVENT_STATUSES,
  ENGAGEMENT_TARGETS,
  VIEW_SECTIONS,
  ROOT_DIR,
  DATA_DIR,
  UPLOADS_DIR,
  REQUESTS_DIR
};