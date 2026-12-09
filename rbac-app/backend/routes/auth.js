'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { authenticate } = require('../middleware/auth');
const { sendOk, validationError, unauthorized, forbidden } = require('../utils/http');

const router = express.Router();

// Hash giả để thời gian phản hồi không lộ việc email có tồn tại hay không.
const DUMMY_HASH = bcrypt.hashSync('Dummy-Password-1!', 10);

const getTokenTtlSeconds = () => {
  const ttl = Number(process.env.ACCESS_TOKEN_TTL);
  if (!Number.isInteger(ttl) || ttl <= 0) {
    throw new Error('ACCESS_TOKEN_TTL phải là số nguyên dương (giây).');
  }
  return ttl;
};

// POST /api/v1/auth/tokens
router.post('/auth/tokens', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { grantType, email, password } = body;

  const details = [];
  // Contract: grantType bắt buộc và phải đúng bằng "password".
  if (grantType === undefined || grantType === null || grantType === '') {
    details.push({ field: 'grantType', issue: 'REQUIRED', message: 'grantType là bắt buộc.' });
  } else if (grantType !== 'password') {
    details.push({ field: 'grantType', issue: 'INVALID_VALUE', message: 'grantType chỉ nhận giá trị "password".' });
  }
  if (typeof email !== 'string' || !email.trim()) {
    details.push({ field: 'email', issue: 'REQUIRED', message: 'Email là bắt buộc.' });
  } else if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
    details.push({ field: 'email', issue: 'INVALID_FORMAT', message: 'Email không hợp lệ.' });
  }
  if (typeof password !== 'string' || !password) {
    details.push({ field: 'password', issue: 'REQUIRED', message: 'Mật khẩu là bắt buộc.' });
  } else if (password.length > 128) {
    details.push({ field: 'password', issue: 'TOO_LONG', message: 'Mật khẩu quá dài.' });
  }
  if (details.length) throw validationError(details);

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
  const usable = user && user.status !== 'deleted';

  const passwordOk = await bcrypt.compare(password, usable ? user.passwordHash : DUMMY_HASH);
  if (!usable || !passwordOk) {
    throw unauthorized('INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
  }
  if (user.status === 'locked') {
    throw forbidden('ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.');
  }

  const expiresIn = getTokenTtlSeconds();
  const accessToken = jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn,
  });

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });

  return sendOk(res, { tokenType: 'Bearer', accessToken, expiresIn });
});

// GET /api/v1/me
router.get('/me', authenticate, async (req, res) => sendOk(res, req.user.toApiJSON(req.permissions)));

module.exports = router;
