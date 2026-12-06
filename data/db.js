const fs = require('fs');
const path = require('path');

const FILES = {
  vouchers: path.join(__dirname, 'vouchers.json'),
  users:    path.join(__dirname, 'users.json'),
  plans:    path.join(__dirname, 'plans.json'),
  sessions: path.join(__dirname, 'sessions.json'),
  sales:    path.join(__dirname, 'sales.json'),
};

function read(key) {
  try {
    return JSON.parse(fs.readFileSync(FILES[key], 'utf8'));
  } catch {
    return [];
  }
}

function write(key, data) {
  fs.writeFileSync(FILES[key], JSON.stringify(data, null, 2));
}

function readObj(key) {
  try {
    return JSON.parse(fs.readFileSync(FILES[key], 'utf8'));
  } catch {
    return {};
  }
}

module.exports = { read, write, readObj };
