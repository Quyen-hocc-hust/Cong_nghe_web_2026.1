'use strict';

/**
 * N1 — Bảo vệ thứ bậc đặc quyền khi tác động lên user khác (PATCH / khóa / DELETE).
 *
 * Quy tắc (mở rộng đúng tinh thần BR-02): người gọi chỉ được PATCH / khóa / mở khóa / xóa user khác nếu
 * quyền hiệu lực của người gọi bao hàm (⊇) quyền hiệu lực của user đó. Tác động lên chính mình do BR-03 xử lý.
 * Vi phạm -> 403 PRIVILEGE_ESCALATION (mã đã có trong contract), dữ liệu không đổi.
 *
 * Chạy: MONGODB_URI_TEST=mongodb://127.0.0.1:27017 node --test test/privilege-hierarchy.test.js
 */

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const crypto = require('node:crypto');

const BACKEND = path.join(__dirname, '..');
const BASE_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017';
const DB = `rbac_n1_${crypto.randomBytes(4).toString('hex')}`;
const PW = { sa: 'Admin@12345', um: 'Manager@123', au: 'Auditor@123', mem: 'Member@1234' };
const GOOD_PW = 'Passw0rd!x';
const SEED = { sa: '20235410@sis.hust.edu.vn', um: 'user.manager@example.com', au: 'auditor@example.com', mem: 'member@example.com' };

process.env.MONGODB_URI = `${BASE_URI.replace(/\/$/, '')}/${DB}`;
process.env.JWT_SECRET = 'test-secret-'.padEnd(40, 'n');
process.env.ACCESS_TOKEN_TTL = '3600';
process.env.CORS_ORIGINS = 'http://localhost:5500';

const mongoose = require('mongoose');
const User = require('../models/User');
const Role = require('../models/Role');
const { createApp } = require('../server');

let server; let base;
const T = {}; // token theo actor
const R = {}; // role id theo code
const ID = {}; // user id theo tên
let seq = 0;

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
const expectErr = (r, status, code) => {
  assert.equal(r.status, status, `status ${r.status}: ${r.text}`);
  assert.equal(errCode(r), code, r.text);
  assert.ok(Array.isArray(r.json.error.details));
  assert.equal(typeof r.json.error.message, 'string');
};
const login = async (email, password) =>
  (await api('POST', '/api/v1/auth/tokens', { body: { grantType: 'password', email, password } })).json.accessToken;

/** Tạo user (qua API bằng super-admin seed) với các role cho trước; trả {id, email, token}. */
async function mk(tag, roleCodes = []) {
  const email = `${tag}-${++seq}@example.com`;
  await User.updateOne({ email: SEED.sa }, { $set: { status: 'active' } });
  const r = await api('POST', '/api/v1/users', {
    token: T.sa,
    body: { email, fullName: `N1 ${tag}`, password: GOOD_PW, ...(roleCodes.length ? { roleIds: roleCodes.map((c) => R[c]) } : {}) },
  });
  assert.equal(r.status, 201, r.text);
  return { id: r.json.id, email, token: await login(email, GOOD_PW) };
}
const snapshot = async (id) => {
  const u = await User.findById(id).lean();
  return JSON.stringify({ email: u.email, fullName: u.fullName, phone: u.phone, status: u.status, roles: u.roles.map(String).sort(), updatedAt: u.updatedAt });
};
/** Chỉ các super-admin trong `keepIds` còn active (seed SA luôn được giữ để gọi API). */
async function onlyActiveSuperAdmins(keepIds) {
  const keep = [...keepIds.map((i) => new mongoose.Types.ObjectId(String(i))), (await User.findOne({ email: SEED.sa }))._id];
  await User.updateMany({ roles: new mongoose.Types.ObjectId(R['super-admin']), _id: { $nin: keep } }, { $set: { status: 'locked' } });
  await User.updateMany({ _id: { $in: keep } }, { $set: { status: 'active' } });
}

before(async () => {
  execFileSync('node', [path.join(BACKEND, 'seed.js')], {
    env: { ...process.env, SEED_SUPER_ADMIN_PASSWORD: PW.sa, SEED_USER_MANAGER_PASSWORD: PW.um, SEED_AUDITOR_PASSWORD: PW.au, SEED_MEMBER_PASSWORD: PW.mem },
    stdio: 'pipe',
  });
  await mongoose.connect(process.env.MONGODB_URI);
  await new Promise((resolve) => { server = createApp().listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  for (const k of ['sa', 'um', 'au', 'mem']) T[k] = await login(SEED[k], PW[k]);
  for (const r of (await api('GET', '/api/v1/roles?limit=100', { token: T.sa })).json.data) R[r.code] = r.id;
  for (const k of ['sa', 'um', 'au', 'mem']) ID[k] = String((await User.findOne({ email: SEED[k] }))._id);

  // Vai trò tùy chỉnh (không phải system) để dựng các bậc quyền khác nhau.
  const mkRole = async (code, permissions) => {
    const r = await api('POST', '/api/v1/roles', { token: T.sa, body: { code, name: code, permissions } });
    assert.equal(r.status, 201, r.text);
    R[code] = r.json.id;
  };
  const allPerms = (await api('GET', '/api/v1/permissions?limit=100', { token: T.sa })).json.data.map((p) => p.code);
  await mkRole('roles-creator', ['roles:create']);                                  // có quyền user-manager KHÔNG có
  await mkRole('user-deleter', ['users:read', 'users:update', 'users:delete']);     // xóa được user nhưng không toàn quyền
  await mkRole('reader-only', ['users:read']);                                      // tập con của user-deleter
  await mkRole('ops-all', allPerms);                                                // toàn quyền nhưng KHÔNG phải super-admin
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
});

// =========================================================================================
// user-manager (users:update) tác động lên super-admin  -> phải bị chặn ở backend (N1)
// =========================================================================================
test('N1: user-manager KHÔNG được PATCH thông tin / khóa / mở khóa super-admin (403 PRIVILEGE_ESCALATION, dữ liệu không đổi)', async () => {
  const target = await mk('n1-sa', ['super-admin']);
  const cases = [
    { fullName: 'Bị đổi tên' },
    { phone: '+84911222333' },
    { email: 'hijacked@example.com' },
    { status: 'locked' },
    { fullName: 'Tên mới', status: 'locked' },
  ];
  for (const body of cases) {
    const before1 = await snapshot(target.id);
    const r = await api('PATCH', `/api/v1/users/${target.id}`, { token: T.um, body });
    expectErr(r, 403, 'PRIVILEGE_ESCALATION');
    assert.ok(r.json.error.details.length > 0, 'phải nêu rõ quyền người gọi không có');
    assert.equal(await snapshot(target.id), before1, `dữ liệu phải giữ nguyên với body ${JSON.stringify(body)}`);
  }
  // mở khóa một super-admin đang bị khóa cũng bị chặn
  await User.updateOne({ _id: target.id }, { $set: { status: 'locked' } });
  const b2 = await snapshot(target.id);
  expectErr(await api('PATCH', `/api/v1/users/${target.id}`, { token: T.um, body: { status: 'active' } }), 403, 'PRIVILEGE_ESCALATION');
  assert.equal(await snapshot(target.id), b2);
});

test('N1: thứ tự kiểm tra — user-manager lên super-admin ACTIVE CUỐI CÙNG nhận 403 PRIVILEGE_ESCALATION, không lộ 409 LAST_SUPER_ADMIN', async () => {
  const target = await mk('n1-last', ['super-admin']);
  await onlyActiveSuperAdmins([target.id]);
  await User.updateOne({ email: SEED.sa }, { $set: { status: 'locked' } }); // target là SA active duy nhất
  const b = await snapshot(target.id);
  expectErr(await api('PATCH', `/api/v1/users/${target.id}`, { token: T.um, body: { status: 'locked' } }), 403, 'PRIVILEGE_ESCALATION');
  assert.equal(await snapshot(target.id), b);
  await User.updateOne({ email: SEED.sa }, { $set: { status: 'active' } });
});

test('N1: user-manager vẫn thao tác được lên user cùng cấp hoặc thấp hơn (T10 không bị ảnh hưởng)', async () => {
  const peer = await mk('n1-peer', ['user-manager']);   // quyền bằng nhau
  const aud = await mk('n1-aud', ['auditor']);          // thấp hơn
  const mem = await mk('n1-mem');                       // thấp hơn (role member)
  const mixed = await mk('n1-mixed', ['auditor', 'member']);
  for (const t of [peer, aud, mem, mixed]) {
    const p = await api('PATCH', `/api/v1/users/${t.id}`, { token: T.um, body: { phone: '+84911222333', fullName: 'Đổi bởi UM' } });
    assert.equal(p.status, 200, p.text);
    assert.equal(p.json.phone, '+84911222333');
    const l = await api('PATCH', `/api/v1/users/${t.id}`, { token: T.um, body: { status: 'locked' } });
    assert.equal(l.status, 200, l.text);
    assert.equal(l.json.status, 'locked');
    const u = await api('PATCH', `/api/v1/users/${t.id}`, { token: T.um, body: { status: 'active' } });
    assert.equal(u.status, 200, u.text);
  }
});

test('N1: quy tắc dựa trên QUYỀN hiệu lực, không dựa trên tên role — role tùy chỉnh có quyền user-manager không có cũng bị chặn', async () => {
  const higher = await mk('n1-higher', ['roles-creator']);
  const mixed = await mk('n1-mixed2', ['member', 'roles-creator']); // chỉ cần MỘT role vượt quyền
  for (const t of [higher, mixed]) {
    const b = await snapshot(t.id);
    const r = await api('PATCH', `/api/v1/users/${t.id}`, { token: T.um, body: { fullName: 'Không được' } });
    expectErr(r, 403, 'PRIVILEGE_ESCALATION');
    assert.ok(r.json.error.details.some((d) => d.issue === 'NOT_HELD' && /roles:create/.test(d.message)), r.text);
    assert.equal(await snapshot(t.id), b);
  }
});

test('N1: DELETE — actor có users:delete nhưng không toàn quyền không xóa được super-admin; xóa được user thấp hơn; user-manager vẫn 403 FORBIDDEN (T16)', async () => {
  const deleter = await mk('n1-deleter', ['user-deleter']);
  const sa2 = await mk('n1-del-sa', ['super-admin']);
  const mem = await mk('n1-del-mem');
  const reader = await mk('n1-del-reader', ['reader-only']);
  const aud = await mk('n1-del-aud', ['auditor']);
  const b = await snapshot(sa2.id);
  expectErr(await api('DELETE', `/api/v1/users/${sa2.id}`, { token: deleter.token }), 403, 'PRIVILEGE_ESCALATION');
  assert.equal(await snapshot(sa2.id), b);
  assert.equal((await api('DELETE', `/api/v1/users/${mem.id}`, { token: deleter.token })).status, 204);
  assert.equal((await api('DELETE', `/api/v1/users/${reader.id}`, { token: deleter.token })).status, 204); // reader-only ⊆ user-deleter
  // auditor có roles:read mà user-deleter không có => KHÔNG phải tập con => bị chặn (quy tắc dựa trên quyền, không dựa trên tên role)
  const bAud = await snapshot(aud.id);
  expectErr(await api('DELETE', `/api/v1/users/${aud.id}`, { token: deleter.token }), 403, 'PRIVILEGE_ESCALATION');
  assert.equal(await snapshot(aud.id), bAud);
  expectErr(await api('DELETE', `/api/v1/users/${sa2.id}`, { token: T.um }), 403, 'FORBIDDEN');
});

// =========================================================================================
// auditor / member: không có users:update, users:delete -> vẫn 403 FORBIDDEN, kể cả với target super-admin
// =========================================================================================
test('auditor/member không PATCH/khóa/xóa được ai (403 FORBIDDEN), dữ liệu không đổi', async () => {
  const sa2 = await mk('n1-ro-sa', ['super-admin']);
  const mem = await mk('n1-ro-mem');
  for (const actor of ['au', 'mem']) {
    for (const t of [sa2, mem]) {
      const b = await snapshot(t.id);
      expectErr(await api('PATCH', `/api/v1/users/${t.id}`, { token: T[actor], body: { fullName: 'x' } }), 403, 'FORBIDDEN');
      expectErr(await api('PATCH', `/api/v1/users/${t.id}`, { token: T[actor], body: { status: 'locked' } }), 403, 'FORBIDDEN');
      expectErr(await api('DELETE', `/api/v1/users/${t.id}`, { token: T[actor] }), 403, 'FORBIDDEN');
      assert.equal(await snapshot(t.id), b);
    }
  }
});

// =========================================================================================
// super-admin: thao tác hợp lệ vẫn chạy
// =========================================================================================
test('super-admin PATCH / khóa / mở khóa / xóa được user bất kỳ (kể cả super-admin khác khi còn super-admin active khác)', async () => {
  const sa2 = await mk('n1-ok-sa', ['super-admin']);
  const um2 = await mk('n1-ok-um', ['user-manager']);
  const au2 = await mk('n1-ok-au', ['auditor']);
  const mem2 = await mk('n1-ok-mem');
  await onlyActiveSuperAdmins([sa2.id]);
  for (const t of [um2, au2, mem2, sa2]) {
    const p = await api('PATCH', `/api/v1/users/${t.id}`, { token: T.sa, body: { fullName: 'Đổi bởi SA', phone: '+84900000001' } });
    assert.equal(p.status, 200, p.text);
    assert.equal(p.json.fullName, 'Đổi bởi SA');
  }
  const l = await api('PATCH', `/api/v1/users/${sa2.id}`, { token: T.sa, body: { status: 'locked' } }); // vẫn còn SA seed
  assert.equal(l.status, 200, l.text);
  assert.equal((await api('PATCH', `/api/v1/users/${sa2.id}`, { token: T.sa, body: { status: 'active' } })).status, 200);
  assert.equal((await api('DELETE', `/api/v1/users/${sa2.id}`, { token: T.sa })).status, 204);
  assert.equal((await api('DELETE', `/api/v1/users/${um2.id}`, { token: T.sa })).status, 204);
  assert.equal((await api('GET', `/api/v1/users/${sa2.id}`, { token: T.sa })).status, 404);
});

// =========================================================================================
// self-action và last-super-admin vẫn hoạt động
// =========================================================================================
test('self-action: tự khóa / tự xóa -> 403 SELF_ACTION_FORBIDDEN; tự sửa hồ sơ vẫn được (không bị chặn bởi thứ bậc)', async () => {
  expectErr(await api('PATCH', `/api/v1/users/${ID.um}`, { token: T.um, body: { status: 'locked' } }), 403, 'SELF_ACTION_FORBIDDEN'); // T12
  expectErr(await api('PATCH', `/api/v1/users/${ID.sa}`, { token: T.sa, body: { status: 'locked' } }), 403, 'SELF_ACTION_FORBIDDEN');
  expectErr(await api('DELETE', `/api/v1/users/${ID.sa}`, { token: T.sa }), 403, 'SELF_ACTION_FORBIDDEN');
  const own = await mk('n1-self', ['user-manager']);
  const p = await api('PATCH', `/api/v1/users/${own.id}`, { token: own.token, body: { fullName: 'Tự đổi tên' } });
  assert.equal(p.status, 200, p.text);
  const p2 = await api('PATCH', `/api/v1/users/${ID.sa}`, { token: T.sa, body: { fullName: 'Super Admin' } });
  assert.equal(p2.status, 200, p2.text);
});

test('last-super-admin: actor đủ thứ bậc (ops-all, không phải super-admin) vẫn bị 409 LAST_SUPER_ADMIN khi khóa / xóa / gỡ role người cuối cùng', async () => {
  const ops = await mk('n1-ops', ['ops-all']);
  const last = await mk('n1-last2', ['super-admin']);
  await onlyActiveSuperAdmins([last.id]);
  await User.updateOne({ email: SEED.sa }, { $set: { status: 'locked' } });
  const b = await snapshot(last.id);
  expectErr(await api('PATCH', `/api/v1/users/${last.id}`, { token: ops.token, body: { status: 'locked' } }), 409, 'LAST_SUPER_ADMIN');
  expectErr(await api('DELETE', `/api/v1/users/${last.id}`, { token: ops.token }), 409, 'LAST_SUPER_ADMIN');
  expectErr(await api('DELETE', `/api/v1/users/${last.id}/roles/${R['super-admin']}`, { token: ops.token }), 409, 'LAST_SUPER_ADMIN');
  assert.equal(await snapshot(last.id), b);
  // thao tác không làm giảm super-admin (đổi tên) vẫn được
  assert.equal((await api('PATCH', `/api/v1/users/${last.id}`, { token: ops.token, body: { fullName: 'Vẫn sửa được' } })).status, 200);
  await User.updateOne({ email: SEED.sa }, { $set: { status: 'active' } });
});

test('đồng thời: user-manager PATCH/khóa super-admin trong lúc nhiều request chạy — super-admin không bao giờ bị đổi', async () => {
  const target = await mk('n1-conc', ['super-admin']);
  const b = await snapshot(target.id);
  const rs = await Promise.all(Array.from({ length: 20 }, (_, i) => api('PATCH', `/api/v1/users/${target.id}`, {
    token: T.um, body: i % 2 ? { status: 'locked' } : { fullName: `race ${i}` },
  })));
  for (const r of rs) expectErr(r, 403, 'PRIVILEGE_ESCALATION');
  assert.equal(await snapshot(target.id), b);
});

test('TOCTOU: target được gán role vượt quyền GIỮA lúc kiểm tra và lúc ghi -> lệnh ghi bị chặn nguyên tử (403), không đổi dữ liệu', async () => {
  for (const body of [{ fullName: 'Race rename' }, { status: 'locked' }]) {
    const target = await mk('n1-toctou', ['member']);
    const before1 = await snapshot(target.id);
    const original = User.updateOne;
    let injected = false;
    User.updateOne = function patched(...args) {
      if (injected) return original.apply(this, args);
      User.updateOne = original;
      // Trả về Query thật (route còn gọi .session/.maxTimeMS) nhưng chèn thay đổi ngay TRƯỚC khi lệnh ghi thực thi.
      const query = original.apply(this, args);
      const realExec = query.exec;
      query.exec = async function execWithInjection(...a) {
        injected = true;
        await User.collection.updateOne({ _id: new mongoose.Types.ObjectId(target.id) }, { $addToSet: { roles: new mongoose.Types.ObjectId(R['super-admin']) } });
        return realExec.apply(this, a);
      };
      return query;
    };
    let r;
    try { r = await api('PATCH', `/api/v1/users/${target.id}`, { token: T.um, body }); } finally { User.updateOne = original; }
    assert.ok(injected, 'hook phải chạy');
    expectErr(r, 403, 'PRIVILEGE_ESCALATION');
    const after1 = JSON.parse(await snapshot(target.id));
    const b1 = JSON.parse(before1);
    assert.equal(after1.fullName, b1.fullName, 'fullName không được đổi');
    assert.equal(after1.status, b1.status, 'status không được đổi');
  }
});

// =========================================================================================
// phạm vi: không đổi hành vi các endpoint khác
// =========================================================================================
test('không mở rộng phạm vi: gán/gỡ role và BR-02 giữ nguyên hành vi hiện tại', async () => {
  const sa2 = await mk('n1-scope-sa', ['super-admin']);
  const mem = await mk('n1-scope-mem');
  // BR-02 (T14): vẫn cấm gán role vượt quyền
  expectErr(await api('PUT', `/api/v1/users/${mem.id}/roles/${R['super-admin']}`, { token: T.um }), 403, 'PRIVILEGE_ESCALATION');
  // gán role thấp hơn quyền của người gọi: giữ nguyên (không thuộc N1), kể cả khi target là super-admin
  assert.equal((await api('PUT', `/api/v1/users/${mem.id}/roles/${R.auditor}`, { token: T.um })).status, 204);
  assert.equal((await api('PUT', `/api/v1/users/${sa2.id}/roles/${R.auditor}`, { token: T.um })).status, 204);
  // gỡ super-admin của super-admin: vẫn bị BR-02 chặn
  expectErr(await api('DELETE', `/api/v1/users/${sa2.id}/roles/${R['super-admin']}`, { token: T.um }), 403, 'PRIVILEGE_ESCALATION');
  // GET không bị ảnh hưởng
  assert.equal((await api('GET', `/api/v1/users/${sa2.id}`, { token: T.um })).status, 200);
  assert.equal((await api('GET', `/api/v1/users/${sa2.id}`, { token: T.au })).status, 200);
});
