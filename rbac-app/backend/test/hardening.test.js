'use strict';

/**
 * Test Sprint 2 (hardening): khóa super-admin, đồng bộ xóa/gán Role, đa process, contract.
 * Chạy: MONGODB_URI_TEST=mongodb://127.0.0.1:27017 npm test
 * Dùng database ngẫu nhiên và xóa sau khi chạy. Chạy được trên MongoDB standalone (>= 4.2).
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const BACKEND = path.join(__dirname, '..');
const BASE_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017';
const DB = `rbac_hard_${crypto.randomBytes(4).toString('hex')}`;
const PW = { sa: 'Admin@12345', um: 'Manager@123', au: 'Auditor@123', mem: 'Member@1234' };
const GOOD_PW = 'Passw0rd!x';

process.env.MONGODB_URI = `${BASE_URI.replace(/\/$/, '')}/${DB}`;
process.env.JWT_SECRET = 'test-secret-'.padEnd(40, 'y');
process.env.ACCESS_TOKEN_TTL = '3600';
process.env.CORS_ORIGINS = 'http://localhost:5500';

const mongoose = require('mongoose');
const User = require('../models/User');
const Role = require('../models/Role');
const rbac = require('../utils/rbac');
const { createApp } = require('../server');

let server;
let base;
const T = {};
const R = {};
const children = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const locks = () => mongoose.connection.collection('locks');

async function apiAt(origin, method, url, { token, body, raw } = {}) {
  const res = await fetch(origin + url, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, json: text ? JSON.parse(text) : null };
}
const api = (method, url, opts) => apiAt(base, method, url, opts);
const errCode = (r) => r.json && r.json.error && r.json.error.code;
const expectErr = (r, status, code) => {
  assert.equal(r.status, status, `status ${r.status}: ${r.text}`);
  assert.equal(errCode(r), code, r.text);
  assert.ok(Array.isArray(r.json.error.details));
  assert.ok(typeof r.json.error.message === 'string');
};
const login = async (email, password) =>
  (await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email, password } })).json.accessToken;

async function createUser(email, roleCodes = []) {
  const r = await api('POST', '/api/v1/users', {
    token: T.sa,
    body: { email, fullName: `Test ${email.split('@')[0]}`, password: GOOD_PW, ...(roleCodes.length ? { roleIds: roleCodes.map((c) => R[c]) } : {}) },
  });
  assert.equal(r.status, 201, r.text);
  return r.json.id;
}

// Role không phải system, chứa mọi permission => actor "ops" có thể khóa/xóa/gỡ role của super-admin
// mà bản thân không phải super-admin (không bị tính vào số super-admin).
const SA_EMAILS = ['20235410@sis.hust.edu.vn'];
const resetSuperAdmins = async () => {
  await User.updateMany({ email: { $in: SA_EMAILS } }, { $set: { status: 'active' }, $addToSet: { roles: new mongoose.Types.ObjectId(R['super-admin']) } });
};
const activeSuperAdmins = () => User.countDocuments({ status: 'active', roles: new mongoose.Types.ObjectId(R['super-admin']) });

async function orphanRefs() {
  const ids = new Set((await Role.find().select('_id').lean()).map((r) => String(r._id)));
  const users = await User.find({ 'roles.0': { $exists: true } }).select('email roles').lean();
  const bad = [];
  for (const u of users) for (const rid of u.roles) if (!ids.has(String(rid))) bad.push(`${u.email}:${rid}`);
  return bad;
}

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

async function spawnServer() {
  const port = await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: BACKEND,
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  children.push(child);
  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i += 1) {
    try { const r = await fetch(`${origin}/api/v1/me`); if (r.status === 401) return origin; } catch (_) { /* chưa sẵn sàng */ }
    await sleep(100);
  }
  throw new Error('server con không khởi động được');
}

before(async () => {
  execFileSync('node', [path.join(BACKEND, 'seed.js')], {
    env: { ...process.env, SEED_SUPER_ADMIN_PASSWORD: PW.sa, SEED_USER_MANAGER_PASSWORD: PW.um, SEED_AUDITOR_PASSWORD: PW.au, SEED_MEMBER_PASSWORD: PW.mem },
    stdio: 'pipe',
  });
  await mongoose.connect(process.env.MONGODB_URI);
  await new Promise((resolve) => { server = createApp().listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  T.sa = await login('20235410@sis.hust.edu.vn', PW.sa);
  const roles = await api('GET', '/api/v1/roles?limit=100', { token: T.sa });
  for (const r of roles.json.data) R[r.code] = r.id;
});

after(async () => {
  for (const c of children) c.kill('SIGKILL');
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
});

// ============================================================ Task 0: .env.example
test('Task 0: .env.example chỉ có placeholder, không có credential/secret, tên biến khớp seed.js/server.js', () => {
  const text = fs.readFileSync(path.join(BACKEND, '.env.example'), 'utf8');
  assert.ok(!/mongodb(\+srv)?:\/\/(?!<)[^\s:@/]+:[^\s@]+@/.test(text), 'không được chứa URI kèm user:password thật');
  assert.ok(!/[0-9a-f]{32,}/i.test(text), 'không được chứa chuỗi hex dài (giống secret)');

  const entries = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) entries.set(m[1], m[2]);
  }
  for (const key of ['MONGODB_URI', 'JWT_SECRET', 'SEED_SUPER_ADMIN_PASSWORD', 'SEED_USER_MANAGER_PASSWORD', 'SEED_AUDITOR_PASSWORD', 'SEED_MEMBER_PASSWORD']) {
    assert.match(entries.get(key) || '', /^<.+>$/, `${key} phải là placeholder <...>`);
  }

  const seedSrc = fs.readFileSync(path.join(BACKEND, 'seed.js'), 'utf8');
  const seedVars = [...seedSrc.matchAll(/env:\s*'([A-Z0-9_]+)'/g)].map((m) => m[1]);
  assert.ok(seedVars.length >= 4);
  for (const v of seedVars) assert.ok(entries.has(v), `.env.example thiếu biến ${v} mà seed.js dùng`);

  const serverSrc = fs.readFileSync(path.join(BACKEND, 'server.js'), 'utf8');
  const required = JSON.parse(/REQUIRED_ENV = (\[.*?\]);/.exec(serverSrc)[1].replace(/'/g, '"'));
  for (const v of required) assert.ok(entries.has(v), `.env.example thiếu biến ${v} mà server.js yêu cầu`);
  for (const v of ['PORT', 'CORS_ORIGINS']) assert.ok(entries.has(v), `.env.example thiếu ${v}`);

});

test('Task 0: .env không bị track; server từ chối khởi động với placeholder', () => {
  let tracked = true;
  try { execFileSync('git', ['ls-files', '--error-unmatch', '.env'], { cwd: BACKEND, stdio: 'pipe' }); } catch (_) { tracked = false; }
  assert.equal(tracked, false, '.env không được nằm trong git');

  const res = require('node:child_process').spawnSync(process.execPath, ['server.js'], {
    cwd: BACKEND,
    env: { ...process.env, JWT_SECRET: '<generate-your-own-random-secret>' },
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.notEqual(res.status, 0);
  assert.match(res.stderr + res.stdout, /placeholder/);
});

// ============================================================ Task 3: contract
test('Task 3: mã lỗi 401 theo contract (UNAUTHENTICATED / INVALID_TOKEN / TOKEN_EXPIRED)', async () => {
  expectErr(await api('GET', '/api/v1/users'), 401, 'UNAUTHENTICATED');
  expectErr(await api('GET', '/api/v1/me', { token: undefined }), 401, 'UNAUTHENTICATED');
  expectErr(await api('GET', '/api/v1/users', { token: 'garbage.token.value' }), 401, 'INVALID_TOKEN');

  const me = await api('GET', '/api/v1/me', { token: T.sa });
  const sub = me.json.id;
  const expired = jwt.sign({ sub }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: -30 });
  expectErr(await api('GET', '/api/v1/users', { token: expired }), 401, 'TOKEN_EXPIRED');

  const wrongSecret = jwt.sign({ sub }, 'another-secret-another-secret-another', { algorithm: 'HS256', expiresIn: 60 });
  expectErr(await api('GET', '/api/v1/users', { token: wrongSecret }), 401, 'INVALID_TOKEN');
  const badSub = jwt.sign({ sub: 'not-an-object-id' }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: 60 });
  expectErr(await api('GET', '/api/v1/users', { token: badSub }), 401, 'INVALID_TOKEN');
  const ghost = jwt.sign({ sub: '507f1f77bcf86cd799439011' }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: 60 });
  expectErr(await api('GET', '/api/v1/users', { token: ghost }), 401, 'INVALID_TOKEN');
  // 403 vẫn giữ nguyên ý nghĩa
  const memId = await createUser('c401-member@example.com');
  const memTok = await login('c401-member@example.com', GOOD_PW);
  expectErr(await api('GET', '/api/v1/users', { token: memTok }), 403, 'FORBIDDEN');
  assert.ok(memId);
});

test('Task 3: JSON sai cú pháp -> 400 MALFORMED_JSON; endpoint không tồn tại -> 404 ENDPOINT_NOT_FOUND', async () => {
  const r1 = await api('POST', '/api/v1/auth/tokens', { raw: '{"email": ' });
  expectErr(r1, 400, 'MALFORMED_JSON');
  const r2 = await api('POST', '/api/v1/users', { token: T.sa, raw: '{bad json' });
  expectErr(r2, 400, 'MALFORMED_JSON');
  expectErr(await api('GET', '/api/v1/khong-ton-tai', { token: T.sa }), 404, 'ENDPOINT_NOT_FOUND');
  expectErr(await api('POST', '/nope'), 404, 'ENDPOINT_NOT_FOUND');
  // 404 nghiệp vụ không bị ảnh hưởng
  expectErr(await api('GET', '/api/v1/users/507f1f77bcf86cd799439011', { token: T.sa }), 404, 'USER_NOT_FOUND');
});

test('Task 3: grantType bắt buộc và phải là "password"', async () => {
  const body = { email: '20235410@sis.hust.edu.vn', password: PW.sa };
  const missing = await api('POST', '/api/v1/auth/tokens', { body });
  expectErr(missing, 400, 'VALIDATION_ERROR');
  assert.ok(missing.json.error.details.some((d) => d.field === 'grantType' && d.issue === 'REQUIRED'));
  const wrong = await api('POST', '/api/v1/auth/tokens', { body: { ...body, grantType: 'refresh_token' } });
  expectErr(wrong, 400, 'VALIDATION_ERROR');
  assert.ok(wrong.json.error.details.some((d) => d.field === 'grantType' && d.issue === 'INVALID_VALUE'));
  const ok = await api('POST', '/api/v1/auth/tokens', { body: { ...body, grantType: 'password' } });
  assert.equal(ok.status, 200);
  assert.deepEqual(Object.keys(ok.json).sort(), ['accessToken', 'expiresIn', 'tokenType']);
  expectErr(await api('POST', '/api/v1/auth/tokens', { body: { ...body, grantType: 'password', password: 'Wrong@1234' } }), 401, 'INVALID_CREDENTIALS');
});

test('Task 3: GET /roles hỗ trợ q và sort (mặc định name), validate tham số', async () => {
  const all = await api('GET', '/api/v1/roles?limit=100', { token: T.sa });
  assert.equal(all.status, 200);
  const names = all.json.data.map((r) => r.name);
  assert.deepEqual(names, [...names].sort(), 'mặc định sắp xếp theo name tăng dần');
  assert.equal(all.json.data[0]._id, undefined);

  const desc = (await api('GET', '/api/v1/roles?sort=-name&limit=100', { token: T.sa })).json.data.map((r) => r.name);
  assert.deepEqual(desc, [...names].reverse());
  const byCode = (await api('GET', '/api/v1/roles?sort=code&limit=100', { token: T.sa })).json.data.map((r) => r.code);
  assert.deepEqual(byCode, [...byCode].sort());
  assert.equal((await api('GET', '/api/v1/roles?sort=createdAt', { token: T.sa })).status, 200);

  const q = await api('GET', '/api/v1/roles?q=AUDIT', { token: T.sa });
  assert.equal(q.status, 200);
  assert.deepEqual(q.json.data.map((r) => r.code), ['auditor']);
  assert.equal(q.json.meta.totalItems, 1);
  assert.equal(q.json.data[0].userCount, 1); // user auditor đã seed
  const byName = await api('GET', `/api/v1/roles?q=${encodeURIComponent('Thành')}`, { token: T.sa });
  assert.deepEqual(byName.json.data.map((r) => r.code), ['member']); // tìm theo name
  const byCodePart = await api('GET', '/api/v1/roles?q=user-man', { token: T.sa });
  assert.deepEqual(byCodePart.json.data.map((r) => r.code), ['user-manager']); // tìm theo code
  // ký tự regex bị escape, không gây lỗi/khớp tất cả
  const rx = await api('GET', '/api/v1/roles?q=.*', { token: T.sa });
  assert.equal(rx.status, 200);
  assert.equal(rx.json.meta.totalItems, 0);

  expectErr(await api('GET', '/api/v1/roles?q=a', { token: T.sa }), 400, 'INVALID_QUERY_PARAMETER');
  expectErr(await api('GET', '/api/v1/roles?sort=isSystem', { token: T.sa }), 400, 'INVALID_QUERY_PARAMETER');
  expectErr(await api('GET', '/api/v1/roles?sort=bogus', { token: T.sa }), 400, 'INVALID_QUERY_PARAMETER');
  // Query kiểu NoSQL-operator: parser "simple" của Express 5 không tạo object lồng, nên chỉ là key lạ bị bỏ qua
  // (không thể trở thành toán tử Mongo) -> kết quả y hệt không lọc.
  const inj = await api('GET', '/api/v1/roles?q[$ne]=x&limit=100', { token: T.sa });
  assert.equal(inj.status, 200);
  assert.equal(inj.json.meta.totalItems, all.json.meta.totalItems);
  // phân trang cùng với q
  const paged = await api('GET', '/api/v1/roles?q=er&limit=1&page=2&sort=code', { token: T.sa });
  assert.equal(paged.status, 200);
  assert.equal(paged.json.meta.limit, 1);
  assert.equal(paged.json.data.length, 1);
});

// ============================================================ Task 1: khóa (đơn vị)
test('Task 1: lease hết hạn bị thu hồi theo giờ DB; chủ cũ bị fencing, release không xóa khóa của chủ mới', async () => {
  await locks().deleteMany({});
  const state = {};
  const a = rbac.withSuperAdminLock(async (lock) => {
    state.aOwner = lock.owner;
    await sleep(700); // dài hơn TTL (không heartbeat) => khóa bị thu hồi
    state.aHeldAfter = await lock.isHeld();
    state.aFence = await lock.assertHeld().then(() => 'ok', (e) => e.code);
    return 'A';
  }, { ttlMs: 250, heartbeatMs: 0 });
  await sleep(60);
  const b = rbac.withSuperAdminLock(async (lock) => {
    state.bOwner = lock.owner;
    state.bStart = Date.now();
    await sleep(900);
    state.bDoc = await locks().findOne({ _id: 'super-admin-guard' });
    return 'B';
  }, { ttlMs: 5000, heartbeatMs: 0, waitMs: 3000 });
  assert.equal(await a, 'A');
  assert.equal(await b, 'B');
  assert.equal(state.aHeldAfter, false, 'A phải biết mình đã mất khóa');
  assert.equal(state.aFence, 'SERVICE_BUSY', 'assertHeld của A phải bị từ chối');
  assert.equal(state.bDoc.owner, state.bOwner, 'release của A không được xóa khóa của B');
  assert.notEqual(state.aOwner, state.bOwner);
  assert.equal(await locks().countDocuments({ _id: 'super-admin-guard' }), 0, 'B release sạch');
});

test('Task 1: heartbeat giữ khóa khi critical section dài hơn TTL, không có chồng lấn', async () => {
  await locks().deleteMany({});
  let inside = 0; let max = 0;
  const section = async () => { inside += 1; max = Math.max(max, inside); };
  const a = rbac.withSuperAdminLock(async (lock) => {
    await section();
    await sleep(1000); // > 3 lần TTL
    await lock.assertHeld();
    inside -= 1;
    return 'A';
  }, { ttlMs: 300, heartbeatMs: 100 });
  await sleep(80);
  const contender = await rbac.withSuperAdminLock(async () => { await section(); inside -= 1; }, { ttlMs: 300, waitMs: 500 }).then(() => 'got', (e) => e.code);
  assert.equal(contender, 'SERVICE_BUSY', 'bên tranh chấp không được lấy khóa khi heartbeat còn chạy');
  assert.equal(await a, 'A');
  assert.equal(max, 1);
  await rbac.withSuperAdminLock(async () => 'C', { ttlMs: 300 }); // sau khi A xong thì lấy được
});

test('Task 1: process chết trong critical section -> khóa mồ côi tự hết hạn, người sau lấy được', async () => {
  await locks().deleteMany({});
  await locks().insertOne({ _id: 'super-admin-guard', owner: 'dead-process', expiresAt: new Date(Date.now() + 500) });
  const t0 = Date.now();
  const res = await rbac.withSuperAdminLock(async () => 'alive', { ttlMs: 2000, waitMs: 4000 });
  const waited = Date.now() - t0;
  assert.equal(res, 'alive');
  assert.ok(waited >= 300 && waited < 3000, `đợi ${waited}ms`);
  // khóa định dạng cũ (baseline: không có acquiredAt) đã hết hạn -> lấy ngay
  await locks().insertOne({ _id: 'super-admin-guard', owner: 'old', expiresAt: new Date(Date.now() - 60000) });
  assert.equal(await rbac.withSuperAdminLock(async () => 'legacy-ok', { ttlMs: 2000, waitMs: 500 }), 'legacy-ok');
});

test('Task 1 (M-1): lệch đồng hồ của app không làm khóa còn hạn bị thu hồi', async () => {
  await locks().deleteMany({});
  const RealDate = Date;
  const skew = 3600 * 1000;
  const holder = rbac.withSuperAdminLock(async () => {
    global.Date = class extends RealDate {
      constructor(...args) { if (args.length) super(...args); else super(RealDate.now() + skew); }
      static now() { return RealDate.now() + skew; }
    };
    try {
      return await rbac.withSuperAdminLock(async () => 'STOLEN', { waitMs: 300 }).then((v) => v, (e) => e.code);
    } finally {
      global.Date = RealDate;
    }
  }, { ttlMs: 10000 });
  assert.equal(await holder, 'SERVICE_BUSY', 'bên có đồng hồ nhanh 1 giờ không được lấy khóa còn hạn');
});

test('Task 1: lỗi release không che kết quả; khóa không bị kẹt', async () => {
  await locks().deleteMany({});
  const col = locks();
  const original = col.deleteOne;
  col.deleteOne = async () => { throw new Error('mạng chập chờn'); };
  let value;
  try {
    value = await rbac.withSuperAdminLock(async () => 'done', { ttlMs: 300 });
  } finally {
    col.deleteOne = original;
  }
  assert.equal(value, 'done');
  // khóa còn sót, nhưng tự hết hạn sau TTL
  assert.equal(await rbac.withSuperAdminLock(async () => 'next', { ttlMs: 300, waitMs: 2000 }), 'next');
});

test('Task 1: 40 critical section đồng thời không chồng lấn và không mất cập nhật', async () => {
  await locks().deleteMany({});
  let inside = 0; let max = 0; let counter = 0;
  await Promise.all(Array.from({ length: 40 }, () => rbac.withSuperAdminLock(async () => {
    inside += 1; max = Math.max(max, inside);
    const v = counter; await sleep(2); counter = v + 1;
    inside -= 1;
  }, { waitMs: 20000 })));
  assert.equal(max, 1);
  assert.equal(counter, 40);
});

test('Task 1: chồng lấn do treo > TTL giữa assertHeld và ghi bị phát hiện và hoàn tác (BR-04 giữ nguyên)', async () => {
  await locks().deleteMany({});
  R['super-admin'] = R['super-admin'] || (await Role.findOne({ code: 'super-admin' }))._id.toString();
  const x1Id = await createUser('guard-x1@example.com', ['super-admin']);
  SA_EMAILS.push('guard-x1@example.com');
  const sa = await User.findOne({ email: '20235410@sis.hust.edu.vn' });
  const lockStatus = (id) => () => User.updateOne({ _id: id }, { $set: { status: 'locked' } });
  const restore = (id) => () => User.updateOne({ _id: id, status: 'locked' }, { $set: { status: 'active' } });
  assert.equal(await activeSuperAdmins(), 2);

  // A khóa sa nhưng bị "treo" 700ms ngay trước lệnh ghi (lease 250ms, tắt heartbeat để mô phỏng treo thật).
  const a = rbac.guardedSuperAdminMutation(sa._id, {
    write: async () => { await sleep(700); return lockStatus(sa._id)(); },
    compensate: restore(sa._id),
  }, { ttlMs: 250, heartbeatMs: 0, waitMs: 5000 });
  await sleep(100);
  // B khóa x1: lấy được khóa khi lease của A hết hạn, thấy cả hai còn active nên được phép.
  const b = rbac.guardedSuperAdminMutation(x1Id, {
    write: lockStatus(x1Id),
    compensate: restore(x1Id),
  }, { ttlMs: 5000, heartbeatMs: 0, waitMs: 5000 });

  const [ra, rb] = await Promise.allSettled([a, b]);
  assert.equal(rb.status, 'fulfilled', 'B (không mất khóa) thành công');
  assert.equal(ra.status, 'rejected');
  assert.equal(ra.reason.code, 'LAST_SUPER_ADMIN', 'A bị hoàn tác vì sẽ làm còn 0 super-admin');
  assert.equal(await activeSuperAdmins(), 1, 'luôn còn đúng 1 super-admin active');
  assert.equal((await User.findById(sa._id)).status, 'active');
  assert.equal((await User.findById(x1Id)).status, 'locked');

  // Nếu mất khóa nhưng vẫn còn super-admin khác active thì không hoàn tác thừa.
  await resetSuperAdmins();
  const yId = await createUser('guard-y@example.com', ['super-admin']);
  SA_EMAILS.push('guard-y@example.com');
  const a2 = rbac.guardedSuperAdminMutation(sa._id, {
    write: async () => { await sleep(700); return lockStatus(sa._id)(); },
    compensate: restore(sa._id),
  }, { ttlMs: 250, heartbeatMs: 0, waitMs: 5000 });
  await sleep(100);
  const b2 = rbac.guardedSuperAdminMutation(x1Id, { write: lockStatus(x1Id), compensate: restore(x1Id) }, { ttlMs: 5000, heartbeatMs: 0, waitMs: 5000 });
  const [ra2, rb2] = await Promise.allSettled([a2, b2]);
  assert.equal(ra2.status, 'fulfilled');
  assert.equal(rb2.status, 'fulfilled');
  assert.equal(await activeSuperAdmins(), 1);
  assert.equal((await User.findById(yId)).status, 'active');
  await resetSuperAdmins();
});

// ============================================================ Task 1: route-level, nhiều loại mutation
test('Task 1: khóa/xóa/gỡ role super-admin đồng thời (nhiều user, nhiều vòng) -> luôn còn >= 1 super-admin active', async () => {
  await locks().deleteMany({});
  const perms = (await api('GET', '/api/v1/permissions?limit=100', { token: T.sa })).json.data.map((p) => p.code);
  const created = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'ops-all', name: 'Ops All', permissions: perms } });
  assert.equal(created.status, 201, created.text);
  R['ops-all'] = created.json.id;
  await createUser('ops@example.com', ['ops-all']);
  T.ops = await login('ops@example.com', GOOD_PW);

  const targets = [];
  for (const e of ['rc1@example.com', 'rc2@example.com', 'rc3@example.com']) {
    targets.push(await createUser(e, ['super-admin']));
    SA_EMAILS.push(e);
  }
  assert.equal(targets.length, 3);
  await resetSuperAdmins();
  const all = (await User.find({ email: { $in: SA_EMAILS } }).select('_id').lean()).map((u) => String(u._id));

  let conflicts = 0;
  for (let round = 0; round < 6; round += 1) {
    await resetSuperAdmins();
    assert.equal(await activeSuperAdmins(), all.length);
    const reqs = [];
    for (const id of all) {
      reqs.push(api('PATCH', `/api/v1/users/${id}`, { token: T.ops, body: { status: 'locked' } }));
      reqs.push(api('DELETE', `/api/v1/users/${id}`, { token: T.ops }));
      reqs.push(api('DELETE', `/api/v1/users/${id}/roles/${R['super-admin']}`, { token: T.ops }));
    }
    const results = await Promise.all(reqs);
    for (const r of results) {
      assert.ok([200, 204, 404, 409].includes(r.status), `status lạ ${r.status}: ${r.text}`);
      if (r.status === 404) assert.equal(errCode(r), 'USER_NOT_FOUND'); // user vừa bị xóa bởi request song song
      if (r.status === 409) { assert.equal(errCode(r), 'LAST_SUPER_ADMIN'); conflicts += 1; }
    }
    assert.ok(await activeSuperAdmins() >= 1, `vòng ${round}: mất hết super-admin`);
    assert.equal((await locks().countDocuments({ _id: 'super-admin-guard' })), 0, 'khóa được giải phóng');
  }
  assert.ok(conflicts > 0, 'phải có yêu cầu bị chặn LAST_SUPER_ADMIN');
  await resetSuperAdmins();
});

// ============================================================ Task 2: xóa Role vs gán Role
test('Task 2: giao thức xóa role — mark chặn gán, abort mở lại, finish làm gán trả 404, fencing theo lease', async () => {
  const mk = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'mark-test', name: 'Mark Test', permissions: [] } });
  assert.equal(mk.status, 201);
  const roleId = mk.json.id;
  const uid = await createUser('mark-user@example.com');

  const d1 = await rbac.beginRoleDeletion(roleId);
  assert.ok(d1);
  assert.equal(await rbac.beginRoleDeletion(roleId), null, 'không đánh dấu hai lần');
  expectErr(await api('DELETE', `/api/v1/roles/${roleId}`, { token: T.sa }), 409, 'CONFLICT');
  const view = await api('GET', `/api/v1/roles/${roleId}`, { token: T.sa });
  assert.equal(view.status, 200);
  assert.equal(view.json.deletingUntil, undefined);
  assert.equal(view.json.deletionId, undefined);

  // gán đang chờ khi role bị mark; abort -> gán thành công
  let done = false;
  const assign = rbac.assignRoleRef(uid, roleId).then((r) => { done = true; return r; });
  await sleep(200);
  assert.equal(done, false, 'gán phải chờ khi role đang bị đánh dấu xóa');
  await rbac.abortRoleDeletion(roleId, d1);
  const r1 = await assign;
  assert.equal(r1.matchedCount, 1);
  assert.ok((await User.findById(uid)).roles.map(String).includes(roleId));
  // idempotent
  assert.equal((await rbac.assignRoleRef(uid, roleId)).added, false);
  await api('DELETE', `/api/v1/users/${uid}/roles/${roleId}`, { token: T.sa });

  // mark rồi finish -> gán chờ xong trả ROLE_NOT_FOUND và không để lại tham chiếu
  const d2 = await rbac.beginRoleDeletion(roleId);
  const assign2 = rbac.assignRoleRef(uid, roleId).then(() => 'assigned', (e) => e.code);
  await sleep(150);
  assert.equal(await rbac.finishRoleDeletion(roleId, d2), true);
  assert.equal(await assign2, 'ROLE_NOT_FOUND');
  assert.deepEqual(await orphanRefs(), []);

  // fencing: lease của mark hết hạn -> finish bị từ chối, role còn nguyên; role lại gán được
  const mk2 = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'mark-test2', name: 'Mark Test 2', permissions: [] } });
  const role2 = mk2.json.id;
  const d3 = await rbac.beginRoleDeletion(role2);
  await Role.collection.updateOne({ _id: new mongoose.Types.ObjectId(role2) }, { $set: { deletingUntil: new Date(Date.now() - 1000) } });
  assert.equal(await rbac.finishRoleDeletion(role2, d3), false, 'mark hết hạn thì không được xóa');
  assert.ok(await Role.exists({ _id: role2 }));
  assert.equal((await rbac.assignRoleRef(uid, role2)).matchedCount, 1, 'mark hết hạn không chặn gán');
  assert.ok(await rbac.beginRoleDeletion(role2), 'mark hết hạn có thể được đánh dấu lại');
  await api('DELETE', `/api/v1/users/${uid}/roles/${role2}`, { token: T.sa });
  await Role.collection.updateOne({ _id: new mongoose.Types.ObjectId(role2) }, { $unset: { deletingUntil: '', deletionId: '' } });
  assert.equal((await api('DELETE', `/api/v1/roles/${role2}`, { token: T.sa })).status, 204);
});

test('Task 2: interleaving nguy hiểm (gán kiểm tra trước, xóa đánh dấu+đếm sau, gán ghi sau) được phát hiện và gỡ lại', async () => {
  const mk = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'dekker-role', name: 'Dekker Role', permissions: [] } });
  const roleId = mk.json.id;
  const uid = await createUser('dekker-user@example.com');
  const col = Role.collection;
  const originalAggregate = col.aggregate;
  const hook = { ran: false, deletionId: null };
  // Chèn vào đúng khoảng giữa "gán thấy role ok" và "gán ghi": đây chính là cửa sổ gây tham chiếu mồ côi ở baseline.
  col.aggregate = function patched(...args) {
    const cursor = originalAggregate.apply(this, args);
    const realToArray = cursor.toArray.bind(cursor);
    cursor.toArray = async () => {
      const rows = await realToArray();
      if (!hook.ran) {
        hook.ran = true;
        col.aggregate = originalAggregate;
        hook.deletionId = await rbac.beginRoleDeletion(roleId); // xóa: MARK
        const inUse = await User.countDocuments({ roles: roleId, status: { $in: ['active', 'locked'] } }); // xóa: COUNT = 0
        assert.equal(inUse, 0);
      }
      return rows;
    };
    return cursor;
  };
  let outcome = 'pending';
  const assign = rbac.assignRoleRef(uid, roleId).then(() => { outcome = 'assigned'; }, (e) => { outcome = e.code; });
  for (let i = 0; i < 50 && !hook.ran; i += 1) await sleep(20);
  assert.ok(hook.deletionId, 'hook phải chạy');
  await sleep(250);
  assert.equal(outcome, 'pending', 'gán phải đang chờ, không được báo thành công');
  assert.ok(!(await User.findById(uid)).roles.map(String).includes(roleId), 'tham chiếu đã ghi phải được gỡ lại');
  assert.equal(await rbac.finishRoleDeletion(roleId, hook.deletionId), true, 'xóa hoàn tất');
  await assign;
  assert.equal(outcome, 'ROLE_NOT_FOUND');
  assert.deepEqual(await orphanRefs(), []);
  col.aggregate = originalAggregate;
});

async function raceRoleDeleteAssign(originDel, originAssign, iterations, label, t) {
  const uid = await createUser(`race-${label}-${crypto.randomBytes(3).toString('hex')}@example.com`);
  const tally = { deleted: 0, assigned: 0 };
  for (let i = 0; i < iterations; i += 1) {
    const code = `race-${label}-${i}`;
    const mk = await api('POST', '/api/v1/roles', { token: T.sa, body: { code, name: `Race ${label} ${i}`, permissions: [] } });
    assert.equal(mk.status, 201, mk.text);
    const roleId = mk.json.id;
    // Lệch pha ngẫu nhiên +-6ms để cả hai thứ tự (xóa trước / gán trước) đều xảy ra.
    const skew = Math.floor(Math.random() * 13) - 6;
    const [del, put] = await Promise.all([
      (async () => { if (skew > 0) await sleep(skew); return apiAt(originDel, 'DELETE', `/api/v1/roles/${roleId}`, { token: T.sa }); })(),
      (async () => { if (skew < 0) await sleep(-skew); return apiAt(originAssign, 'PUT', `/api/v1/users/${uid}/roles/${roleId}`, { token: T.sa }); })(),
    ]);
    if (del.status === 204) {
      assert.equal(put.status, 404, `xóa thành công thì gán phải 404, nhận ${put.status}: ${put.text}`);
      assert.equal(errCode(put), 'ROLE_NOT_FOUND');
      tally.deleted += 1;
    } else {
      assert.equal(del.status, 409, `xóa: ${del.status} ${del.text}`);
      assert.ok(['ROLE_IN_USE', 'CONFLICT'].includes(errCode(del)), del.text);
      // xóa bị chặn: gán phải thành công hoặc role vẫn còn
      assert.ok([204, 503].includes(put.status), `gán: ${put.status} ${put.text}`);
      tally.assigned += 1;
      await api('DELETE', `/api/v1/users/${uid}/roles/${roleId}`, { token: T.sa });
      await api('DELETE', `/api/v1/roles/${roleId}`, { token: T.sa });
    }
    assert.deepEqual(await orphanRefs(), [], `vòng ${i}: còn tham chiếu mồ côi`);
  }
  t.diagnostic(`${label}: xóa thắng ${tally.deleted}, gán thắng ${tally.assigned}`);
  return tally;
}

test('Task 2: race xóa Role vs gán Role (cùng process) — không bao giờ để lại tham chiếu mồ côi', async (t) => {
  await raceRoleDeleteAssign(base, base, 40, 'single', t);
});

test('Task 2: race xóa Role vs gán Role giữa HAI process Node riêng biệt', async (t) => {
  const [p1, p2] = [await spawnServer(), await spawnServer()];
  const a = await raceRoleDeleteAssign(p1, p2, 30, 'multi', t);
  const b = await raceRoleDeleteAssign(p2, p1, 30, 'multi2', t);
  assert.equal(a.deleted + a.assigned, 30);
  assert.equal(b.deleted + b.assigned, 30);
});

test('Task 2: POST /users kèm roleIds vs xóa Role đồng thời — không có user mồ côi/tham chiếu mồ côi', async (t) => {
  let created = 0; let removed = 0;
  for (let i = 0; i < 40; i += 1) {
    const mk = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: `pc-${i}`, name: `PC ${i}`, permissions: [] } });
    const roleId = mk.json.id;
    const email = `pc-${i}@example.com`;
    // bcrypt làm POST chậm ~50-100ms; trì hoãn DELETE ngẫu nhiên để xóa chen vào các pha khác nhau của POST.
    const delay = Math.floor(Math.random() * 110);
    const [post, del] = await Promise.all([
      api('POST', '/api/v1/users', { token: T.sa, body: { email, fullName: 'Post Create', password: GOOD_PW, roleIds: [roleId] } }),
      (async () => { await sleep(delay); return api('DELETE', `/api/v1/roles/${roleId}`, { token: T.sa }); })(),
    ]);
    if (del.status === 204) {
      assert.ok([400, 409].includes(post.status), `post ${post.status}: ${post.text}`);
      assert.ok(['ROLE_NOT_FOUND', 'CONFLICT'].includes(errCode(post)));
      assert.equal(await User.countDocuments({ email }), 0, 'user không được tồn tại khi tạo thất bại');
      removed += 1;
    } else {
      assert.equal(del.status, 409);
      assert.equal(post.status, 201, post.text);
      created += 1;
      await api('DELETE', `/api/v1/users/${post.json.id}`, { token: T.sa });
      await api('DELETE', `/api/v1/roles/${roleId}`, { token: T.sa });
    }
    assert.deepEqual(await orphanRefs(), []);
  }
  t.diagnostic(`xóa thắng ${removed}, tạo user thắng ${created}`);
});

test('Task 2: gán role vẫn idempotent và giữ contract (204 / 404) sau thay đổi', async () => {
  const mk = await api('POST', '/api/v1/roles', { token: T.sa, body: { code: 'idem-role', name: 'Idem Role', permissions: [] } });
  const uid = await createUser('idem-user@example.com');
  for (let i = 0; i < 3; i += 1) {
    const r = await api('PUT', `/api/v1/users/${uid}/roles/${mk.json.id}`, { token: T.sa });
    assert.equal(r.status, 204);
    assert.equal(r.text, '');
  }
  const roles = await api('GET', `/api/v1/users/${uid}/roles`, { token: T.sa });
  assert.equal(roles.json.data.filter((x) => x.code === 'idem-role').length, 1);
  expectErr(await api('PUT', `/api/v1/users/${uid}/roles/507f1f77bcf86cd799439011`, { token: T.sa }), 404, 'ROLE_NOT_FOUND');
  expectErr(await api('PUT', `/api/v1/users/507f1f77bcf86cd799439011/roles/${mk.json.id}`, { token: T.sa }), 404, 'USER_NOT_FOUND');
  expectErr(await api('DELETE', `/api/v1/roles/${mk.json.id}`, { token: T.sa }), 409, 'ROLE_IN_USE');
});

// ============================================================ đa process: super-admin cuối cùng
test('Task 1: hai process Node cùng khóa hai super-admin cuối -> đúng một thành công, một 409', async () => {
  await locks().deleteMany({});
  const [p1, p2] = [await spawnServer(), await spawnServer()];
  const aId = String((await User.findOne({ email: '20235410@sis.hust.edu.vn' }))._id);
  const bId = await createUser('xp-sa@example.com', ['super-admin']);
  SA_EMAILS.push('xp-sa@example.com');
  // chỉ hai super-admin này được active
  await User.updateMany({ email: { $in: SA_EMAILS } }, { $set: { status: 'locked' } });
  await User.updateMany({ email: { $in: ['20235410@sis.hust.edu.vn', 'xp-sa@example.com'] } }, { $set: { status: 'active' } });
  T.ops = await login('ops@example.com', GOOD_PW);

  for (let round = 0; round < 12; round += 1) {
    await User.updateMany({ email: { $in: ['20235410@sis.hust.edu.vn', 'xp-sa@example.com'] } }, { $set: { status: 'active' } });
    assert.equal(await activeSuperAdmins(), 2);
    const [r1, r2] = await Promise.all([
      apiAt(p1, 'PATCH', `/api/v1/users/${aId}`, { token: T.ops, body: { status: 'locked' } }),
      apiAt(p2, 'PATCH', `/api/v1/users/${bId}`, { token: T.ops, body: { status: 'locked' } }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 409], `vòng ${round}: ${r1.status}/${r2.status}`);
    assert.equal(await activeSuperAdmins(), 1);
  }
  await resetSuperAdmins();
});
