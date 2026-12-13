'use strict';

const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');
const { unauthorized, forbidden } = require('../utils/http');

/** Hợp quyền từ các role, loại trùng, sắp xếp A-Z. */
const computeEffectivePermissions = (roles = []) => {
  const set = new Set();
  for (const role of roles) {
    if (role && Array.isArray(role.permissions)) {
      for (const code of role.permissions) set.add(code);
    }
  }
  return [...set].sort();
};

/**
 * Kiểm tra Bearer JWT, rồi đọc User + Role từ MongoDB ở MỖI request.
 * Gắn: req.user (Mongoose doc, roles đã populate), req.permissions (string[] A-Z).
 */
const authenticate = async (req, res, next) => {
  const header = req.get('Authorization') || '';
  const [scheme, token, ...rest] = header.trim().split(/\s+/);
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token || rest.length) {
    throw unauthorized('UNAUTHENTICATED', 'Thiếu hoặc sai định dạng access token.');
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw unauthorized('TOKEN_EXPIRED', 'Access token đã hết hạn. Vui lòng đăng nhập lại.');
    }
    throw unauthorized('INVALID_TOKEN', 'Access token không hợp lệ.');
  }

  const userId = payload && payload.sub;
  if (typeof userId !== 'string' || !mongoose.isValidObjectId(userId)) {
    throw unauthorized('INVALID_TOKEN', 'Access token không hợp lệ.');
  }

  const user = await User.findById(userId).populate('roles', 'code name permissions');
  if (!user || user.status === 'deleted') {
    throw unauthorized('INVALID_TOKEN', 'Tài khoản không tồn tại hoặc phiên đăng nhập không hợp lệ.');
  }
  if (user.status === 'locked') {
    throw forbidden('ACCOUNT_LOCKED', 'Tài khoản đã bị khóa.');
  }

  req.user = user;
  req.permissions = computeEffectivePermissions(user.roles);
  return next();
};

/** Yêu cầu có đủ TẤT CẢ permission được liệt kê. Dùng sau `authenticate`. */
const requirePermission = (...codes) => (req, res, next) => {
  if (!req.user) {
    throw unauthorized('UNAUTHORIZED', 'Bạn chưa đăng nhập.');
  }
  const have = new Set(req.permissions || []);
  if (!codes.every((c) => have.has(c))) {
    throw forbidden('FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này.');
  }
  return next();
};

module.exports = { authenticate, requirePermission, computeEffectivePermissions };
