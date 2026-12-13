'use strict';

const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const AuditLog = require('../models/AuditLog');
const { authenticate } = require('../middleware/auth');
const {
  AppError, sendOk, sendNoContent, badRequest, validationError, unauthorized, forbidden,
} = require('../utils/http');
const rbac = require('../utils/rbac');

const router = express.Router();

// Hash giả để thời gian phản hồi không lộ việc email có tồn tại hay không.
const DUMMY_HASH = bcrypt.hashSync('Dummy-Password-1!', 10);

const MAX_LOGIN_ATTEMPTS = Number(process.env.LOGIN_MAX_ATTEMPTS) || 5;
const LOGIN_WINDOW_MS = Number(process.env.LOGIN_LOCK_WINDOW_MS) || 60 * 1000;
const failedLogins = new Map();

const hashToken = (raw) => crypto.createHash('sha256').update(String(raw)).digest('hex');

const getTokenTtlSeconds = () => {
  const ttl = Number(process.env.ACCESS_TOKEN_TTL);
  if (!Number.isInteger(ttl) || ttl <= 0) {
    throw new Error('ACCESS_TOKEN_TTL phải là số nguyên dương (giây).');
  }
  return ttl;
};

const getRefreshTtlSeconds = () => {
  const ttl = Number(process.env.REFRESH_TOKEN_TTL || 7 * 24 * 3600);
  return Number.isInteger(ttl) && ttl > 0 ? ttl : 7 * 24 * 3600;
};

async function issueTokenPair(user) {
  const expiresIn = getTokenTtlSeconds();
  const refreshExpiresIn = getRefreshTtlSeconds();
  const accessToken = jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn,
  });
  const refreshToken = crypto.randomBytes(40).toString('hex');
  await RefreshToken.create({
    tokenHash: hashToken(refreshToken),
    userId: user._id,
    expiresAt: new Date(Date.now() + refreshExpiresIn * 1000),
  });
  return { tokenType: 'Bearer', accessToken, expiresIn, refreshToken, refreshExpiresIn };
}

// POST /api/v1/auth/tokens
router.post('/auth/tokens', async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { grantType, email, password, refreshToken } = body;

  if (typeof grantType !== 'string' || !grantType.trim()) {
    throw validationError([{ field: 'grantType', issue: 'REQUIRED', message: 'grantType là bắt buộc.' }]);
  }

  if (grantType === 'refresh_token') {
    if (typeof refreshToken !== 'string' || !refreshToken.trim()) {
      throw validationError([{ field: 'refreshToken', issue: 'REQUIRED', message: 'refreshToken là bắt buộc.' }]);
    }
    const stored = await RefreshToken.findOne({ tokenHash: hashToken(refreshToken.trim()) });
    if (!stored || stored.revokedAt || stored.expiresAt <= new Date()) {
      throw unauthorized('INVALID_TOKEN', 'Refresh token không hợp lệ hoặc đã hết hạn.');
    }
    const user = await User.findById(stored.userId);
    if (!user || user.status === 'deleted') {
      throw unauthorized('INVALID_TOKEN', 'Tài khoản không tồn tại hoặc phiên đăng nhập không hợp lệ.');
    }
    if (user.status === 'locked') {
      throw forbidden('ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.');
    }
    stored.revokedAt = new Date();
    await stored.save();
    const pair = await issueTokenPair(user);
    return sendOk(res, pair);
  }

  if (grantType !== 'password') {
    throw validationError([{ field: 'grantType', issue: 'INVALID_VALUE', message: "grantType phải là 'password' hoặc 'refresh_token'." }]);
  }

  const details = [];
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

  const normalizedEmail = email.trim().toLowerCase();
  const attempt = failedLogins.get(normalizedEmail);
  if (attempt && attempt.blockedUntil > Date.now()) {
    const retryAfter = Math.ceil((attempt.blockedUntil - Date.now()) / 1000);
    res.set('Retry-After', String(retryAfter));
    throw new AppError(429, 'TOO_MANY_REQUESTS', `Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ${retryAfter} giây.`);
  }

  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  const usable = user && user.status !== 'deleted';

  const passwordOk = await bcrypt.compare(password, usable ? user.passwordHash : DUMMY_HASH);
  if (!usable || !passwordOk) {
    const expiredBlock = attempt && attempt.blockedUntil > 0 && attempt.blockedUntil <= Date.now();
    const nextCount = (expiredBlock ? 0 : attempt?.count || 0) + 1;
    failedLogins.set(normalizedEmail, {
      count: nextCount,
      blockedUntil: nextCount >= MAX_LOGIN_ATTEMPTS ? Date.now() + LOGIN_WINDOW_MS : 0,
    });
    throw unauthorized('INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.');
  }
  if (user.status === 'locked') {
    throw forbidden('ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.');
  }

  failedLogins.delete(normalizedEmail);
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  const pair = await issueTokenPair(user);
  await AuditLog.record({
    actor: user,
    action: 'LOGIN',
    targetType: 'User',
    targetId: user._id,
    summary: `${user.email} đăng nhập hệ thống`,
    ip: req.ip,
  });

  return sendOk(res, pair);
});

// POST /api/v1/auth/logout
router.post('/auth/logout', authenticate, async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const now = new Date();
  if (typeof body.refreshToken === 'string' && body.refreshToken.trim()) {
    await RefreshToken.updateOne(
      { tokenHash: hashToken(body.refreshToken.trim()), userId: req.user._id, revokedAt: null },
      { $set: { revokedAt: now } }
    );
  } else {
    await RefreshToken.updateMany(
      { userId: req.user._id, revokedAt: null },
      { $set: { revokedAt: now } }
    );
  }
  await AuditLog.record({
    actor: req.user,
    action: 'LOGOUT',
    targetType: 'User',
    targetId: req.user._id,
    summary: `${req.user.email} đăng xuất`,
    ip: req.ip,
  });
  return sendNoContent(res);
});

// GET /api/v1/me
router.get('/me', authenticate, async (req, res) => sendOk(res, req.user.toApiJSON(req.permissions)));

// PATCH /api/v1/me
router.patch('/me', authenticate, async (req, res) => {
  const body = rbac.requireBody(req.body);
  const notAllowed = rbac.unknownFieldDetails(body, ['fullName', 'phone']);
  if (notAllowed.length) throw badRequest('FIELD_NOT_ALLOWED', 'Chỉ được sửa fullName và phone.', notAllowed);
  if (!Object.keys(body).length) {
    throw validationError([rbac.detail('body', 'REQUIRED', 'Cần ít nhất một trường để cập nhật.')]);
  }

  const details = [];
  const values = {};
  if ('fullName' in body) {
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    if (!fullName) details.push(rbac.detail('fullName', 'REQUIRED', 'Họ tên là bắt buộc.'));
    else if (fullName.length < 2 || fullName.length > 100) {
      details.push(rbac.detail('fullName', 'INVALID_LENGTH', 'Họ tên phải từ 2 đến 100 ký tự.'));
    } else values.fullName = fullName;
  }
  if ('phone' in body) {
    if (body.phone === null || body.phone === '') values.phone = null;
    else if (typeof body.phone !== 'string' || !User.PHONE_REGEX.test(body.phone)) {
      details.push(rbac.detail('phone', 'INVALID_FORMAT', 'Số điện thoại phải theo định dạng quốc tế, ví dụ +84901234567.'));
    } else values.phone = body.phone;
  }
  if (details.length) throw validationError(details);

  const updated = await User.findOneAndUpdate(
    { _id: req.user._id, status: { $ne: 'deleted' } },
    { $set: values },
    { new: true, runValidators: true }
  ).populate('roles', 'code name');
  await AuditLog.record({
    actor: req.user,
    action: 'PROFILE_UPDATE',
    targetType: 'User',
    targetId: req.user._id,
    summary: `${req.user.email} cập nhật hồ sơ cá nhân`,
    ip: req.ip,
  });
  return sendOk(res, updated.toApiJSON(req.permissions));
});

// PUT /api/v1/me/password
router.put('/me/password', authenticate, async (req, res) => {
  const body = rbac.requireBody(req.body);
  const notAllowed = rbac.unknownFieldDetails(body, ['currentPassword', 'newPassword']);
  if (notAllowed.length) throw badRequest('FIELD_NOT_ALLOWED', 'Có trường không được phép.', notAllowed);

  const { currentPassword, newPassword } = body;
  const details = [];
  if (typeof currentPassword !== 'string' || !currentPassword) {
    details.push(rbac.detail('currentPassword', 'REQUIRED', 'Mật khẩu hiện tại là bắt buộc.'));
  }
  if (typeof newPassword !== 'string' || !newPassword) {
    details.push(rbac.detail('newPassword', 'REQUIRED', 'Mật khẩu mới là bắt buộc.'));
  } else if (newPassword.length > 128) {
    details.push(rbac.detail('newPassword', 'TOO_LONG', 'Mật khẩu tối đa 128 ký tự.'));
  } else if (!User.isStrongPassword(newPassword)) {
    details.push(rbac.detail('newPassword', 'WEAK_PASSWORD', 'Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ số và ký tự đặc biệt.'));
  }
  if (details.length) throw validationError(details);

  const user = await User.findById(req.user._id).select('+passwordHash');
  const ok = user && (await bcrypt.compare(currentPassword, user.passwordHash));
  if (!ok) {
    throw validationError([rbac.detail('currentPassword', 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng.')]);
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  await user.save();
  await RefreshToken.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await AuditLog.record({
    actor: req.user,
    action: 'PASSWORD_CHANGE',
    targetType: 'User',
    targetId: req.user._id,
    summary: `${req.user.email} đổi mật khẩu`,
    ip: req.ip,
  });
  return sendNoContent(res);
});

module.exports = router;
