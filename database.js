'use strict';
const Database = require('better-sqlite3');
const bcrypt = require('bcrypt');
const path = require('path');

const db = new Database(path.join(__dirname, 'hotspot.db'));

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    duration_hours INTEGER NOT NULL,
    data_limit_mb INTEGER DEFAULT 0,
    price REAL NOT NULL,
    description TEXT,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS vouchers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    package_id INTEGER NOT NULL,
    status TEXT DEFAULT 'unused',
    sold_at DATETIME,
    used_at DATETIME,
    expires_at DATETIME,
    buyer_name TEXT,
    buyer_note TEXT,
    sale_price REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (package_id) REFERENCES packages(id)
  );

  CREATE TABLE IF NOT EXISTS sessions_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    voucher_id INTEGER NOT NULL,
    mac_address TEXT,
    ip_address TEXT,
    connected_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    disconnected_at DATETIME,
    FOREIGN KEY (voucher_id) REFERENCES vouchers(id)
  );
`);

// Seed default admin if none exists
const adminExists = db.prepare('SELECT id FROM admins LIMIT 1').get();
if (!adminExists) {
  const hash = bcrypt.hashSync('admin123', 10);
  db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run('admin', hash);
  console.log('Default admin created: admin / admin123');
}

// Seed sample packages if none exist
const pkgExists = db.prepare('SELECT id FROM packages LIMIT 1').get();
if (!pkgExists) {
  const insert = db.prepare('INSERT INTO packages (name, duration_hours, data_limit_mb, price, description) VALUES (?, ?, ?, ?, ?)');
  insert.run('1 Hour', 1, 500, 10, 'Browse for 1 hour, 500MB data');
  insert.run('3 Hours', 3, 1500, 25, 'Browse for 3 hours, 1.5GB data');
  insert.run('1 Day', 24, 5120, 50, 'Full day access, 5GB data');
  insert.run('1 Week', 168, 20480, 150, 'Weekly plan, 20GB data');
  insert.run('1 Month Unlimited', 720, 0, 400, 'Monthly unlimited data');
  console.log('Sample packages created');
}

module.exports = db;
