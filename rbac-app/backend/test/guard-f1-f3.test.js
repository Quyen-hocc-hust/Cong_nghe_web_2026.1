'use strict';

/**
 * Regression cho Independent Review: F1 (BR-04 bị phá bởi stale holder) và F3 (POST /users vs DELETE /roles).
 * Chạy: MONGODB_URI_TEST=mongodb://127.0.0.1:27017 node --test test/guard-f1-f3.test.js
 *  - Replica set (khuyến nghị / giống Atlas): chạy cả chế độ `transaction` lẫn `lock`.
 *  - Standalone: chỉ chạy được chế độ `lock`; các test `transaction` được SKIP (và in cảnh báo).
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const path = require('node:path');
const crypto = require('node:crypto');

const BACKEND = path.join(__dirname, '..');
const BASE_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017';
const DB = `rbac_f1_${crypto.randomBytes(4).toString('hex')}`;
const PW_SA = 'Admin@12345';
const GOOD_PW = 'Passw0rd!x';

process.env.MONGODB_URI = `${BASE_URI.replace(/\/$/, '')}/${DB}`;
process.env.JWT_SECRET = 'test-secret-'.padEnd(40, 'z');
process.env.ACCESS_TOKEN_TTL = '3600';
process.env.CORS_ORIGINS = 'http://localhost:5500';

const mongoose = require('mongoose');
const User = require('../models/User');
const Role = require('../models/Role');
const rbac = require('../utils/rbac');
const { createApp } = require('../server');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let server; let base; let saToken; let superRoleId; let txnSupported = false;
const SEED_SA = '20235410@sis.hust.edu.vn';

async function api(method, url, { token, body } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, text, json: text ? JSON.parse(text) : null };
}
const errCode = (r) => r.json && r.json.error && r.json.error.code;

async function createUser(email, roleIds = []) {
  const r = await api('POST', '/api/v1/users', {
    token: saToken,
    body: { email, fullName: `Test ${email.split('@')[0]}`, password: GOOD_PW, ...(roleIds.length ? { roleIds } : {}) },
  });
  assert.equal(r.status, 201, r.text);
  return r.json.id;
}
const activeSuperAdmins = () => User.countDocuments({ status: 'active', roles: superRoleId });

/** Chuẩn bị đúng 2 super-admin active (seed + một user mới); mọi super-admin khác bị khóa. */
async function twoSuperAdmins(tag) {
  // Tài khoản seed dùng để gọi API có thể đã bị test trước khóa: mở lại trước khi tạo dữ liệu.
  await User.updateOne({ email: SEED_SA }, { $set: { status: 'active' } });
  const x = await createUser(`${tag}-${crypto.randomBytes(3).toString('hex')}@example.com`, [String(superRoleId)]);
  const sa = await User.findOne({ email: SEED_SA });
  await User.updateMany({ roles: superRoleId }, { $set: { status: 'locked' } });
  await User.updateMany({ _id: { $in: [sa._id, x] } }, { $set: { status: 'active' } });
  assert.equal(await activeSuperAdmins(), 2);
  return { a: sa._id, b: new mongoose.Types.ObjectId(String(x)) };
}
const lockOp = (id) => ({
  write: (session) => User.updateOne({ _id: id }, { $set: { status: 'locked' } }).session(session || null),
  compensate: () => User.updateOne({ _id: id, status: 'locked' }, { $set: { status: 'active' } }),
});
const deleteOp = (id) => ({
  write: (session) => User.updateOne({ _id: id }, { $set: { status: 'deleted' } }).session(session || null),
  compensate: () => User.updateOne({ _id: id, status: 'deleted' }, { $set: { status: 'active' } }),
});
const withStall = (op, { before = 0, until = null }) => ({
  ...op,
  write: async (session) => {
    if (until) await until;
    if (before) await sleep(before);
    return op.write(session);
  },
});

before(async () => {
  execFileSync('node', [path.join(BACKEND, 'seed.js')], {
    env: { ...process.env, SEED_SUPER_ADMIN_PASSWORD: PW_SA, SEED_USER_MANAGER_PASSWORD: 'Manager@123', SEED_AUDITOR_PASSWORD: 'Auditor@123', SEED_MEMBER_PASSWORD: 'Member@1234' },
    stdio: 'pipe',
  });
  await mongoose.connect(process.env.MONGODB_URI);
  await new Promise((resolve) => { server = createApp().listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  saToken = (await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email: SEED_SA, password: PW_SA } })).json.accessToken;
  superRoleId = (await Role.findOne({ code: 'super-admin' }))._id;
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  txnSupported = !!(hello.setName || hello.msg === 'isdbgrid');
  if (!txnSupported) console.warn('# CẢNH BÁO: MongoDB standalone — các test chế độ `transaction` bị SKIP.');
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
});

const MODES = ['lock', 'transaction'];
const modeTest = (mode, name, fn) => test(`[${mode}] ${name}`, async (t) => {
  if (mode === 'transaction' && !txnSupported) return t.skip('MongoDB standalone không hỗ trợ transaction');
  process.env.SUPER_ADMIN_GUARD_MODE = mode;
  try { return await fn(t); } finally { delete process.env.SUPER_ADMIN_GUARD_MODE; }
});

for (const mode of MODES) {
  // ---------------------------------------------------------------- F1: đúng thứ tự interleaving của PoC
  modeTest(mode, 'F1 PoC: A(stale) kiểm tra+treo, B lấy khóa & kiểm tra, A ghi+đếm xong, RỒI B ghi => phải còn >= 1 super-admin', async () => {
    const { a, b } = await twoSuperAdmins('poc');
    // A: khóa `a`, lease 250ms, tắt heartbeat, bị treo 700ms ngay trước lệnh ghi (đã qua kiểm tra + assertHeld).
    const pA = rbac.guardedSuperAdminMutation(a, withStall(lockOp(a), { before: 700 }), { ttlMs: 250, heartbeatMs: 0, waitMs: 8000 });
    await sleep(60);
    // B: khóa `b`; lấy khóa khi lease của A hết hạn, kiểm tra thấy cả hai còn active, nhưng chỉ GHI sau khi A đã ghi+đếm xong.
    const pB = rbac.guardedSuperAdminMutation(b, withStall(lockOp(b), { until: pA.catch(() => {}) }), { ttlMs: 5000, heartbeatMs: 0, waitMs: 8000 });
    const [rA, rB] = await Promise.allSettled([pA, pB]);
    const final = await activeSuperAdmins();
    assert.ok(final >= 1, `FINAL active super-admins = ${final} (A: ${rA.status}/${rA.reason && rA.reason.code}, B: ${rB.status}/${rB.reason && rB.reason.code})`);
    const rejected = [rA, rB].filter((r) => r.status === 'rejected');
    for (const r of rejected) assert.equal(r.reason.code, 'LAST_SUPER_ADMIN');
    assert.ok([rA, rB].some((r) => r.status === 'fulfilled'), 'ít nhất một thao tác hợp lệ phải thành công');
  });

  modeTest(mode, 'F1 đảo thứ tự: B ghi xong trước, A(stale) ghi sau cùng', async () => {
    const { a, b } = await twoSuperAdmins('rev');
    const pA = rbac.guardedSuperAdminMutation(a, withStall(lockOp(a), { before: 700 }), { ttlMs: 250, heartbeatMs: 0, waitMs: 8000 });
    await sleep(60);
    const pB = rbac.guardedSuperAdminMutation(b, lockOp(b), { ttlMs: 5000, heartbeatMs: 0, waitMs: 8000 });
    const [rA, rB] = await Promise.allSettled([pA, pB]);
    const final = await activeSuperAdmins();
    assert.ok(final >= 1, `FINAL = ${final} (A: ${rA.status}, B: ${rB.status})`);
  });

  modeTest(mode, 'F1 callback chạy quá TTL (heartbeat bật) vẫn không phá BR-04', async () => {
    const { a, b } = await twoSuperAdmins('slow');
    const pA = rbac.guardedSuperAdminMutation(a, withStall(lockOp(a), { before: 900 }), { ttlMs: 250, heartbeatMs: 80, waitMs: 10000 });
    await sleep(40);
    const pB = rbac.guardedSuperAdminMutation(b, lockOp(b), { ttlMs: 250, heartbeatMs: 80, waitMs: 10000 });
    const res = await Promise.allSettled([pA, pB]);
    assert.ok(await activeSuperAdmins() >= 1);
    assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(res.find((r) => r.status === 'rejected').reason.code, 'LAST_SUPER_ADMIN');
  });

  modeTest(mode, 'F1 stress: khóa/xóa đồng thời với độ treo ngẫu nhiên và lease ngắn, 40 vòng => không bao giờ còn 0', async () => {
    const stats = { bothOk: 0, oneRejected: 0 };
    for (let round = 0; round < 40; round += 1) {
      const { a, b } = await twoSuperAdmins('str');
      const stallA = Math.floor(Math.random() * 400);
      const stallB = Math.floor(Math.random() * 400);
      const opA = withStall(round % 2 ? lockOp(a) : deleteOp(a), { before: stallA });
      const opB = withStall(round % 3 ? lockOp(b) : deleteOp(b), { before: stallB });
      const res = await Promise.allSettled([
        rbac.guardedSuperAdminMutation(a, opA, { ttlMs: 120, heartbeatMs: 0, waitMs: 15000 }),
        rbac.guardedSuperAdminMutation(b, opB, { ttlMs: 120, heartbeatMs: 0, waitMs: 15000 }),
      ]);
      const final = await activeSuperAdmins();
      assert.ok(final >= 1, `vòng ${round}: FINAL = ${final}, stall A=${stallA} B=${stallB}, ${JSON.stringify(res.map((r) => r.status + ':' + (r.reason && r.reason.code)))}`);
      if (res.every((r) => r.status === 'fulfilled')) stats.bothOk += 1; else stats.oneRejected += 1;
    }
    assert.equal(stats.bothOk, 0, 'hai super-admin cuối không thể cùng bị vô hiệu hóa');
  });

  // ---------------------------------------------------------------- F1: process độc lập
  modeTest(mode, 'F1 hai PROCESS độc lập (gọi rbac.js thật), callback của A chạy quá TTL, B ghi sau A => còn đúng 1 super-admin', async () => {
    const { a, b } = await twoSuperAdmins('xproc');
    const worker = (target, env) => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(__dirname, 'helpers', 'guard-worker.js')], {
        cwd: BACKEND,
        env: { ...process.env, SUPER_ADMIN_GUARD_MODE: mode, TARGET_ID: String(target), ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let out = ''; let err = '';
      child.stdout.on('data', (d) => { out += d; });
      child.stderr.on('data', (d) => { err += d; });
      child.on('close', () => {
        const line = out.split('\n').find((l) => l.startsWith('RESULT '));
        if (!line) return reject(new Error(`worker không trả kết quả: ${out} ${err}`));
        return resolve(JSON.parse(line.slice(7)));
      });
    });
    // A: lease 300ms nhưng callback chạy 1500ms (> TTL, không heartbeat). B: lấy khóa sau ~300ms, kiểm tra thấy cả hai active,
    // rồi chỉ ghi lúc ~2400ms (sau khi A đã ghi + đếm xong).
    const pA = worker(a, { OP: 'lock', STALL_MS: '1500', TTL_MS: '300', HEARTBEAT_MS: '0' });
    await sleep(150);
    const pB = worker(b, { OP: 'lock', STALL_MS: '2400', TTL_MS: '300', HEARTBEAT_MS: '0' });
    const [rA, rB] = await Promise.all([pA, pB]);
    const final = await activeSuperAdmins();
    assert.ok(final >= 1, `FINAL = ${final} (A: ${JSON.stringify(rA)}, B: ${JSON.stringify(rB)})`);
    assert.equal([rA, rB].filter((r) => r.ok).length, 1, JSON.stringify([rA, rB]));
    assert.equal([rA, rB].find((r) => !r.ok).code, 'LAST_SUPER_ADMIN');
  });
}

// ---------------------------------------------------------------- F3: POST /users vs DELETE /roles, nhánh "xóa thắng"
const orphanRefs = async () => {
  const ids = new Set((await Role.find().select('_id').lean()).map((r) => String(r._id)));
  const bad = [];
  for (const u of await User.find({ 'roles.0': { $exists: true } }).select('email roles').lean()) {
    for (const rid of u.roles) if (!ids.has(String(rid))) bad.push(`${u.email}:${rid}`);
  }
  return bad;
};
async function newRole(code) {
  await User.updateOne({ email: SEED_SA }, { $set: { status: 'active' } }); // F1 có thể đã khóa/xóa tài khoản seed
  const r = await api('POST', '/api/v1/roles', { token: saToken, body: { code, name: `Role ${code}`, permissions: [] } });
  assert.equal(r.status, 201, r.text);
  return r.json.id;
}
/** Chạy `before` đúng một lần ngay TRƯỚC User.create của request POST /users (sau khi route đã kiểm tra role). */
function beforeNextCreate(before, after) {
  const original = User.create;
  User.create = async function patched(...args) {
    User.create = original;
    await before();
    try { return await original.apply(this, args); } finally { if (after) after(); }
  };
  return () => { User.create = original; };
}

test('F3 xóa thắng #1: role bị XÓA HẲN giữa lúc POST /users kiểm tra và tạo => 400 ROLE_NOT_FOUND, không user, không tham chiếu mồ côi', async () => {
  const roleId = await newRole('f3-del-first');
  const email = 'f3-del-first@example.com';
  const restore = beforeNextCreate(async () => {
    const del = await api('DELETE', `/api/v1/roles/${roleId}`, { token: saToken });
    assert.equal(del.status, 204, del.text);
  });
  try {
    const post = await api('POST', '/api/v1/users', { token: saToken, body: { email, fullName: 'F3 Delete First', password: GOOD_PW, roleIds: [roleId] } });
    assert.equal(post.status, 400, post.text);
    assert.equal(errCode(post), 'ROLE_NOT_FOUND');
  } finally { restore(); }
  assert.equal(await User.countDocuments({ email }), 0, 'user không được tồn tại');
  assert.deepEqual(await orphanRefs(), []);
  assert.equal(await Role.countDocuments({ _id: roleId }), 0);
});

test('F3 xóa thắng #2: xóa đã MARK+COUNT=0 trước khi tạo user, hoàn tất sau => POST chờ rồi nhận 400 ROLE_NOT_FOUND', async () => {
  const roleId = await newRole('f3-mark-first');
  const email = 'f3-mark-first@example.com';
  let deletionId;
  const restore = beforeNextCreate(async () => {
    deletionId = await rbac.beginRoleDeletion(roleId); // MARK
    assert.equal(await User.countDocuments({ roles: roleId, status: { $in: ['active', 'locked'] } }), 0); // COUNT = 0 (bỏ sót user sắp tạo)
  }, () => { setTimeout(() => { rbac.finishRoleDeletion(roleId, deletionId).catch(() => {}); }, 200); });
  try {
    const post = await api('POST', '/api/v1/users', { token: saToken, body: { email, fullName: 'F3 Mark First', password: GOOD_PW, roleIds: [roleId] } });
    assert.equal(post.status, 400, post.text);
    assert.equal(errCode(post), 'ROLE_NOT_FOUND');
  } finally { restore(); }
  assert.equal(await User.countDocuments({ email }), 0);
  assert.deepEqual(await orphanRefs(), []);
  assert.equal(await Role.countDocuments({ _id: roleId }), 0, 'role đã bị xóa');
});

test('F3 tạo thắng: role bị MARK rồi xóa bị HỦY => POST /users thành công (201), role còn nguyên', async () => {
  const roleId = await newRole('f3-abort');
  const email = 'f3-abort@example.com';
  let deletionId;
  const restore = beforeNextCreate(async () => { deletionId = await rbac.beginRoleDeletion(roleId); },
    () => { setTimeout(() => { rbac.abortRoleDeletion(roleId, deletionId).catch(() => {}); }, 200); });
  try {
    const post = await api('POST', '/api/v1/users', { token: saToken, body: { email, fullName: 'F3 Abort', password: GOOD_PW, roleIds: [roleId] } });
    assert.equal(post.status, 201, post.text);
  } finally { restore(); }
  assert.equal(await User.countDocuments({ email }), 1);
  assert.equal(await Role.countDocuments({ _id: roleId }), 1);
  assert.deepEqual(await orphanRefs(), []);
  const del = await api('DELETE', `/api/v1/roles/${roleId}`, { token: saToken });
  assert.equal(del.status, 409);
  assert.equal(errCode(del), 'ROLE_IN_USE');
});

test('F3 ngẫu nhiên: POST /users vs DELETE /roles, ép cả hai nhánh (xóa thắng và tạo thắng) đều xảy ra, không tham chiếu mồ côi', async (t) => {
  const tally = { deleteWon: 0, createWon: 0 };
  for (let i = 0; i < 200 && (tally.deleteWon < 5 || tally.createWon < 5); i += 1) {
    const roleId = await newRole(`f3-rnd-${i}`);
    const email = `f3-rnd-${i}@example.com`;
    // QUÉT độ trễ của DELETE (0-45ms, lặp lại) để chen vào mọi pha của POST thay vì đoán một khoảng cố định.
    const delay = (i * 3) % 46;
    const [post, del] = await Promise.all([
      api('POST', '/api/v1/users', { token: saToken, body: { email, fullName: 'F3 Rnd', password: GOOD_PW, roleIds: [roleId] } }),
      (async () => { await sleep(delay); return api('DELETE', `/api/v1/roles/${roleId}`, { token: saToken }); })(),
    ]);
    if (del.status === 204) {
      assert.ok([400, 409].includes(post.status), `post ${post.status} ${post.text}`);
      assert.equal(await User.countDocuments({ email }), 0, 'xóa thắng: không được còn user');
      tally.deleteWon += 1;
    } else {
      assert.equal(del.status, 409, del.text);
      assert.equal(post.status, 201, post.text);
      tally.createWon += 1;
      await api('DELETE', `/api/v1/users/${post.json.id}`, { token: saToken });
      await api('DELETE', `/api/v1/roles/${roleId}`, { token: saToken });
    }
    assert.deepEqual(await orphanRefs(), []);
  }
  t.diagnostic(`xóa thắng ${tally.deleteWon}, tạo thắng ${tally.createWon}`);
  assert.ok(tally.deleteWon > 0, 'nhánh "xóa thắng" phải được thực thi');
  assert.ok(tally.createWon > 0, 'nhánh "tạo thắng" phải được thực thi');
});

// ---------------------------------------------------------------- khởi động: production bắt buộc có transaction
async function bootServer(extraEnv) {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: BACKEND,
    env: { ...process.env, PORT: '0', ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const exited = new Promise((resolve) => child.on('close', (code) => resolve(code)));
  for (let i = 0; i < 100; i += 1) {
    if (/\[SERVER\]|\[STARTUP_ERROR\]/.test(out)) break;
    await sleep(100);
  }
  const started = /\[SERVER\] Đang chạy/.test(out);
  if (started) child.kill('SIGKILL');
  const code = started ? null : await Promise.race([exited, sleep(3000).then(() => 'timeout')]);
  return { started, out, code };
}

test('khởi động production: replica set => chạy ở chế độ TRANSACTION; standalone => từ chối (trừ khi chủ dự án chấp nhận rủi ro)', async () => {
  const res = await bootServer({ NODE_ENV: 'production' });
  if (txnSupported) {
    assert.equal(res.started, true, res.out);
    assert.match(res.out, /TRANSACTION/);
  } else {
    assert.equal(res.started, false, res.out);
    assert.match(res.out, /không hỗ trợ transaction/);
    const accepted = await bootServer({ NODE_ENV: 'production', ALLOW_NON_TRANSACTIONAL_SUPER_ADMIN_GUARD: 'true' });
    assert.equal(accepted.started, true, accepted.out);
    assert.match(accepted.out, /CẢNH BÁO.*LOCK/);
  }
});
