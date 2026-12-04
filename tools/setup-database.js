'use strict';

const { db, createTables, DATA_DIR } = require('../lib/database');

try {
  createTables();

  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((row) => row.name);
  const adminCount = db.prepare('SELECT COUNT(*) AS n FROM admins').get().n;

  console.log('Database is ready.');
  console.log('  Folder : ' + DATA_DIR);
  console.log('  Tables : ' + tables.join(', '));
  console.log('  Administrators so far: ' + adminCount);
  console.log('');
  if (adminCount === 0) {
    console.log('Next step: npm run add-admin');
  } else {
    console.log('Next step: npm start');
  }
} catch (err) {
  console.error('Could not set up the database: ' + err.message);
  process.exitCode = 1;
} finally {
  db.close();
}