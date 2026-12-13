'use strict';

/**
 * Logic dùng chung cho users/roles/permissions routes:
 * parse query, validate body, chống leo thang đặc quyền, bảo vệ super-admin cuối cùng.
 */

const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const Role = require('../models/Role');
const { AppError, badRequest, validationError, forbidden, notFound, conflict } = require('./http');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const isObjectId = (v) => typeof v === 'string' && OBJECT_ID_REGEX.test(v);
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const detail = (field, issue, message) => ({ field, issue, message });

const userNotFound = () => notFound('USER_NOT_FOUND', 'Không tìm thấy người dùng.');
const roleNotFound = () => notFound('ROLE_NOT_FOUND', 'Không tìm thấy vai trò.');

// ---------- Query ----------
const invalidQuery = (field, message) =>
  badRequest('INVALID_QUERY_PARAMETER', 'Tham số truy vấn không hợp lệ.', [detail(field, 'INVALID_VALUE', message)]);

/** Trả undefined nếu không có; ném lỗi nếu truyền nhiều lần (mảng/đối tượng). */
function queryString(query, key) {
  const v = query[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') throw invalidQuery(key, 'Giá trị không hợp lệ.');
  return v;
}

function parsePagination(query, { defaultLimit = 20 } = {}) {
  const rawPage = queryString(query, 'page');
  const rawLimit = queryString(query, 'limit');
  let page = 1;
  let limit = defaultLimit;
  if (rawPage !== undefined) {
    if (!/^\d+$/.test(rawPage) || Number(rawPage) < 1 || Number(rawPage) > 1e6) {
      throw invalidQuery('page', 'page phải là số nguyên >= 1.');
    }
    page = Number(rawPage);
  }
  if (rawLimit !== undefined) {
    if (!/^\d+$/.test(rawLimit) || Number(rawLimit) < 1 || Number(rawLimit) > 100) {
      throw invalidQuery('limit', 'limit phải là số nguyên từ 1 đến 100.');
    }
    limit = Number(rawLimit);
  }
  return { page, limit, skip: (page - 1) * limit };
}

const buildMeta = (page, limit, totalItems) => ({
  page,
  limit,
  totalItems,
  totalPages: Math.max(1, Math.ceil(totalItems / limit)),
});

/** sort=field hoặc sort=-field; chỉ nhận field trong whitelist. */
function parseSort(query, allowed, fallback) {
  const raw = queryString(query, 'sort');
  if (raw === undefined) return fallback;
  const desc = raw.startsWith('-');
  const field = desc ? raw.slice(1) : raw;
  if (!allowed.includes(field)) {
    throw invalidQuery('sort', `sort chỉ nhận: ${allowed.join(', ')} (thêm "-" phía trước để giảm dần).`);
  }
  return { [field]: desc ? -1 : 1, _id: desc ? -1 : 1 };
}

// ---------- Body ----------
function requireBody(body) {
  if (body === undefined) return {};
  if (!isPlainObject(body)) {
    throw validationError([detail('body', 'INVALID_TYPE', 'Nội dung yêu cầu phải là một đối tượng JSON.')]);
  }
  return body;
}

const unknownFieldDetails = (body, allowed) =>
  Object.keys(body)
    .filter((k) => !allowed.includes(k))
    .map((k) => detail(k, 'FIELD_NOT_ALLOWED', `Trường "${k}" không được phép.`));

// ---------- Privilege escalation ----------
const missingPermissions = (actorPermissions, needed) => {
  const have = new Set(actorPermissions || []);
  return [...new Set(needed)].filter((c) => !have.has(c)).sort();
};

/** Người thực hiện phải sở hữu TẤT CẢ quyền trong `needed`. */
function assertNoEscalation(actorPermissions, needed) {
  const missing = missingPermissions(actorPermissions, needed);
  if (missing.length) {
    throw forbidden(
      'PRIVILEGE_ESCALATION',
      'Thao tác vượt quá quyền hạn hiện có của bạn.',
      missing.map((c) => detail('permissions', 'NOT_HELD', `Bạn không sở hữu quyền ${c}.`))
    );
  }
}

// ---------- Bảo vệ super-admin hoạt động cuối cùng ----------
// Không dựa vào transaction (standalone MongoDB không hỗ trợ). Dùng mutex trong
// collection `locks`: lấy khóa bằng insertOne với _id cố định -> unique index đảm bảo
// đúng một bên thành công, bên còn lại nhận E11000 và thử lại. Khóa quá hạn (TTL) bị
// xóa để tránh kẹt khi tiến trình chết. Mọi thao tác có thể GIẢM số super-admin active
// đều chạy trong khóa này nên kiểm tra-rồi-ghi là tuần tự giữa các request/tiến trình.
const LOCK_ID = 'super-admin-guard';
const LOCK_TTL_MS = 10000;
const LOCK_WAIT_MS = 5000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const locks = () => mongoose.connection.collection('locks');

async function acquireLock(owner) {
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      await locks().insertOne({ _id: LOCK_ID, owner, expiresAt: new Date(Date.now() + LOCK_TTL_MS) });
      return;
    } catch (err) {
      if (err.code !== 11000) throw err;
    }
    // Khóa đang bị giữ: dọn nếu đã quá hạn, rồi thử lại.
    await locks().deleteOne({ _id: LOCK_ID, expiresAt: { $lt: new Date() } });
    if (Date.now() > deadline) {
      throw new AppError(503, 'SERVICE_BUSY', 'Hệ thống đang bận, vui lòng thử lại sau.');
    }
    await sleep(10 + Math.random() * 30);
  }
}

async function withSuperAdminLock(fn) {
  const owner = crypto.randomUUID();
  await acquireLock(owner);
  try {
    return await fn();
  } finally {
    await locks().deleteOne({ _id: LOCK_ID, owner });
  }
}

/**
 * Gọi BÊN TRONG withSuperAdminLock, ngay trước thao tác làm `userId` mất tư cách
 * super-admin active (khóa / xóa / gỡ role super-admin).
 */
async function assertNotLastSuperAdmin(userId) {
  const superRole = await Role.findOne({ code: 'super-admin' }).select('_id').lean();
  if (!superRole) return;
  const isActiveSuper = await User.exists({ _id: userId, status: 'active', roles: superRole._id });
  if (!isActiveSuper) return;
  const others = await User.countDocuments({ _id: { $ne: userId }, status: 'active', roles: superRole._id });
  if (others === 0) {
    throw conflict('LAST_SUPER_ADMIN', 'Không thể thực hiện: đây là super-admin hoạt động cuối cùng của hệ thống.');
  }
}

module.exports = {
  isObjectId,
  isPlainObject,
  escapeRegex,
  detail,
  userNotFound,
  roleNotFound,
  invalidQuery,
  queryString,
  parsePagination,
  buildMeta,
  parseSort,
  requireBody,
  unknownFieldDetails,
  missingPermissions,
  assertNoEscalation,
  withSuperAdminLock,
  assertNotLastSuperAdmin,
};
