const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { read } = require('../data/db');
const { SECRET } = require('../middleware/auth');

const router = express.Router();

router.get('/login', (req, res) => {
  res.send(loginPage(''));
});

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  const users = read('users');
  const user = users.find(u => u.username === username);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.send(loginPage('Invalid username or password'));
  }
  const token = jwt.sign({ id: user.id, username: user.username, role: user.role }, SECRET, { expiresIn: '8h' });
  res.cookie('token', token, { httpOnly: true, maxAge: 8 * 3600 * 1000 });
  res.redirect('/dashboard');
});

router.get('/logout', (req, res) => {
  res.clearCookie('token');
  res.redirect('/login');
});

function loginPage(error) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HotspotPro - Login</title>
<link rel="stylesheet" href="/css/main.css">
</head>
<body class="login-body">
<div class="login-card">
  <div class="login-logo">
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/>
      <path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>
    </svg>
    <h1>HotspotPro</h1>
    <p>WiFi Voucher Management</p>
  </div>
  ${error ? `<div class="alert alert-error">${error}</div>` : ''}
  <form method="POST" action="/login">
    <div class="form-group">
      <label>Username</label>
      <input type="text" name="username" placeholder="Enter username" required autofocus>
    </div>
    <div class="form-group">
      <label>Password</label>
      <input type="password" name="password" placeholder="Enter password" required>
    </div>
    <button type="submit" class="btn btn-primary btn-full">Sign In</button>
  </form>
  <p class="login-hint">Default: admin / admin123</p>
</div>
</body></html>`;
}

module.exports = router;
