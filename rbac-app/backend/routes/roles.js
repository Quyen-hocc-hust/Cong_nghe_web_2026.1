'use strict';

const express = require('express');
const User = require('../models/User');
const Role = require('../models/Role');
const Permission = require('../models/Permission');
const AuditLog = require('../models/AuditLog');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  sendOk, sendList, sendCreated, sendNoContent,
  badRequest, validationError, forbidden, conflict,
} = require('../utils/http');
const rbac = require('../utils/rbac');

const router = express.Router();
router.use(authenticate);

const { detail } = rbac;

async function loadRole(roleId) {
  if (!rbac.isObjectId(roleId)) throw rbac.roleNotFound();
  const role = await Role.findById(roleId);
  if (!role) throw rbac.roleNotFound();
  return role;
}

/** Validate mảng permission code (kiểu + tồn tại trong DB). Trả mảng đã loại trùng. */
async function parsePermissionCodes(value) {
  if (!Array.isArray(value) || value.some((c) => typeof c !== 'string' || !c.trim())) {
    throw validationError([detail('permissions', 'INVALID_FORMAT', 'permissions phải là mảng các permission code (chuỗi).')]);
  }
  const codes = [...new Set(value.map((c) => c.trim()))];
  if (codes.length) {
    const found = new Set((await Permission.find({ code: { $in: codes } }).select('code')).map((p) => p.code));
    const missing = codes.filter((c) => !found.has(c));
    if (missing.length) {
      throw badRequest('PERMISSION_NOT_FOUND', 'Có permission không tồn tại.',
        missing.map((c) => detail('permissions', 'NOT_FOUND', `Không tìm thấy permission ${c}.`)));
    }
  }
  return codes;
}

/** Map roleId -> số user chưa deleted (active/locked). */
async function countUsersByRole(roleIds) {
  const counts = new Map();
  if (!roleIds.length) return counts;
  const rows = await User.aggregate([
    { $match: { status: { $in: ['active', 'locked'] }, roles: { $in: roleIds } } },
    { $unwind: '$roles' },
    { $match: { roles: { $in: roleIds } } },
    { $group: { _id: '$roles', count: { $sum: 1 } } },
  ]);
  for (const r of rows) counts.set(String(r._id), r.count);
  return counts;
}

// ---------------------------------------------------------------- GET /roles
const ROLE_SORT_FIELDS = ['name', 'code', 'createdAt'];

router.get('/', requirePermission('roles:read'), async (req, res) => {
  const { page, limit, skip } = rbac.parsePagination(req.query);
  const filter = {};
  const q = rbac.queryString(req.query, 'q');
  if (q !== undefined) {
    const term = q.trim();
    if (term.length < 2) throw rbac.invalidQuery('q', 'q phải có ít nhất 2 ký tự.');
    const re = new RegExp(rbac.escapeRegex(term), 'i');
    filter.$or = [{ name: re }, { code: re }];
  }
  const sort = rbac.parseSort(req.query, ROLE_SORT_FIELDS, { name: 1, _id: 1 });
  const [roles, totalItems] = await Promise.all([
    Role.find(filter).sort(sort).skip(skip).limit(limit),
    Role.countDocuments(filter),
  ]);
  const counts = await countUsersByRole(roles.map((r) => r._id));
  const data = roles.map((r) => ({ ...r.toJSON(), userCount: counts.get(String(r._id)) || 0 }));
  return sendList(res, data, rbac.buildMeta(page, limit, totalItems));
});

// --------------------------------------------------------------- POST /roles
router.post('/', requirePermission('roles:create'), async (req, res) => {
  const body = rbac.requireBody(req.body);
  const details = rbac.unknownFieldDetails(body, ['code', 'name', 'description', 'permissions']);

  const code = typeof body.code === 'string' ? body.code.trim() : '';
  if (!code) details.push(detail('code', 'REQUIRED', 'Mã vai trò là bắt buộc.'));
  else if (!Role.ROLE_CODE_REGEX.test(code)) {
    details.push(detail('code', 'INVALID_FORMAT', 'Mã vai trò gồm 3-50 ký tự: chữ thường, số, dấu gạch ngang; bắt đầu bằng chữ cái.'));
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) details.push(detail('name', 'REQUIRED', 'Tên vai trò là bắt buộc.'));
  else if (name.length < 2 || name.length > 100) details.push(detail('name', 'INVALID_LENGTH', 'Tên vai trò phải từ 2 đến 100 ký tự.'));
  if (body.description !== undefined && body.description !== null && typeof body.description !== 'string') {
    details.push(detail('description', 'INVALID_TYPE', 'description phải là chuỗi hoặc null.'));
  }
  if (details.length) throw validationError(details);

  const permissions = await parsePermissionCodes(body.permissions === undefined ? [] : body.permissions);
  rbac.assertNoEscalation(req.permissions, permissions);

  if (await Role.exists({ code })) {
    throw conflict('ROLE_CODE_EXISTS', 'Mã vai trò đã tồn tại.', [detail('code', 'ALREADY_EXISTS', 'Mã vai trò đã được sử dụng.')]);
  }
  const role = await Role.create({ code, name, description: body.description ?? null, permissions, isSystem: false });
  await AuditLog.record({
    actor: req.user,
    action: 'ROLE_CREATE',
    targetType: 'Role',
    targetId: role._id,
    summary: `${req.user.email} tạo vai trò ${role.code}`,
    ip: req.ip,
  });
  return sendCreated(res, role.toJSON(), `${req.baseUrl}/${role.id}`);
});

// ------------------------------------------------------------ GET /roles/:id
router.get('/:roleId', requirePermission('roles:read'), async (req, res) => {
  const role = await loadRole(req.params.roleId);
  return sendOk(res, role.toJSON());
});

// ---------------------------------------------------------- PATCH /roles/:id
router.patch('/:roleId', requirePermission('roles:update'), async (req, res) => {
  const body = rbac.requireBody(req.body);
  const notAllowed = rbac.unknownFieldDetails(body, ['name', 'description']);
  if (notAllowed.length) throw badRequest('FIELD_NOT_ALLOWED', 'Chỉ được sửa name và description.', notAllowed);
  if (!Object.keys(body).length) {
    throw validationError([detail('body', 'REQUIRED', 'Cần ít nhất một trường để cập nhật.')]);
  }

  const details = [];
  const values = {};
  if ('name' in body) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 100) details.push(detail('name', 'INVALID_LENGTH', 'Tên vai trò phải từ 2 đến 100 ký tự.'));
    else values.name = name;
  }
  if ('description' in body) {
    if (body.description !== null && typeof body.description !== 'string') {
      details.push(detail('description', 'INVALID_TYPE', 'description phải là chuỗi hoặc null.'));
    } else values.description = body.description;
  }
  if (details.length) throw validationError(details);

  const role = await loadRole(req.params.roleId);
  const updated = await Role.findByIdAndUpdate(role._id, { $set: values }, { new: true, runValidators: true });
  if (!updated) throw rbac.roleNotFound();
  await AuditLog.record({
    actor: req.user,
    action: 'ROLE_UPDATE',
    targetType: 'Role',
    targetId: updated._id,
    summary: `${req.user.email} cập nhật vai trò ${updated.code}`,
    ip: req.ip,
  });
  return sendOk(res, updated.toJSON());
});

// --------------------------------------------------------- DELETE /roles/:id
router.delete('/:roleId', requirePermission('roles:delete'), async (req, res) => {
  const role = await loadRole(req.params.roleId);
  if (role.isSystem) throw conflict('SYSTEM_ROLE_PROTECTED', 'Không thể xóa vai trò hệ thống.');

  const inUse = await User.countDocuments({ roles: role._id, status: { $in: ['active', 'locked'] } });
  if (inUse > 0) {
    throw conflict('ROLE_IN_USE', 'Không thể xóa vai trò đang được người dùng sử dụng.', [
      detail('roleId', 'IN_USE', `Còn ${inUse} người dùng đang sử dụng vai trò này.`),
    ]);
  }
  await Role.deleteOne({ _id: role._id, isSystem: false });
  // Dọn tham chiếu treo (user đã xóa mềm, hoặc user vừa được gán trong lúc xóa).
  await User.updateMany({ roles: role._id }, { $pull: { roles: role._id } });
  await AuditLog.record({
    actor: req.user,
    action: 'ROLE_DELETE',
    targetType: 'Role',
    targetId: role._id,
    summary: `${req.user.email} xóa vai trò ${role.code}`,
    ip: req.ip,
  });
  return sendNoContent(res);
});

// ------------------------------------------------ GET /roles/:id/users
router.get('/:roleId/users', requirePermission('roles:read'), async (req, res) => {
  const role = await loadRole(req.params.roleId);
  const { page, limit, skip } = rbac.parsePagination(req.query);
  const sort = rbac.parseSort(req.query, ['fullName', 'email', 'createdAt', 'lastLoginAt'], { createdAt: -1, _id: -1 });
  const filter = { roles: role._id, status: { $ne: 'deleted' } };
  const [items, totalItems] = await Promise.all([
    User.find(filter).sort(sort).skip(skip).limit(limit).populate('roles', 'code name'),
    User.countDocuments(filter),
  ]);
  return sendList(res, items.map((u) => u.toApiJSON()), rbac.buildMeta(page, limit, totalItems));
});

// ------------------------------------------------ GET /roles/:id/permissions
router.get('/:roleId/permissions', requirePermission('roles:read'), async (req, res) => {
  const role = await loadRole(req.params.roleId);
  const perms = await Permission.find({ code: { $in: role.permissions } }).sort({ code: 1 });
  return sendList(res, perms.map((p) => p.toJSON()), { totalItems: perms.length });
});

// ------------------------------------------------ PUT /roles/:id/permissions
router.put('/:roleId/permissions', requirePermission('roles:update'), async (req, res) => {
  const role = await loadRole(req.params.roleId);
  if (role.isSystem) throw conflict('SYSTEM_ROLE_PROTECTED', 'Không thể sửa quyền của vai trò hệ thống.');

  const body = rbac.requireBody(req.body);
  const notAllowed = rbac.unknownFieldDetails(body, ['permissions']);
  if (notAllowed.length) throw validationError(notAllowed);
  const next = await parsePermissionCodes(body.permissions);

  // Chống leo thang: kiểm tra cả quyền được THÊM lẫn quyền bị BỚT.
  const prev = role.permissions;
  const changed = [
    ...next.filter((c) => !prev.includes(c)),
    ...prev.filter((c) => !next.includes(c)),
  ];
  rbac.assertNoEscalation(req.permissions, changed);

  // Optimistic concurrency: chỉ ghi nếu permissions chưa bị ai đổi từ lúc đọc.
  const updated = await Role.findOneAndUpdate(
    { _id: role._id, isSystem: false, permissions: prev },
    { $set: { permissions: next } },
    { new: true, runValidators: true }
  );
  if (!updated) throw conflict('CONFLICT', 'Vai trò vừa được thay đổi bởi người khác, vui lòng tải lại và thử lại.');
  await AuditLog.record({
    actor: req.user,
    action: 'ROLE_PERMISSIONS_UPDATE',
    targetType: 'Role',
    targetId: updated._id,
    summary: `${req.user.email} thay đổi bộ quyền của vai trò ${updated.code}`,
    ip: req.ip,
  });
  return sendOk(res, updated.toJSON());
});

module.exports = router;
