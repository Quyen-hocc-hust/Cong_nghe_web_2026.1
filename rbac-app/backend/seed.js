'use strict';

require('dotenv').config();

const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Permission = require('./models/Permission');
const Role = require('./models/Role');
const User = require('./models/User');

const PERMISSIONS = [
  ['users:read', 'users', 'read', 'Xem danh sách và chi tiết người dùng'],
  ['users:create', 'users', 'create', 'Tạo người dùng'],
  ['users:update', 'users', 'update', 'Cập nhật người dùng'],
  ['users:delete', 'users', 'delete', 'Xóa người dùng'],
  ['roles:read', 'roles', 'read', 'Xem vai trò'],
  ['roles:create', 'roles', 'create', 'Tạo vai trò'],
  ['roles:update', 'roles', 'update', 'Cập nhật vai trò và quyền của vai trò'],
  ['roles:delete', 'roles', 'delete', 'Xóa vai trò'],
  ['roles:assign', 'roles', 'assign', 'Gán/gỡ vai trò cho người dùng'],
  ['permissions:read', 'permissions', 'read', 'Xem danh mục quyền'],
].map(([code, resource, action, description]) => ({ code, resource, action, description }));

const ALL_CODES = PERMISSIONS.map((p) => p.code);

const ROLES = [
  { code: 'super-admin', name: 'Quản trị viên tối cao', description: 'Toàn quyền hệ thống', permissions: ALL_CODES },
  {
    code: 'user-manager',
    name: 'Quản lý người dùng',
    description: 'Quản lý người dùng và gán vai trò',
    permissions: ['users:read', 'users:create', 'users:update', 'roles:read', 'roles:assign', 'permissions:read'],
  },
  {
    code: 'auditor',
    name: 'Kiểm toán viên',
    description: 'Chỉ xem dữ liệu',
    permissions: ['users:read', 'roles:read', 'permissions:read'],
  },
  { code: 'member', name: 'Thành viên', description: 'Vai trò mặc định, không có quyền quản trị', permissions: [] },
];

const SEED_USERS = [
  { email: '20235410@sis.hust.edu.vn', fullName: 'Super Admin', phone: null, role: 'super-admin', env: 'SEED_SUPER_ADMIN_PASSWORD' },
  { email: 'user.manager@example.com', fullName: 'Test User Manager', phone: null, role: 'user-manager', env: 'SEED_USER_MANAGER_PASSWORD' },
  { email: 'auditor@example.com', fullName: 'Test Auditor', phone: null, role: 'auditor', env: 'SEED_AUDITOR_PASSWORD' },
  { email: 'member@example.com', fullName: 'Test Member', phone: null, role: 'member', env: 'SEED_MEMBER_PASSWORD' },
];

function validateSeedEnv() {
  if (!process.env.MONGODB_URI) throw new Error('Thiếu biến môi trường MONGODB_URI.');
  for (const u of SEED_USERS) {
    const pw = process.env[u.env];
    if (!pw) throw new Error(`Thiếu biến môi trường ${u.env}.`);
    if (!User.isStrongPassword(pw)) {
      throw new Error(`${u.env} không đủ mạnh (>= 8 ký tự, có chữ hoa, chữ số, ký tự đặc biệt).`);
    }
  }
}

async function seedPermissions() {
  for (const p of PERMISSIONS) {
    await Permission.updateOne({ code: p.code }, { $set: p }, { upsert: true });
  }
}

async function seedRoles() {
  const map = {};
  for (const def of ROLES) {
    let role = await Role.findOne({ code: def.code });
    if (!role) {
      role = new Role({ ...def, isSystem: true });
    } else {
      // Đồng bộ lại theo ma trận chuẩn của Integration Contract.
      role.name = def.name;
      role.description = def.description;
      role.permissions = def.permissions;
    }
    await role.save();
    map[def.code] = role;
  }
  return map;
}

async function seedUsers(roleMap) {
  for (const def of SEED_USERS) {
    const role = roleMap[def.role];
    const existing = await User.findOne({ email: def.email });
    if (!existing) {
      const passwordHash = await bcrypt.hash(process.env[def.env], 10);
      await User.create({
        email: def.email,
        fullName: def.fullName,
        phone: def.phone,
        passwordHash,
        status: 'active',
        roles: [role._id],
      });
      console.log(`  + Tạo user ${def.email} (${def.role})`);
    } else {
      // Không ghi đè mật khẩu/trạng thái; chỉ đảm bảo có role tương ứng.
      await User.updateOne({ _id: existing._id }, { $addToSet: { roles: role._id } });
      console.log(`  = User ${def.email} đã tồn tại, giữ nguyên.`);
    }
  }
}

async function main() {
  validateSeedEnv(); // fail-fast trước khi chạm DB
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  console.log('[SEED] Đã kết nối MongoDB.');

  await seedPermissions();
  const roleMap = await seedRoles();
  await seedUsers(roleMap);

  const [pc, rc] = await Promise.all([Permission.countDocuments(), Role.countDocuments({ isSystem: true })]);
  console.log(`[SEED] Hoàn tất. Permissions: ${pc}, System roles: ${rc}.`);
}

main()
  .catch((err) => {
    console.error('[SEED_ERROR]', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
