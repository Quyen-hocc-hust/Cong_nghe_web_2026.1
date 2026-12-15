'use strict';

/**
 * Integration test Sprint 1. Chạy: MONGODB_URI_TEST=mongodb://127.0.0.1:27017 node --test test/
 * Dùng database ngẫu nhiên và xóa sau khi chạy. Không cần dependency ngoài.
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const BASE_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017';
const DB = `rbac_test_${crypto.randomBytes(4).toString('hex')}`;
const PW = { sa: 'Admin@12345', um: 'Manager@123', au: 'Auditor@123', mem: 'Member@1234' };
const GOOD_PW = 'Passw0rd!x';

process.env.MONGODB_URI = `${BASE_URI.replace(/\/$/, '')}/${DB}`;
process.env.JWT_SECRET = 'test-secret-'.padEnd(40, 'x');
process.env.ACCESS_TOKEN_TTL = '3600';
process.env.CORS_ORIGINS = 'http://localhost:5500';

const mongoose = require('mongoose');
const { createApp } = require('../server');

let server;
let base;
const T = {}; // tokens
const R = {}; // role ids by code
const U = {}; // user ids

async function api(method, url, { token, body, raw } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, json: text ? JSON.parse(text) : null };
}
const login = async (email, password) => (await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email, password } })).json.accessToken;
const errCode = (r) => r.json && r.json.error && r.json.error.code;
const expectErr = (r, status, code) => {
  assert.equal(r.status, status, `status ${r.status}: ${r.text}`);
  assert.equal(errCode(r), code, r.text);
  assert.ok(Array.isArray(r.json.error.details));
  assert.ok(typeof r.json.error.message === 'string');
};
const refreshRoles = async () => {
  const roles = await api('GET', '/api/v1/roles?limit=100', { token: T.sa });
  for (const r of roles.json.data) R[r.code] = r.id;
};
const newUser = async (token, email, roleCodes = []) => {
  if (roleCodes.some((c) => !R[c])) await refreshRoles();
  const r = await api('POST', '/api/v1/users', { token, body: { email, fullName: 'Test ' + email.split('@')[0], password: GOOD_PW, ...(roleCodes.length ? { roleIds: roleCodes.map((c) => R[c]) } : {}) } });
  assert.equal(r.status, 201, r.text);
  return r.json.id;
};

before(async () => {
  execFileSync('node', [path.join(__dirname, '..', 'seed.js')], {
    env: { ...process.env, SEED_SUPER_ADMIN_PASSWORD: PW.sa, SEED_USER_MANAGER_PASSWORD: PW.um, SEED_AUDITOR_PASSWORD: PW.au, SEED_MEMBER_PASSWORD: PW.mem },
    stdio: 'pipe',
  });
  await mongoose.connect(process.env.MONGODB_URI);
  await new Promise((resolve) => { server = createApp().listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  T.sa = await login('20235410@sis.hust.edu.vn', PW.sa);
  T.um = await login('user.manager@example.com', PW.um);
  T.au = await login('auditor@example.com', PW.au);
  T.mem = await login('member@example.com', PW.mem);
  const roles = await api('GET', '/api/v1/roles', { token: T.sa });
  for (const r of roles.json.data) R[r.code] = r.id;
  const me = async (t) => (await api('GET', '/api/v1/me', { token: t })).json.id;
  U.sa = await me(T.sa); U.um = await me(T.um); U.au = await me(T.au); U.mem = await me(T.mem);
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
});

// ================================================================= seed / me
test('seed idempotent: chạy lại không tạo trùng, đúng 10 permissions / 4 system roles', async () => {
  execFileSync('node', [path.join(__dirname, '..', 'seed.js')], {
    env: { ...process.env, SEED_SUPER_ADMIN_PASSWORD: PW.sa, SEED_USER_MANAGER_PASSWORD: PW.um, SEED_AUDITOR_PASSWORD: PW.au, SEED_MEMBER_PASSWORD: PW.mem },
    stdio: 'pipe',
  });
  const perms = await api('GET', '/api/v1/permissions', { token: T.sa });
  assert.equal(perms.json.meta.totalItems, 10);
  const roles = await api('GET', '/api/v1/roles', { token: T.sa });
  assert.equal(roles.json.data.filter((r) => r.isSystem).length, 4);
  const users = await api('GET', '/api/v1/users', { token: T.sa });
  assert.equal(users.json.meta.totalItems, 4);
});

test('auth: login 200, JWT chỉ có sub, /me trả permissions A-Z, sai mật khẩu 401, grantType 400', async () => {
  expectErr(await api('POST', '/api/v1/auth/tokens', { body: { email: 'auditor@example.com', password: PW.au } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'client_credentials', email: 'auditor@example.com', password: PW.au } }), 400, 'VALIDATION_ERROR');
  const r = await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email: 'auditor@example.com', password: PW.au } });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.json).sort(), ['accessToken', 'expiresIn', 'refreshExpiresIn', 'refreshToken', 'tokenType']);
  const payload = jwt.decode(r.json.accessToken);
  assert.deepEqual(Object.keys(payload).sort(), ['exp', 'iat', 'sub']);
  const me = await api('GET', '/api/v1/me', { token: r.json.accessToken });
  assert.deepEqual(me.json.permissions, ['permissions:read', 'roles:read', 'users:read']);
  assert.equal(me.json.passwordHash, undefined);
  expectErr(await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email: 'auditor@example.com', password: 'Wrong@1234' } }), 401, 'INVALID_CREDENTIALS');
  const expired = jwt.sign({ sub: U.au }, process.env.JWT_SECRET, { expiresIn: -10 });
  expectErr(await api('GET', '/api/v1/me', { token: expired }), 401, 'TOKEN_EXPIRED');
  expectErr(await api('GET', '/api/v1/me', { token: 'invalid.jwt.token' }), 401, 'INVALID_TOKEN');
});

// ================================================================ authz chung
test('requirePermission: không token 401 UNAUTHENTICATED; thiếu quyền 403 FORBIDDEN', async () => {
  expectErr(await api('GET', '/api/v1/users'), 401, 'UNAUTHENTICATED');
  expectErr(await api('GET', '/api/v1/roles'), 401, 'UNAUTHENTICATED');
  expectErr(await api('GET', '/api/v1/permissions'), 401, 'UNAUTHENTICATED');
  expectErr(await api('GET', '/api/v1/users', { token: T.mem }), 403, 'FORBIDDEN');
  expectErr(await api('GET', '/api/v1/roles', { token: T.mem }), 403, 'FORBIDDEN');
  expectErr(await api('GET', '/api/v1/permissions', { token: T.mem }), 403, 'FORBIDDEN');
  expectErr(await api('POST', '/api/v1/users', { token: T.au, body: {} }), 403, 'FORBIDDEN');
  expectErr(await api('DELETE', `/api/v1/users/${U.mem}`, { token: T.um }), 403, 'FORBIDDEN');
  expectErr(await api('GET', '/api/v1/unknown-endpoint', { token: T.sa }), 404, 'ENDPOINT_NOT_FOUND');
  expectErr(await api('POST', '/api/v1/users', { token: T.sa, raw: '{"broken":', body: {} }), 400, 'MALFORMED_JSON');
});

// ====================================================================== USERS
test('GET /users: phân trang, tìm kiếm, lọc, sắp xếp, validate query', async () => {
  const r = await api('GET', '/api/v1/users?limit=2&page=1&sort=email', { token: T.au });
  assert.equal(r.status, 200);
  assert.equal(r.json.data.length, 2);
  assert.deepEqual(r.json.meta, { page: 1, limit: 2, totalItems: 4, totalPages: 2 });
  assert.ok(r.json.data[0].email <= r.json.data[1].email);
  assert.equal(r.json.data[0].passwordHash, undefined);
  assert.equal(r.json.data[0]._id, undefined);
  assert.equal(r.json.data[0].__v, undefined);
  assert.ok(r.json.data[0].id);

  assert.equal((await api('GET', '/api/v1/users?q=auditor', { token: T.au })).json.data.length, 1);
  assert.equal((await api('GET', '/api/v1/users?q=' + encodeURIComponent('.*'), { token: T.au })).json.data.length, 0); // regex đã escape
  assert.equal((await api('GET', '/api/v1/users?q=' + encodeURIComponent('(('), { token: T.au })).status, 200);
  assert.equal((await api('GET', `/api/v1/users?roleId=${R.auditor}`, { token: T.au })).json.meta.totalItems, 1);
  assert.equal((await api('GET', '/api/v1/users?status=active', { token: T.au })).json.meta.totalItems, 4);

  for (const qs of ['q=a', 'q=', 'status=deleted', 'status=x', 'roleId=abc', 'limit=0', 'limit=101', 'page=0', 'page=x', 'sort=passwordHash', 'q=ab&q=cd']) {
    expectErr(await api('GET', '/api/v1/users?' + qs, { token: T.au }), 400, 'INVALID_QUERY_PARAMETER');
  }
});

test('POST /users: tạo mặc định gán member, 201 + Location, không lộ passwordHash', async () => {
  const r = await api('POST', '/api/v1/users', { token: T.um, body: { email: ' New.User@Example.com ', fullName: 'New User', phone: '+84901234567', password: GOOD_PW } });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.headers.get('location'), `/api/v1/users/${r.json.id}`);
  assert.equal(r.json.email, 'new.user@example.com');
  assert.deepEqual(r.json.roles.map((x) => x.code), ['member']);
  assert.equal(r.json.passwordHash, undefined);
  assert.equal(r.json.status, 'active');
  assert.ok(await login('new.user@example.com', GOOD_PW));
  U.new = r.json.id;
});

test('POST /users: validation (WEAK_PASSWORD, FIELD_NOT_ALLOWED, email, phone, roleIds)', async () => {
  const ok = { email: 'v1@example.com', fullName: 'Valid Name', password: GOOD_PW };
  let r = await api('POST', '/api/v1/users', { token: T.um, body: { ...ok, password: 'weakpass' } });
  expectErr(r, 400, 'VALIDATION_ERROR');
  assert.ok(r.json.error.details.some((d) => d.field === 'password' && d.issue === 'WEAK_PASSWORD'));
  r = await api('POST', '/api/v1/users', { token: T.um, body: { ...ok, passwordHash: 'x', status: 'locked', _id: '1' } });
  expectErr(r, 400, 'VALIDATION_ERROR');
  assert.deepEqual(r.json.error.details.filter((d) => d.issue === 'FIELD_NOT_ALLOWED').map((d) => d.field).sort(), ['_id', 'passwordHash', 'status']);
  expectErr(await api('POST', '/api/v1/users', { token: T.um, body: { ...ok, email: 'bad' } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/users', { token: T.um, body: { ...ok, fullName: 'x' } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/users', { token: T.um, body: { ...ok, phone: '0901234567' } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/users', { token: T.um, body: { ...ok, roleIds: ['zzz'] } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/users', { token: T.um, body: {} }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/users', { token: T.um, body: [1] }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/users', { token: T.um, body: { ...ok, roleIds: ['507f1f77bcf86cd799439011'] } }), 400, 'ROLE_NOT_FOUND');
  expectErr(await api('POST', '/api/v1/users', { token: T.um, body: { ...ok, email: 'auditor@example.com' } }), 409, 'EMAIL_ALREADY_EXISTS');
});

test('POST /users: roleIds cần roles:assign, chống leo thang', async () => {
  // um có roles:assign, gán auditor (quyền ⊂ um) được
  const id = await newUser(T.um, 'with-auditor@example.com', ['auditor']);
  const got = await api('GET', `/api/v1/users/${id}`, { token: T.au });
  assert.deepEqual(got.json.roles.map((x) => x.code), ['auditor']);
  // um KHÔNG được gán super-admin
  expectErr(await api('POST', '/api/v1/users', { token: T.um, body: { email: 'esc@example.com', fullName: 'Esc Esc', password: GOOD_PW, roleIds: [R['super-admin']] } }), 403, 'PRIVILEGE_ESCALATION');
  assert.equal((await api('GET', '/api/v1/users?q=esc@example.com', { token: T.au })).json.data.length, 0);
  // actor có users:create nhưng không có roles:assign
  const create = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'creator-only', name: 'Creator Only', permissions: ['users:create', 'users:read'] } });
  assert.equal(create.status, 201, create.text);
  await newUser(T.sa, 'creator@example.com', ['creator-only']);
  const tc = await login('creator@example.com', GOOD_PW);
  expectErr(await api('POST', '/api/v1/users', { token: tc, body: { email: 'x1@example.com', fullName: 'X One', password: GOOD_PW, roleIds: [R.member] } }), 403, 'FORBIDDEN');
  const noRoles = await api('POST', '/api/v1/users', { token: tc, body: { email: 'x2@example.com', fullName: 'X Two', password: GOOD_PW } });
  assert.equal(noRoles.status, 201);
});

test('GET /users/:id: 200 / 404 USER_NOT_FOUND (id sai định dạng cũng 404)', async () => {
  const r = await api('GET', `/api/v1/users/${U.mem}`, { token: T.au });
  assert.equal(r.status, 200);
  assert.equal(r.json.email, 'member@example.com');
  expectErr(await api('GET', '/api/v1/users/507f1f77bcf86cd799439011', { token: T.au }), 404, 'USER_NOT_FOUND');
  expectErr(await api('GET', '/api/v1/users/not-an-id', { token: T.au }), 404, 'USER_NOT_FOUND');
});

test('PATCH /users/:id: chỉ fullName/phone/email/status; kiểm tra lỗi', async () => {
  const r = await api('PATCH', `/api/v1/users/${U.new}`, { token: T.um, body: { fullName: 'Renamed User', phone: null } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.fullName, 'Renamed User');
  assert.equal(r.json.phone, null);
  assert.equal(r.json.passwordHash, undefined);
  expectErr(await api('PATCH', `/api/v1/users/${U.new}`, { token: T.um, body: { roles: [] } }), 400, 'FIELD_NOT_ALLOWED');
  expectErr(await api('PATCH', `/api/v1/users/${U.new}`, { token: T.um, body: { passwordHash: 'x' } }), 400, 'FIELD_NOT_ALLOWED');
  expectErr(await api('PATCH', `/api/v1/users/${U.new}`, { token: T.um, body: { status: 'deleted' } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('PATCH', `/api/v1/users/${U.new}`, { token: T.um, body: {} }), 400, 'VALIDATION_ERROR');
  expectErr(await api('PATCH', `/api/v1/users/${U.new}`, { token: T.um, body: { email: 'auditor@example.com' } }), 409, 'EMAIL_ALREADY_EXISTS');
  expectErr(await api('PATCH', '/api/v1/users/507f1f77bcf86cd799439011', { token: T.um, body: { fullName: 'Nobody Here' } }), 404, 'USER_NOT_FOUND');
  expectErr(await api('PATCH', `/api/v1/users/${U.new}`, { token: T.au, body: { fullName: 'Hack Attempt' } }), 403, 'FORBIDDEN');
  const same = await api('PATCH', `/api/v1/users/${U.new}`, { token: T.um, body: { email: 'new.user@example.com' } });
  assert.equal(same.status, 200); // đổi sang chính email của mình: không tính là trùng
});

test('PATCH /users/:id: tự khóa bị cấm; khóa user -> login 403, token cũ 403; mở khóa lại', async () => {
  expectErr(await api('PATCH', `/api/v1/users/${U.um}`, { token: T.um, body: { status: 'locked' } }), 403, 'SELF_ACTION_FORBIDDEN');
  const id = await newUser(T.um, 'tolock@example.com');
  const tok = await login('tolock@example.com', GOOD_PW);
  assert.equal((await api('PATCH', `/api/v1/users/${id}`, { token: T.um, body: { status: 'locked' } })).json.status, 'locked');
  expectErr(await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email: 'tolock@example.com', password: GOOD_PW } }), 403, 'ACCOUNT_LOCKED');
  expectErr(await api('GET', '/api/v1/me', { token: tok }), 403, 'ACCOUNT_LOCKED');
  expectErr(await api('GET', '/api/v1/users', { token: tok }), 403, 'ACCOUNT_LOCKED');
  assert.equal((await api('GET', '/api/v1/users?status=locked', { token: T.au })).json.meta.totalItems, 1);
  assert.equal((await api('PATCH', `/api/v1/users/${id}`, { token: T.um, body: { status: 'active' } })).json.status, 'active');
  assert.ok(await login('tolock@example.com', GOOD_PW));
});

test('DELETE /users/:id: xóa mềm; tự xóa bị cấm; user deleted = không tồn tại, email vẫn unique', async () => {
  expectErr(await api('DELETE', `/api/v1/users/${U.sa}`, { token: T.sa }), 403, 'SELF_ACTION_FORBIDDEN');
  const id = await newUser(T.sa, 'todelete@example.com');
  const tok = await login('todelete@example.com', GOOD_PW);
  const del = await api('DELETE', `/api/v1/users/${id}`, { token: T.sa });
  assert.equal(del.status, 204);
  assert.equal(del.text, '');
  expectErr(await api('GET', `/api/v1/users/${id}`, { token: T.sa }), 404, 'USER_NOT_FOUND');
  expectErr(await api('DELETE', `/api/v1/users/${id}`, { token: T.sa }), 404, 'USER_NOT_FOUND');
  expectErr(await api('PATCH', `/api/v1/users/${id}`, { token: T.sa, body: { fullName: 'Ghost User' } }), 404, 'USER_NOT_FOUND');
  expectErr(await api('GET', '/api/v1/me', { token: tok }), 401, 'INVALID_TOKEN');
  expectErr(await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email: 'todelete@example.com', password: GOOD_PW } }), 401, 'INVALID_CREDENTIALS');
  assert.equal((await api('GET', '/api/v1/users?q=todelete', { token: T.sa })).json.data.length, 0);
  expectErr(await api('POST', '/api/v1/users', { token: T.sa, body: { email: 'todelete@example.com', fullName: 'Again Again', password: GOOD_PW } }), 409, 'EMAIL_ALREADY_EXISTS');
  expectErr(await api('GET', `/api/v1/users/${id}/roles`, { token: T.sa }), 404, 'USER_NOT_FOUND');
});

// ============================================================== ASSIGN / UNASSIGN
test('PUT/DELETE /users/:id/roles/:roleId: idempotent, 204, 404, quyền', async () => {
  const id = await newUser(T.um, 'assign@example.com');
  const url = `/api/v1/users/${id}/roles/${R.auditor}`;
  for (let i = 0; i < 2; i += 1) {
    const r = await api('PUT', url, { token: T.um });
    assert.equal(r.status, 204);
    assert.equal(r.text, '');
  }
  const list = await api('GET', `/api/v1/users/${id}/roles`, { token: T.au });
  assert.equal(list.json.meta.totalItems, 2); // member + auditor (không nhân đôi)
  assert.deepEqual(list.json.data.map((x) => x.code), ['auditor', 'member']);

  expectErr(await api('PUT', url, { token: T.au }), 403, 'FORBIDDEN');
  expectErr(await api('PUT', `/api/v1/users/507f1f77bcf86cd799439011/roles/${R.auditor}`, { token: T.um }), 404, 'USER_NOT_FOUND');
  expectErr(await api('PUT', `/api/v1/users/${id}/roles/507f1f77bcf86cd799439011`, { token: T.um }), 404, 'ROLE_NOT_FOUND');
  expectErr(await api('PUT', `/api/v1/users/${id}/roles/bad`, { token: T.um }), 404, 'ROLE_NOT_FOUND');

  assert.equal((await api('DELETE', url, { token: T.um })).status, 204);
  assert.equal((await api('DELETE', url, { token: T.um })).status, 204); // gỡ lại vẫn 204
  assert.equal((await api('GET', `/api/v1/users/${id}/roles`, { token: T.au })).json.meta.totalItems, 1);
  expectErr(await api('DELETE', `/api/v1/users/${id}/roles/507f1f77bcf86cd799439011`, { token: T.um }), 404, 'ROLE_NOT_FOUND');
});

test('Privilege escalation khi gán/gỡ role; không tự gỡ role của mình', async () => {
  // um (không có roles:create/update/delete, users:delete) không được gán / gỡ super-admin
  expectErr(await api('PUT', `/api/v1/users/${U.mem}/roles/${R['super-admin']}`, { token: T.um }), 403, 'PRIVILEGE_ESCALATION');
  expectErr(await api('DELETE', `/api/v1/users/${U.sa}/roles/${R['super-admin']}`, { token: T.um }), 403, 'PRIVILEGE_ESCALATION');
  assert.ok((await api('GET', `/api/v1/users/${U.mem}/roles`, { token: T.sa })).json.data.every((r) => r.code !== 'super-admin'));
  // tự gỡ role của chính mình
  expectErr(await api('DELETE', `/api/v1/users/${U.um}/roles/${R['user-manager']}`, { token: T.um }), 403, 'SELF_ACTION_FORBIDDEN');
  expectErr(await api('DELETE', `/api/v1/users/${U.sa}/roles/${R['super-admin']}`, { token: T.sa }), 403, 'SELF_ACTION_FORBIDDEN');
  // user có role tùy chỉnh: gán role chứa quyền mà actor không có -> leo thang
  const cr = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'has-delete', name: 'Has Delete', permissions: ['users:delete'] } });
  expectErr(await api('PUT', `/api/v1/users/${U.mem}/roles/${cr.json.id}`, { token: T.um }), 403, 'PRIVILEGE_ESCALATION');
  assert.equal((await api('PUT', `/api/v1/users/${U.mem}/roles/${cr.json.id}`, { token: T.sa })).status, 204);
  assert.equal((await api('DELETE', `/api/v1/users/${U.mem}/roles/${cr.json.id}`, { token: T.sa })).status, 204);
});

// ====================================================================== ROLES
test('GET /roles: phân trang + userCount (chỉ user chưa deleted)', async () => {
  const r = await api('GET', '/api/v1/roles?limit=2', { token: T.au });
  assert.equal(r.status, 200);
  assert.equal(r.json.data.length, 2);
  assert.ok(r.json.meta.totalItems >= 4);
  const all = (await api('GET', '/api/v1/roles?limit=100', { token: T.au })).json.data;
  const sa = all.find((x) => x.code === 'super-admin');
  assert.equal(sa.userCount, 1);
  assert.equal(sa._id, undefined);
  assert.equal(sa.isSystem, true);
  const member = all.find((x) => x.code === 'member');
  const real = await api('GET', `/api/v1/users?roleId=${R.member}&limit=100`, { token: T.au });
  assert.equal(member.userCount, real.json.meta.totalItems); // user deleted không được tính
  const filteredRoles = await api('GET', '/api/v1/roles?q=user-man&sort=-code', { token: T.au });
  assert.equal(filteredRoles.status, 200);
  assert.equal(filteredRoles.json.data.length, 1);
  assert.equal(filteredRoles.json.data[0].code, 'user-manager');
  expectErr(await api('GET', '/api/v1/roles?sort=isSystem', { token: T.au }), 400, 'INVALID_QUERY_PARAMETER');
  expectErr(await api('GET', '/api/v1/roles?limit=500', { token: T.au }), 400, 'INVALID_QUERY_PARAMETER');
});

test('POST /roles: 201+Location, validation, trùng code, permission không tồn tại, isSystem bị chặn', async () => {
  const r = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'reporter', name: 'Reporter', description: 'Xem báo cáo', permissions: ['users:read', 'users:read', 'roles:read'] } });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.headers.get('location'), `/api/v1/roles/${r.json.id}`);
  assert.equal(r.json.isSystem, false);
  assert.deepEqual(r.json.permissions, ['users:read', 'roles:read']);
  expectErr(await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'reporter', name: 'Reporter 2' } }), 409, 'ROLE_CODE_EXISTS');
  expectErr(await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'Bad Code', name: 'Bad' } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'ab', name: 'Bad' } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'no-name' } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'sys-try', name: 'Sys Try', isSystem: true } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'bad-perm', name: 'Bad Perm', permissions: ['users:fly'] } }), 400, 'PERMISSION_NOT_FOUND');
  expectErr(await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'bad-type', name: 'Bad Type', permissions: 'users:read' } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('POST', '/api/v1/roles', { token: T.um, body: { code: 'um-try', name: 'UM Try' } }), 403, 'FORBIDDEN');
  const stored = await mongoose.connection.collection('roles').findOne({ code: 'sys-try' });
  assert.equal(stored, null);
});

test('GET/PATCH /roles/:id: chỉ name & description; 404', async () => {
  const roles = (await api('GET', '/api/v1/roles?limit=100', { token: T.sa })).json.data;
  const reporter = roles.find((x) => x.code === 'reporter');
  const g = await api('GET', `/api/v1/roles/${reporter.id}`, { token: T.au });
  assert.equal(g.status, 200);
  assert.equal(g.json.code, 'reporter');
  const p = await api('PATCH', `/api/v1/roles/${reporter.id}`, { token: T.sa, body: { name: 'Reporter VN', description: null } });
  assert.equal(p.status, 200, p.text);
  assert.equal(p.json.name, 'Reporter VN');
  assert.equal(p.json.description, null);
  for (const body of [{ code: 'hacked' }, { permissions: [] }, { isSystem: true }]) {
    expectErr(await api('PATCH', `/api/v1/roles/${reporter.id}`, { token: T.sa, body }), 400, 'FIELD_NOT_ALLOWED');
  }
  expectErr(await api('PATCH', `/api/v1/roles/${reporter.id}`, { token: T.sa, body: { name: 'x' } }), 400, 'VALIDATION_ERROR');
  expectErr(await api('PATCH', '/api/v1/roles/507f1f77bcf86cd799439011', { token: T.sa, body: { name: 'Nothing' } }), 404, 'ROLE_NOT_FOUND');
  expectErr(await api('GET', '/api/v1/roles/bad-id', { token: T.sa }), 404, 'ROLE_NOT_FOUND');
  expectErr(await api('PATCH', `/api/v1/roles/${reporter.id}`, { token: T.um, body: { name: 'Nope Nope' } }), 403, 'FORBIDDEN');
  assert.equal((await api('GET', `/api/v1/roles/${reporter.id}`, { token: T.au })).json.code, 'reporter'); // code không đổi
});

test('GET/PUT /roles/:id/permissions: trả Permission objects, thay toàn bộ, system role bị bảo vệ', async () => {
  const sa = await api('GET', `/api/v1/roles/${R['super-admin']}/permissions`, { token: T.au });
  assert.equal(sa.json.meta.totalItems, 10);
  assert.ok(sa.json.data[0].code && sa.json.data[0].resource && sa.json.data[0].action && sa.json.data[0].id);

  const c = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'editable', name: 'Editable', permissions: ['users:read'] } });
  const put = await api('PUT', `/api/v1/roles/${c.json.id}/permissions`, { token: T.sa, body: { permissions: ['roles:read', 'permissions:read'] } });
  assert.equal(put.status, 200, put.text);
  assert.deepEqual(put.json.permissions, ['roles:read', 'permissions:read']); // thay thế hoàn toàn
  assert.equal((await api('PUT', `/api/v1/roles/${c.json.id}/permissions`, { token: T.sa, body: { permissions: [] } })).json.permissions.length, 0);

  expectErr(await api('PUT', `/api/v1/roles/${c.json.id}/permissions`, { token: T.sa, body: { permissions: ['x:y'] } }), 400, 'PERMISSION_NOT_FOUND');
  expectErr(await api('PUT', `/api/v1/roles/${c.json.id}/permissions`, { token: T.sa, body: {} }), 400, 'VALIDATION_ERROR');
  expectErr(await api('PUT', `/api/v1/roles/${c.json.id}/permissions`, { token: T.um, body: { permissions: [] } }), 403, 'FORBIDDEN');
  expectErr(await api('PUT', '/api/v1/roles/507f1f77bcf86cd799439011/permissions', { token: T.sa, body: { permissions: [] } }), 404, 'ROLE_NOT_FOUND');
  for (const code of ['super-admin', 'member']) {
    expectErr(await api('PUT', `/api/v1/roles/${R[code]}/permissions`, { token: T.sa, body: { permissions: ['users:read'] } }), 409, 'SYSTEM_ROLE_PROTECTED');
  }
  assert.equal((await api('GET', `/api/v1/roles/${R['super-admin']}/permissions`, { token: T.au })).json.meta.totalItems, 10);
});

test('Privilege escalation khi sửa permissions của role (cả quyền thêm lẫn bớt)', async () => {
  const editorRole = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'role-editor', name: 'Role Editor', permissions: ['roles:read', 'roles:create', 'roles:update'] } });
  assert.equal(editorRole.status, 201);
  await newUser(T.sa, 'editor@example.com', ['role-editor']);
  const te = await login('editor@example.com', GOOD_PW);

  const target = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'target-role', name: 'Target Role', permissions: ['users:delete', 'roles:read'] } });
  const url = `/api/v1/roles/${target.json.id}/permissions`;
  // thêm quyền không có (users:update)
  expectErr(await api('PUT', url, { token: te, body: { permissions: ['users:delete', 'roles:read', 'users:update'] } }), 403, 'PRIVILEGE_ESCALATION');
  // bớt quyền không có (users:delete)
  expectErr(await api('PUT', url, { token: te, body: { permissions: ['roles:read'] } }), 403, 'PRIVILEGE_ESCALATION');
  // không đổi quyền nào mình thiếu: được phép (thêm/bớt roles:read là quyền editor có)
  const ok = await api('PUT', url, { token: te, body: { permissions: ['users:delete'] } });
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual((await api('GET', `/api/v1/roles/${target.json.id}`, { token: T.sa })).json.permissions, ['users:delete']);
  // tạo role với quyền mình không có
  expectErr(await api('POST', '/api/v1/roles', { token: te, body: { code: 'esc-role', name: 'Esc Role', permissions: ['users:delete'] } }), 403, 'PRIVILEGE_ESCALATION');
  assert.equal((await api('POST', '/api/v1/roles', { token: te, body: { code: 'ok-role', name: 'Ok Role', permissions: ['roles:read'] } })).status, 201);
});

test('DELETE /roles/:id: system role 409, role đang dùng 409, role rảnh 204', async () => {
  expectErr(await api('DELETE', `/api/v1/roles/${R.member}`, { token: T.sa }), 409, 'SYSTEM_ROLE_PROTECTED');
  expectErr(await api('DELETE', `/api/v1/roles/${R['super-admin']}`, { token: T.sa }), 409, 'SYSTEM_ROLE_PROTECTED');
  expectErr(await api('DELETE', '/api/v1/roles/507f1f77bcf86cd799439011', { token: T.sa }), 404, 'ROLE_NOT_FOUND');
  expectErr(await api('DELETE', `/api/v1/roles/${R.auditor}`, { token: T.um }), 403, 'FORBIDDEN');

  const c = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'temp-role', name: 'Temp Role' } });
  const uid = await newUser(T.sa, 'temp-holder@example.com', ['temp-role']);
  expectErr(await api('DELETE', `/api/v1/roles/${c.json.id}`, { token: T.sa }), 409, 'ROLE_IN_USE');
  // user bị khóa vẫn tính là đang dùng
  await api('PATCH', `/api/v1/users/${uid}`, { token: T.sa, body: { status: 'locked' } });
  expectErr(await api('DELETE', `/api/v1/roles/${c.json.id}`, { token: T.sa }), 409, 'ROLE_IN_USE');
  // user đã xóa mềm không còn tính
  await api('DELETE', `/api/v1/users/${uid}`, { token: T.sa });
  const del = await api('DELETE', `/api/v1/roles/${c.json.id}`, { token: T.sa });
  assert.equal(del.status, 204);
  assert.equal(del.text, '');
  expectErr(await api('GET', `/api/v1/roles/${c.json.id}`, { token: T.sa }), 404, 'ROLE_NOT_FOUND');
  const raw = await mongoose.connection.collection('users').findOne({ email: 'temp-holder@example.com' });
  assert.equal(raw.roles.length, 0); // tham chiếu treo đã được dọn
});

// ================================================================= PERMISSIONS
test('GET /permissions: lọc resource, sắp xếp, meta, validate', async () => {
  const all = await api('GET', '/api/v1/permissions', { token: T.au });
  assert.equal(all.status, 200);
  assert.equal(all.json.data.length, 10);
  assert.deepEqual(all.json.meta, { page: 1, limit: 100, totalItems: 10, totalPages: 1 });
  const users = await api('GET', '/api/v1/permissions?resource=users', { token: T.au });
  assert.deepEqual(users.json.data.map((p) => p.code), ['users:create', 'users:delete', 'users:read', 'users:update']);
  const desc = await api('GET', '/api/v1/permissions?sort=-code', { token: T.au });
  const codes = desc.json.data.map((p) => p.code);
  assert.deepEqual(codes, [...codes].sort().reverse());
  assert.equal((await api('GET', '/api/v1/permissions?resource=nothing', { token: T.au })).json.data.length, 0);
  assert.equal((await api('GET', '/api/v1/permissions?limit=3&page=2', { token: T.au })).json.data.length, 3);
  expectErr(await api('GET', '/api/v1/permissions?sort=action', { token: T.au }), 400, 'INVALID_QUERY_PARAMETER');
  expectErr(await api('GET', '/api/v1/permissions', { token: T.mem }), 403, 'FORBIDDEN');
});

// ====================================================== SUPER-ADMIN CUỐI CÙNG
test('LAST_SUPER_ADMIN: tuần tự và đồng thời (không dùng transaction)', async () => {
  // 1) Chỉ còn 1 super-admin (sa): không ai khóa/xóa/gỡ role được
  const full = ['users:read', 'users:create', 'users:update', 'users:delete', 'roles:read', 'roles:create', 'roles:update', 'roles:delete', 'roles:assign', 'permissions:read'];
  const clone = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'clone-admin', name: 'Clone Admin', permissions: full } });
  assert.equal(clone.status, 201);
  await newUser(T.sa, 'x@example.com', ['clone-admin']);
  await newUser(T.sa, 'y@example.com', ['clone-admin']);
  const sa2 = await newUser(T.sa, 'sa2@example.com', ['super-admin']);
  const tx = await login('x@example.com', GOOD_PW);
  const ty = await login('y@example.com', GOOD_PW);

  // hai super-admin (sa, sa2): khóa đồng thời mỗi người bởi một actor khác nhau -> đúng 1 thành công
  const [a, b] = await Promise.all([
    api('PATCH', `/api/v1/users/${U.sa}`, { token: tx, body: { status: 'locked' } }),
    api('PATCH', `/api/v1/users/${sa2}`, { token: ty, body: { status: 'locked' } }),
  ]);
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, [200, 409], `kết quả: ${a.status} ${a.text} | ${b.status} ${b.text}`);
  expectErr(a.status === 409 ? a : b, 409, 'LAST_SUPER_ADMIN');
  const survivor = a.status === 200 ? sa2 : U.sa;
  const active = await mongoose.connection.collection('users').countDocuments({ status: 'active', roles: new mongoose.Types.ObjectId(R['super-admin']) });
  assert.equal(active, 1);

  // 2) tuần tự trên người còn lại
  expectErr(await api('PATCH', `/api/v1/users/${survivor}`, { token: tx, body: { status: 'locked' } }), 409, 'LAST_SUPER_ADMIN');
  expectErr(await api('DELETE', `/api/v1/users/${survivor}`, { token: tx }), 409, 'LAST_SUPER_ADMIN');
  expectErr(await api('DELETE', `/api/v1/users/${survivor}/roles/${R['super-admin']}`, { token: tx }), 409, 'LAST_SUPER_ADMIN');
  expectErr(await api('DELETE', `/api/v1/users/${survivor}/roles/${R['super-admin']}`, { token: ty }), 409, 'LAST_SUPER_ADMIN');
  assert.equal((await api('GET', `/api/v1/users/${survivor}`, { token: tx })).json.status, 'active');

  // 3) mở khóa người kia -> lại có 2 super-admin -> khóa/gỡ được 1 người
  const other = survivor === sa2 ? U.sa : sa2;
  assert.equal((await api('PATCH', `/api/v1/users/${other}`, { token: tx, body: { status: 'active' } })).status, 200);
  assert.equal((await api('DELETE', `/api/v1/users/${other}/roles/${R['super-admin']}`, { token: tx })).status, 204);
  expectErr(await api('DELETE', `/api/v1/users/${survivor}`, { token: tx }), 409, 'LAST_SUPER_ADMIN'); // lại chỉ còn 1
  if (other === U.sa) {
    assert.equal((await api('PUT', `/api/v1/users/${U.sa}/roles/${R['super-admin']}`, { token: tx })).status, 204);
  }
});

test('withSuperAdminLock: loại trừ lẫn nhau (không có 2 vùng găng chạy cùng lúc, không mất cập nhật)', async () => {
  const { withSuperAdminLock } = require('../utils/rbac');
  let inside = 0;
  let maxInside = 0;
  let counter = 0;
  await Promise.all(Array.from({ length: 25 }, () => withSuperAdminLock(async () => {
    inside += 1;
    maxInside = Math.max(maxInside, inside);
    const read = counter;
    await new Promise((r) => setTimeout(r, 2));
    counter = read + 1;
    inside -= 1;
  })));
  assert.equal(maxInside, 1);
  assert.equal(counter, 25);
  // lock được giải phóng sau khi dùng, kể cả khi fn ném lỗi
  await assert.rejects(withSuperAdminLock(async () => { throw new Error('boom'); }), /boom/);
  assert.equal(await mongoose.connection.collection('locks').countDocuments({ _id: 'super-admin-guard' }), 0);
});

test('Mở rộng: refresh token, logout phía server, rate limit 429, PATCH /me, PUT /me/password', async () => {
  const uid = await newUser(T.sa, 'extuser@example.com', ['auditor']);
  const loginRes = await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email: 'extuser@example.com', password: GOOD_PW } });
  assert.equal(loginRes.status, 200);
  const rt1 = loginRes.json.refreshToken;
  assert.ok(rt1);

  // Refresh token rotation
  const refRes = await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'refresh_token', refreshToken: rt1 } });
  assert.equal(refRes.status, 200);
  assert.ok(refRes.json.accessToken);
  assert.notEqual(refRes.json.refreshToken, rt1);
  // Old refresh token is revoked
  expectErr(await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'refresh_token', refreshToken: rt1 } }), 401, 'INVALID_TOKEN');

  // PATCH /me & PUT /me/password
  const tok = refRes.json.accessToken;
  const patchMe = await api('PATCH', '/api/v1/me', { token: tok, body: { fullName: 'Updated Self', phone: '+84909998877' } });
  assert.equal(patchMe.status, 200);
  assert.equal(patchMe.json.fullName, 'Updated Self');
  expectErr(await api('PATCH', '/api/v1/me', { token: tok, body: { status: 'locked' } }), 400, 'FIELD_NOT_ALLOWED');

  const chgPw = await api('PUT', '/api/v1/me/password', { token: tok, body: { currentPassword: GOOD_PW, newPassword: 'NewPass@2026' } });
  assert.equal(chgPw.status, 204);
  // Refresh token revoked after password change
  expectErr(await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'refresh_token', refreshToken: refRes.json.refreshToken } }), 401, 'INVALID_TOKEN');

  // Re-login with new password & server-side logout
  const login2 = await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email: 'extuser@example.com', password: 'NewPass@2026' } });
  assert.equal(login2.status, 200);
  const out = await api('POST', '/api/v1/auth/logout', { token: login2.json.accessToken, body: { refreshToken: login2.json.refreshToken } });
  assert.equal(out.status, 204);
  expectErr(await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'refresh_token', refreshToken: login2.json.refreshToken } }), 401, 'INVALID_TOKEN');

  // Rate limit 429 after 5 failed logins
  for (let i = 0; i < 5; i += 1) {
    expectErr(await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email: 'ratelimit@example.com', password: 'Wrong@123' } }), 401, 'INVALID_CREDENTIALS');
  }
  const limited = await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email: 'ratelimit@example.com', password: 'Wrong@123' } });
  assert.equal(limited.status, 429);
  assert.equal(limited.json.error.code, 'TOO_MANY_REQUESTS');
  assert.ok(uid);
});

test('Mở rộng: GET /users/:id/permissions, GET /roles/:id/users, ETag 304, GET /audit-logs', async () => {
  const up = await api('GET', `/api/v1/users/${U.um}/permissions`, { token: T.au });
  assert.equal(up.status, 200);
  assert.ok(up.json.data.some((p) => p.code === 'users:create' && p.sources.some((s) => s.code === 'user-manager')));

  const ru = await api('GET', `/api/v1/roles/${R.auditor}/users`, { token: T.au });
  assert.equal(ru.status, 200);
  assert.ok(ru.json.data.some((u) => u.email === 'auditor@example.com'));

  // ETag / 304 Not Modified on GET /permissions
  const p1 = await fetch(base + '/api/v1/permissions', { headers: { Authorization: `Bearer ${T.au}` } });
  assert.equal(p1.status, 200);
  const etag = p1.headers.get('etag');
  assert.ok(etag);
  const p2 = await fetch(base + '/api/v1/permissions', { headers: { Authorization: `Bearer ${T.au}`, 'If-None-Match': etag } });
  assert.equal(p2.status, 304);

  // Audit logs
  const logs = await api('GET', '/api/v1/audit-logs?limit=10', { token: T.sa });
  assert.equal(logs.status, 200);
  assert.ok(logs.json.data.length > 0);
});
