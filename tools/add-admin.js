'use strict';

const bcrypt = require('bcryptjs');
const { db } = require('../lib/database');
const { ROLES, BCRYPT_COST } = require('../lib/security');

// Reads one line from the keyboard. If "hidden" is true, the typing is not shown.
function readLine(prompt, hidden) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    let value = '';
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    function finish() {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write('\n');
    }

    function onData(chunk) {
      if (chunk.startsWith('\u001b')) return; // arrow keys etc.
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          finish();
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          finish();
          console.log('Cancelled. No administrator was created.');
          process.exit(1);
        }
        if (ch === '\u0008' || ch === '\u007f') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            if (!hidden) process.stdout.write('\b \b');
          }
          continue;
        }
        if (ch < ' ') continue;
        value += ch;
        if (!hidden) process.stdout.write(ch);
      }
    }

    stdin.on('data', onData);
  });
}

async function main() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    console.error('This tool must be run in a real terminal, for example the VS Code terminal.');
    process.exitCode = 1;
    return;
  }

  const adminCount = db.prepare('SELECT COUNT(*) AS n FROM admins').get().n;
  const roleKeys = Object.keys(ROLES);
  let role;

  console.log('');
  console.log('=== Create a church administrator ===');
  console.log('');

  if (adminCount === 0) {
    role = 'super';
    console.log('This is the first administrator, so it will be a Super Admin (all ministries).');
  } else {
    console.log('Choose a role:');
    roleKeys.forEach((key, index) => {
      console.log('  ' + (index + 1) + ') ' + ROLES[key].label + '  -  ' + ROLES[key].ministries.join(', '));
    });
    while (!role) {
      const answer = (await readLine('Type a number (1-' + roleKeys.length + '): ', false)).trim();
      const number = Number(answer);
      if (Number.isInteger(number) && number >= 1 && number <= roleKeys.length) {
        role = roleKeys[number - 1];
      } else {
        console.log('Please type one of the numbers shown above.');
      }
    }
  }
  console.log('');

  let username = '';
  while (true) {
    username = (await readLine('Username (3-30 letters, numbers, . _ -): ', false)).trim();
    if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) {
      console.log('That username is not allowed. Use 3 to 30 letters, numbers, dots, underscores or dashes.');
      continue;
    }
    if (db.prepare('SELECT id FROM admins WHERE username = ?').get(username)) {
      console.log('That username is already taken. Please choose another one.');
      continue;
    }
    break;
  }

  let fullName = '';
  while (true) {
    fullName = (await readLine('Full name: ', false)).trim();
    if (fullName.length >= 2 && fullName.length <= 80) break;
    console.log('Please type a name between 2 and 80 characters.');
  }

  let password = '';
  while (true) {
    password = await readLine('Password (at least 10 characters, typing is hidden): ', true);
    if (password.length < 10) {
      console.log('The password is too short. Use at least 10 characters.');
      continue;
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
      console.log('The password is too long. Use 72 characters or fewer.');
      continue;
    }
    const again = await readLine('Type the password again: ', true);
    if (again !== password) {
      console.log('The two passwords were different. Please try again.');
      continue;
    }
    break;
  }

  console.log('');
  console.log('Creating the account...');
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  db.prepare('INSERT INTO admins (username, full_name, password_hash, role) VALUES (?, ?, ?, ?)').run(
    username,
    fullName,
    hash,
    role
  );

  console.log('Done! Administrator created:');
  console.log('  Username : ' + username);
  console.log('  Name     : ' + fullName);
  console.log('  Role     : ' + ROLES[role].label);
  console.log('');
  console.log('Next step: npm start   then open http://localhost:3000/panel');
}

main()
  .catch((err) => {
    console.error('Could not create the administrator: ' + err.message);
    process.exitCode = 1;
  })
  .finally(() => {
    db.close();
  });