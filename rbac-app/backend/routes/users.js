'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Role = require('../models/Role');
const { authenticate, requirePermission } = require('../middleware/auth');
const {
  sendOk, sendList, sendCreated, sendNoContent,
  badRequest, validationError, forbidden, conflict,
} = require('../utils/http');
const rbac = require('../utils/rbac');

const router = express.Router();
router.use(authenticate);

const { detail } = rbac;
const POPULATE_ROLES = 'code name';
const SORT_FIELDS = ['createdAt', 'updatedAt', 'email', 'fullName', 'lastLoginAt', 'status'];

async function loadActiveUser(userId) {
  if (!rbac.isObjectId(userId)) throw rbac.userNotFound();
  const user = await User.findOne({ _id: userId, status: { $ne: 'deleted' } });
  if (!user) throw rbac.userNotFound();
  return user;
}

async function loadRole(roleId) {
  if (!rbac.isObjectId(roleId)) throw rbac.roleNotFound();
  const role = await Role.findById(roleId);
  if (!role) throw rbac.roleNotFound();
  return role;
}

/** Role không dùng được khi tạo user: đã bị xóa (400 ROLE_NOT_FOUND) hoặc đang bị xóa (409 CONFLICT). */
function roleBeingDeleted(blocked) {
  const missing = blocked.filter((b) => b.state === 'missing');
  if (missing.length) {
    return badRequest('ROLE_NOT_FOUND', 'Có vai trò không tồn tại.',
      missing.map((b) => detail('roleIds', 'NOT_FOUND', `Không tìm thấy vai trò ${b.id}.`)));
  }
  return conflict('CONFLICT', 'Có vai trò đang được xóa, vui lòng thử lại sau.',
    blocked.map((b) => detail('roleIds', 'ROLE_BEING_DELETED', `Vai trò ${b.id} đang được xóa.`)));
}

/** Validate email/fullName/phone. requireAll=true cho POST; false cho PATCH. */
function validateProfile(body, requireAll) {
  const details = [];
  const values = {};

  if (requireAll || 'email' in body) {
    if (typeof body.email !== 'string' || !body.email.trim()) {
      details.push(detail('email', 'REQUIRED', 'Email là bắt buộc.'));
    } else {
      const email = body.email.trim().toLowerCase();
      if (!User.EMAIL_REGEX.test(email)) details.push(detail('email', 'INVALID_FORMAT', 'Email không hợp lệ.'));
      else values.email = email;
    }
  }
  if (requireAll || 'fullName' in body) {
    if (typeof body.fullName !== 'string' || !body.fullName.trim()) {
      details.push(detail('fullName', 'REQUIRED', 'Họ tên là bắt buộc.'));
    } else {
      const fullName = body.fullName.trim();
      if (fullName.length < 2 || fullName.length > 100) {
        details.push(detail('fullName', 'INVALID_LENGTH', 'Họ tên phải từ 2 đến 100 ký tự.'));
      } else values.fullName = fullName;
    }
  }
  if ('phone' in body) {
    if (body.phone === null) values.phone = null;
    else if (typeof body.phone !== 'string' || !User.PHONE_REGEX.test(body.phone)) {
      details.push(detail('phone', 'INVALID_FORMAT', 'Số điện thoại phải theo định dạng quốc tế, ví dụ +84901234567.'));
    } else values.phone = body.phone;
  }
  return { details, values };
}

// ---------------------------------------------------------------- GET /users
router.get('/', requirePermission('users:read'), async (req, res) => {
  const { page, limit, skip } = rbac.parsePagination(req.query);
  const filter = { status: { $ne: 'deleted' } };

  const q = rbac.queryString(req.query, 'q');
  if (q !== undefined) {
    const term = q.trim();
    if (term.length < 2) throw rbac.invalidQuery('q', 'q phải có ít nhất 2 ký tự.');
    const re = new RegExp(rbac.escapeRegex(term), 'i');
    filter.$or = [{ email: re }, { fullName: re }];
  }
  const status = rbac.queryString(req.query, 'status');
  if (status !== undefined) {
    if (!['active', 'locked'].includes(status)) throw rbac.invalidQuery('status', 'status chỉ nhận active hoặc locked.');
    filter.status = status;
  }
  const roleId = rbac.queryString(req.query, 'roleId');
  if (roleId !== undefined) {
    if (!rbac.isObjectId(roleId)) throw rbac.invalidQuery('roleId', 'roleId không hợp lệ.');
    filter.roles = roleId;
  }
  const sort = rbac.parseSort(req.query, SORT_FIELDS, { createdAt: -1, _id: -1 });

  const [items, totalItems] = await Promise.all([
    User.find(filter).sort(sort).skip(skip).limit(limit).populate('roles', POPULATE_ROLES),
    User.countDocuments(filter),
  ]);
  return sendList(res, items.map((u) => u.toApiJSON()), rbac.buildMeta(page, limit, totalItems));
});

// --------------------------------------------------------------- POST /users
router.post('/', requirePermission('users:create'), async (req, res) => {
  const body = rbac.requireBody(req.body);
  const details = rbac.unknownFieldDetails(body, ['email', 'fullName', 'phone', 'password', 'roleIds']);
  const profile = validateProfile(body, true);
  details.push(...profile.details);

  const { password } = body;
  if (typeof password !== 'string' || !password) {
    details.push(detail('password', 'REQUIRED', 'Mật khẩu là bắt buộc.'));
  } else if (password.length > 128) {
    details.push(detail('password', 'TOO_LONG', 'Mật khẩu tối đa 128 ký tự.'));
  } else if (!User.isStrongPassword(password)) {
    details.push(detail('password', 'WEAK_PASSWORD', 'Mật khẩu tối thiểu 8 ký tự, gồm chữ hoa, chữ số và ký tự đặc biệt.'));
  }

  let roleIds = [];
  if (body.roleIds !== undefined) {
    if (!Array.isArray(body.roleIds) || body.roleIds.some((id) => !rbac.isObjectId(id))) {
      details.push(detail('roleIds', 'INVALID_FORMAT', 'roleIds phải là mảng các id hợp lệ.'));
    } else roleIds = [...new Set(body.roleIds)];
  }
  if (details.length) throw validationError(details);

  let roles;
  if (roleIds.length) {
    if (!req.permissions.includes('roles:assign')) {
      throw forbidden('FORBIDDEN', 'Bạn cần quyền roles:assign để gán vai trò khi tạo người dùng.');
    }
    roles = await Role.find({ _id: { $in: roleIds } });
    if (roles.length !== roleIds.length) {
      const found = new Set(roles.map((r) => String(r._id)));
      throw badRequest('ROLE_NOT_FOUND', 'Có vai trò không tồn tại.',
        roleIds.filter((id) => !found.has(id)).map((id) => detail('roleIds', 'NOT_FOUND', `Không tìm thấy vai trò ${id}.`)));
    }
    rbac.assertNoEscalation(req.permissions, roles.flatMap((r) => r.permissions));
    const blocked = await rbac.settleRoles(roleIds);
    if (blocked.length) throw roleBeingDeleted(blocked);
  } else {
    const member = await Role.findOne({ code: 'member' });
    if (!member) throw new Error('Vai trò mặc định "member" chưa được seed.');
    roles = [member];
  }

  if (await User.exists({ email: profile.values.email })) {
    throw conflict('EMAIL_ALREADY_EXISTS', 'Email đã tồn tại.', [detail('email', 'ALREADY_EXISTS', 'Email đã được sử dụng.')]);
  }

  const user = await User.create({
    email: profile.values.email,
    fullName: profile.values.fullName,
    phone: profile.values.phone ?? null,
    passwordHash: await bcrypt.hash(password, 10),
    roles: roles.map((r) => r._id),
  });
  if (roleIds.length) {
    // Xác minh sau ghi (xem utils/rbac.js, "Đồng bộ xóa Role"): role vừa bị xóa/đánh dấu xóa
    // trong lúc tạo => hủy user vừa tạo trong CHÍNH request này để không để lại tham chiếu mồ côi.
    const blocked = await rbac.settleRoles(roleIds);
    if (blocked.length) {
      await User.deleteOne({ _id: user._id });
      throw roleBeingDeleted(blocked);
    }
  }
  await user.populate('roles', POPULATE_ROLES);
  return sendCreated(res, user.toApiJSON(), `${req.baseUrl}/${user.id}`);
});

// ----------------------------------------------------------- GET /users/:id
router.get('/:userId', requirePermission('users:read'), async (req, res) => {
  const user = await loadActiveUser(req.params.userId);
  await user.populate('roles', POPULATE_ROLES);
  return sendOk(res, user.toApiJSON());
});

// --------------------------------------------------------- PATCH /users/:id
router.patch('/:userId', requirePermission('users:update'), async (req, res) => {
  const body = rbac.requireBody(req.body);
  const notAllowed = rbac.unknownFieldDetails(body, ['fullName', 'phone', 'email', 'status']);
  if (notAllowed.length) throw badRequest('FIELD_NOT_ALLOWED', 'Có trường không được phép cập nhật.', notAllowed);
  if (!Object.keys(body).length) {
    throw validationError([detail('body', 'REQUIRED', 'Cần ít nhất một trường để cập nhật.')]);
  }

  const { details, values } = validateProfile(body, false);
  if ('status' in body) {
    if (!['active', 'locked'].includes(body.status)) {
      details.push(detail('status', 'INVALID_VALUE', 'status chỉ nhận active hoặc locked.'));
    } else values.status = body.status;
  }
  if (details.length) throw validationError(details);

  const target = await loadActiveUser(req.params.userId);
  const isSelf = String(target._id) === String(req.user._id);
  if (isSelf && values.status === 'locked') {
    throw forbidden('SELF_ACTION_FORBIDDEN', 'Bạn không thể tự khóa tài khoản của chính mình.');
  }
  // N1: không tác động lên user có quyền cao hơn mình (đặt TRƯỚC kiểm tra trùng email và LAST_SUPER_ADMIN để không lộ thông tin).
  const higherRoleIds = isSelf ? [] : await rbac.higherPrivilegeRoleIds(req.permissions);
  if (!isSelf) await rbac.assertCanManageUser(req.permissions, target, higherRoleIds);
  if (values.email && values.email !== target.email) {
    if (await User.exists({ _id: { $ne: target._id }, email: values.email })) {
      throw conflict('EMAIL_ALREADY_EXISTS', 'Email đã tồn tại.', [detail('email', 'ALREADY_EXISTS', 'Email đã được sử dụng.')]);
    }
  }

  const write = (session) => User.updateOne(
    { _id: target._id, status: { $ne: 'deleted' }, roles: { $nin: higherRoleIds } }, // điều kiện thứ bậc nguyên tử (N1)
    { $set: values },
    { runValidators: true }
  ).session(session || null);

  // Khóa user có thể làm giảm số super-admin active => qua guardedSuperAdminMutation.
  const result = values.status === 'locked'
    ? await rbac.guardedSuperAdminMutation(target._id, {
      write: (session) => write(session).maxTimeMS(rbac.GUARDED_OP_MAX_MS),
      compensate: () => User.updateOne({ _id: target._id, status: 'locked' }, { $set: { status: 'active' } }),
    })
    : await write();

  if (!result.matchedCount) throw await rbac.unmatchedWriteError(target._id);
  const updated = await User.findById(target._id).populate('roles', POPULATE_ROLES);
  if (!updated) throw rbac.userNotFound();
  return sendOk(res, updated.toApiJSON());
});

// -------------------------------------------------------- DELETE /users/:id
router.delete('/:userId', requirePermission('users:delete'), async (req, res) => {
  const target = await loadActiveUser(req.params.userId);
  if (String(target._id) === String(req.user._id)) {
    throw forbidden('SELF_ACTION_FORBIDDEN', 'Bạn không thể tự xóa tài khoản của chính mình.');
  }
  // N1: không xóa user có quyền cao hơn mình (kiểm tra sớm + điều kiện nguyên tử trong lệnh ghi).
  const higherRoleIds = await rbac.higherPrivilegeRoleIds(req.permissions);
  await rbac.assertCanManageUser(req.permissions, target, higherRoleIds);
  const result = await rbac.guardedSuperAdminMutation(target._id, {
    write: (session) => User.updateOne(
      { _id: target._id, status: { $ne: 'deleted' }, roles: { $nin: higherRoleIds } },
      { $set: { status: 'deleted' } }
    ).session(session || null).maxTimeMS(rbac.GUARDED_OP_MAX_MS),
    compensate: () => User.updateOne({ _id: target._id, status: 'deleted' }, { $set: { status: 'active' } }),
  });
  if (!result.matchedCount) throw await rbac.unmatchedWriteError(target._id);
  return sendNoContent(res);
});

// ------------------------------------------------- GET /users/:id/roles
router.get('/:userId/roles', requirePermission('users:read'), async (req, res) => {
  const user = await loadActiveUser(req.params.userId);
  const roles = await Role.find({ _id: { $in: user.roles } }).sort({ code: 1 });
  return sendList(res, roles.map((r) => r.toJSON()), { totalItems: roles.length });
});

// ------------------------------------- PUT /users/:id/roles/:roleId
router.put('/:userId/roles/:roleId', requirePermission('roles:assign'), async (req, res) => {
  const user = await loadActiveUser(req.params.userId);
  const role = await loadRole(req.params.roleId);
  rbac.assertNoEscalation(req.permissions, role.permissions);

  // Đồng bộ với DELETE /roles/:id (không để lại tham chiếu mồ côi); idempotent.
  const result = await rbac.assignRoleRef(user._id, role._id);
  if (!result.matchedCount) throw rbac.userNotFound();
  return sendNoContent(res);
});

// ---------------------------------- DELETE /users/:id/roles/:roleId
router.delete('/:userId/roles/:roleId', requirePermission('roles:assign'), async (req, res) => {
  const user = await loadActiveUser(req.params.userId);
  const role = await loadRole(req.params.roleId);

  if (String(user._id) === String(req.user._id)) {
    throw forbidden('SELF_ACTION_FORBIDDEN', 'Bạn không thể tự gỡ vai trò của chính mình.');
  }
  rbac.assertNoEscalation(req.permissions, role.permissions);

  const pull = (session) => User.updateOne(
    { _id: user._id, status: { $ne: 'deleted' } },
    { $pull: { roles: role._id } }
  ).session(session || null);
  const result = role.code === 'super-admin'
    ? await rbac.guardedSuperAdminMutation(user._id, {
      write: (session) => pull(session).maxTimeMS(rbac.GUARDED_OP_MAX_MS),
      compensate: () => User.updateOne(
        { _id: user._id, status: { $ne: 'deleted' } },
        { $addToSet: { roles: role._id } }
      ),
    })
    : await pull();
  if (!result.matchedCount) throw rbac.userNotFound();
  return sendNoContent(res);
});

module.exports = router;
