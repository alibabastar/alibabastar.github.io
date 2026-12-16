const Datastore = require('nedb-promises');
const bcrypt = require('bcryptjs');
const path = require('path');

const db = {
  users:    Datastore.create({ filename: path.join(__dirname, 'data/users.db'),    autoload: true }),
  packages: Datastore.create({ filename: path.join(__dirname, 'data/packages.db'), autoload: true }),
  vouchers: Datastore.create({ filename: path.join(__dirname, 'data/vouchers.db'), autoload: true }),
  sales:    Datastore.create({ filename: path.join(__dirname, 'data/sales.db'),    autoload: true }),
};

async function seedAdmin() {
  const existing = await db.users.findOne({ username: 'admin' });
  if (!existing) {
    const hash = await bcrypt.hash('admin123', 10);
    await db.users.insert({ username: 'admin', password: hash, role: 'admin', createdAt: new Date() });
    console.log('Default admin created: admin / admin123');
  }
}

async function seedPackages() {
  const count = await db.packages.count({});
  if (count === 0) {
    await db.packages.insert([
      { name: '1 Hour',  duration: 60,    unit: 'minutes', price: 1.00,  dataLimit: null, description: 'Unlimited data for 1 hour',   active: true, createdAt: new Date() },
      { name: '3 Hours', duration: 180,   unit: 'minutes', price: 2.00,  dataLimit: null, description: 'Unlimited data for 3 hours',  active: true, createdAt: new Date() },
      { name: '1 Day',   duration: 1440,  unit: 'minutes', price: 5.00,  dataLimit: null, description: 'Unlimited data for 24 hours', active: true, createdAt: new Date() },
      { name: '1 Week',  duration: 10080, unit: 'minutes', price: 20.00, dataLimit: null, description: 'Unlimited data for 7 days',   active: true, createdAt: new Date() },
    ]);
    console.log('Default packages seeded.');
  }
}

module.exports = { db, seedAdmin, seedPackages };
