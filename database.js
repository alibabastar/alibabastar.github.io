const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const path = require('path');
const bcrypt = require('bcryptjs');

const adapter = new FileSync(path.join(__dirname, 'data', 'db.json'));
const db = low(adapter);

function initDb() {
  db.defaults({
    admin: null,
    plans: [],
    vouchers: [],
    sessions: [],
    settings: {
      businessName: 'My HotSpot Business',
      currency: 'USD',
      timezone: 'UTC'
    }
  }).write();

  // Create default admin if none exists
  if (!db.get('admin').value()) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.set('admin', {
      username: 'admin',
      password: hash,
      createdAt: new Date().toISOString()
    }).write();
  }

  // Create default plans if none exist
  if (db.get('plans').value().length === 0) {
    const defaultPlans = [
      { id: '1', name: '1 Hour', duration: 60, durationUnit: 'minutes', price: 1.00, speed: '2 Mbps', createdAt: new Date().toISOString() },
      { id: '2', name: '3 Hours', duration: 180, durationUnit: 'minutes', price: 2.50, speed: '5 Mbps', createdAt: new Date().toISOString() },
      { id: '3', name: '1 Day', duration: 1440, durationUnit: 'minutes', price: 5.00, speed: '10 Mbps', createdAt: new Date().toISOString() },
      { id: '4', name: '1 Week', duration: 10080, durationUnit: 'minutes', price: 20.00, speed: '10 Mbps', createdAt: new Date().toISOString() }
    ];
    db.set('plans', defaultPlans).write();
  }
}

module.exports = { db, initDb };
