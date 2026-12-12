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
  totalPages: Math.ceil(totalItems / limit),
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

// ---------- Thứ bậc đặc quyền khi tác động lên user khác (N1) ----------
//
// QUY TẮC: chỉ được PATCH / khóa / mở khóa / xóa một user KHÁC nếu quyền hiệu lực của người gọi bao hàm (⊇) quyền
// hiệu lực của user đó. Đây chính là phép đo của BR-02 ("mọi quyền của nó mình đều có") áp dụng cho đối tượng bị tác
// động thay vì vai trò được gán: nếu không, user-manager bị cấm gỡ role super-admin (BR-02) nhưng vẫn vô hiệu hóa được
// chính tài khoản đó bằng cách khóa/đổi email. Tác động lên chính mình do BR-03 xử lý, không áp dụng thứ bậc.
// Dựa trên QUYỀN (không dựa tên role): role tùy chỉnh có quyền người gọi không có cũng được bảo vệ.
//
// Thực thi ở hai lớp: (1) kiểm tra sớm để trả 403 PRIVILEGE_ESCALATION đúng thứ tự (trước 409 LAST_SUPER_ADMIN,
// trước kiểm tra trùng email, tránh lộ thông tin); (2) điều kiện NGUYÊN TỬ trong chính lệnh ghi
// (`roles: { $nin: higherRoleIds }`) để target vừa được gán role cao hơn sau lớp (1) vẫn không bị ghi.
const hierarchyError = () => forbidden(
  'PRIVILEGE_ESCALATION',
  'Bạn không thể thao tác trên người dùng có quyền cao hơn quyền của bạn.',
  [detail('userId', 'TARGET_HAS_HIGHER_PRIVILEGE', 'Người dùng này sở hữu quyền mà bạn không có.')]
);

/** Id các role chứa ÍT NHẤT MỘT quyền mà người gọi không có. */
async function higherPrivilegeRoleIds(actorPermissions) {
  const have = [...new Set(actorPermissions || [])];
  const roles = await Role.find({ permissions: { $elemMatch: { $nin: have } } }).select('_id').lean();
  return roles.map((r) => r._id);
}

/** Ném 403 PRIVILEGE_ESCALATION nếu `target` (user khác) có role vượt quá quyền người gọi. */
async function assertCanManageUser(actorPermissions, target, higherRoleIds) {
  const higher = new Set(higherRoleIds.map(String));
  const blocked = (target.roles || []).filter((r) => higher.has(String(r)));
  if (!blocked.length) return;
  const roles = await Role.find({ _id: { $in: blocked } }).select('permissions').lean();
  assertNoEscalation(actorPermissions, roles.flatMap((r) => r.permissions)); // liệt kê quyền còn thiếu, cùng định dạng BR-02
  throw hierarchyError();
}

/** Lệnh ghi có điều kiện thứ bậc không khớp: user đã bị xóa (404) hay vừa được gán role vượt quyền (403)? */
async function unmatchedWriteError(userId) {
  return (await User.exists({ _id: userId, status: { $ne: 'deleted' } })) ? hierarchyError() : userNotFound();
}

// ---------- Bảo vệ super-admin hoạt động cuối cùng ----------
//
// INVARIANT (BR-04): luôn tồn tại >= 1 user `active` mang role `super-admin`.
//
// Mọi mutation làm GIẢM số super-admin active (khóa user, xóa user, gỡ role super-admin) đi qua
// `guardedSuperAdminMutation`, có hai chế độ (SUPER_ADMIN_GUARD_MODE = auto | transaction | lock):
//
// 1) `transaction` (BẮT BUỘC cho production; cần replica set/Atlas — tự chọn khi `auto` phát hiện được).
//    Một transaction (snapshot) gồm: (a) ghi vào document guard CHUNG `locks/super-admin-guard:txn`
//    ($inc version), (b) đếm super-admin khác còn active, (c) ghi thay đổi. Bước (a) là chìa khóa:
//    snapshot isolation KHÔNG chống được write-skew (A đọc thấy B active rồi khóa A; B đọc thấy A
//    active rồi khóa B; hai tập ghi rời nhau nên cả hai commit => 0 super-admin). Vì mọi transaction
//    đều ghi cùng một document guard, hai transaction chồng lấn luôn xung đột ghi: DB hủy một bên
//    (TransientTransactionError), bên đó chạy lại từ đầu, đọc lại trạng thái đã commit và bị từ chối.
//    => kiểm tra số lượng và ghi thay đổi là MỘT đơn vị nguyên tử, tuần tự hóa (serializable) ở phía DB.
//    Không phụ thuộc đồng hồ, TTL, hay việc process có bị treo/chết: process treo giữ transaction mở sẽ bị
//    hủy khi quá hạn (transactionLifetimeLimitSeconds) và lệnh ghi muộn của nó bị DB từ chối.
//
// 2) `lock` (CHỈ cho dev/test trên MongoDB standalone; production bị chặn khi khởi động, xem initGuard).
//    Không có transaction nên KHÔNG thể ghi nguyên tử kèm kiểm tra nhiều document. Dùng lease (giờ DB,
//    heartbeat, owner) để giảm chồng lấn, và sau khi ghi MỌI bên giảm super-admin đều đếm lại, nếu còn 0
//    thì hoàn tác phần của mình. Lập luận: nếu hai thao tác ghi xong mà kết quả là 0, thì bên đếm SAU
//    CÙNG thấy cả hai lệnh ghi (mỗi bên đếm sau khi ghi của chính nó) nên bên đó hoàn tác. LƯU Ý: bản
//    trước chỉ cho bên ĐÃ MẤT KHÓA đếm; bên đang giữ khóa bỏ qua nên interleaving
//    "A(stale) ghi+đếm xong -> B(giữ khóa) ghi" làm số này về 0 (finding F1). Chế độ này vẫn KHÔNG chống
//    được process chết giữa lệnh ghi và bước hoàn tác, nên không được dùng cho production.
//
// YÊU CẦU: MongoDB >= 4.2; chế độ transaction cần replica set (Atlas luôn là replica set), đọc/ghi primary.
const EPOCH = new Date(0);
const LOCK_ID = 'super-admin-guard';
const LOCK_TTL_MS = 10000;
const LOCK_WAIT_MS = 5000;
const GUARDED_OP_MAX_MS = 5000; // maxTimeMS cho truy vấn/ghi trong critical section
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const locks = () => mongoose.connection.collection('locks');
const leaseLost = () => new AppError(503, 'SERVICE_BUSY', 'Thao tác bị gián đoạn do mất quyền giữ khóa, vui lòng thử lại.');

/**
 * Một lần thử lấy khóa. true = đã lấy được; false = đang bị bên khác giữ (chưa hết hạn).
 * Một thao tác nguyên tử duy nhất: pipeline chỉ đổi owner/expiresAt khi khóa chưa có hoặc đã
 * hết hạn theo `$$NOW` của DB; sau đó so `owner` trả về để biết mình có thắng không.
 * (`$expr` không được phép trong upsert nên điều kiện nằm trong pipeline.)
 */
async function tryAcquire(owner, ttlMs) {
  const expired = { $lte: [{ $ifNull: ['$expiresAt', EPOCH] }, '$$NOW'] };
  try {
    const doc = await locks().findOneAndUpdate(
      { _id: LOCK_ID },
      [{
        $set: {
          owner: { $cond: [expired, owner, '$owner'] },
          acquiredAt: { $cond: [expired, '$$NOW', '$acquiredAt'] },
          expiresAt: { $cond: [expired, { $add: ['$$NOW', ttlMs] }, '$expiresAt'] },
        },
      }],
      { upsert: true, returnDocument: 'after' }
    );
    return !!doc && doc.owner === owner;
  } catch (err) {
    // Hai upsert cùng tạo document lần đầu: bên thua nhận E11000 => coi như đang bị giữ, thử lại.
    if (err && err.code === 11000) return false;
    throw err;
  }
}

/** Gia hạn nếu và chỉ nếu `owner` vẫn là chủ khóa (nguyên tử). */
async function renewLease(owner, ttlMs) {
  const res = await locks().updateOne(
    { _id: LOCK_ID, owner },
    [{ $set: { expiresAt: { $add: ['$$NOW', ttlMs] } } }]
  );
  return res.matchedCount === 1;
}

async function holdsLease(owner) {
  return (await locks().countDocuments({ _id: LOCK_ID, owner }, { limit: 1 })) === 1;
}

async function acquireLock(owner, ttlMs, waitMs) {
  // Đồng hồ cục bộ chỉ dùng để giới hạn thời gian CHỜ của request, không quyết định hạn khóa.
  const deadline = Date.now() + waitMs;
  for (let attempt = 0; ; attempt += 1) {
    if (await tryAcquire(owner, ttlMs)) return;
    if (Date.now() > deadline) {
      throw new AppError(503, 'SERVICE_BUSY', 'Hệ thống đang bận, vui lòng thử lại sau.');
    }
    const cap = Math.min(100, 10 * 2 ** Math.min(attempt, 4));
    await sleep(cap / 2 + Math.random() * (cap / 2));
  }
}

const activeSections = new Set();

/**
 * Chạy `fn(lock)` độc quyền. `lock.assertHeld()` gia hạn + xác nhận còn giữ khóa (ném
 * 503 nếu đã mất); `lock.isHeld()` chỉ kiểm tra. Có thể truyền opts {ttlMs, waitMs,
 * heartbeatMs} (heartbeatMs=0 tắt heartbeat) — chủ yếu cho test.
 */
function withSuperAdminLock(fn, opts = {}) {
  const ttlMs = opts.ttlMs ?? LOCK_TTL_MS;
  const waitMs = opts.waitMs ?? LOCK_WAIT_MS;
  const heartbeatMs = opts.heartbeatMs ?? Math.floor(ttlMs / 3);
  const owner = crypto.randomUUID();

  const run = (async () => {
    await acquireLock(owner, ttlMs, waitMs);
    let lost = false;
    let timer = null;
    if (heartbeatMs > 0) {
      timer = setInterval(() => {
        renewLease(owner, ttlMs).then((ok) => {
          if (!ok) { lost = true; clearInterval(timer); }
        }, () => { /* lỗi tạm thời: thử lại ở nhịp sau; mất khóa thật sẽ bị phát hiện ở assertHeld/isHeld */ });
      }, heartbeatMs);
      if (timer.unref) timer.unref();
    }
    const lock = {
      owner,
      ttlMs,
      async assertHeld() {
        if (lost || !(await renewLease(owner, ttlMs))) { lost = true; throw leaseLost(); }
      },
      async isHeld() {
        return !lost && holdsLease(owner);
      },
    };
    try {
      return await fn(lock);
    } finally {
      if (timer) clearInterval(timer);
      try {
        // Chỉ xóa khóa của chính mình; nếu đã bị thu hồi thì không đụng tới khóa của người khác.
        await locks().deleteOne({ _id: LOCK_ID, owner });
      } catch (err) {
        // Không để lỗi release che mất kết quả/lỗi gốc; khóa sẽ tự hết hạn sau TTL.
        console.error('[LOCK_RELEASE_FAILED]', err && err.message);
      }
    }
  })();

  activeSections.add(run);
  run.then(() => activeSections.delete(run), () => activeSections.delete(run));
  return run;
}

/** Chờ các critical section đang chạy kết thúc (dùng khi shutdown), tối đa timeoutMs. */
async function drainLocks(timeoutMs = 8000) {
  if (!activeSections.size) return;
  await Promise.race([Promise.allSettled([...activeSections]), sleep(timeoutMs)]);
}

const superRoleId = async (session) => {
  const role = await Role.findOne({ code: 'super-admin' }).select('_id').session(session || null).maxTimeMS(GUARDED_OP_MAX_MS).lean();
  return role ? role._id : null;
};

const countActiveSuperAdmins = async (session) => {
  const id = await superRoleId(session);
  if (!id) return 0;
  return User.countDocuments({ status: 'active', roles: id }).session(session || null).maxTimeMS(GUARDED_OP_MAX_MS);
};

/**
 * Gọi BÊN TRONG withSuperAdminLock, ngay trước thao tác làm `userId` mất tư cách
 * super-admin active (khóa / xóa / gỡ role super-admin). Ném 409 LAST_SUPER_ADMIN nếu đó là
 * người cuối. Trả về true nếu `userId` hiện là super-admin active (tức thao tác sắp tới làm
 * GIẢM số super-admin), false nếu không.
 */
async function assertNotLastSuperAdmin(userId, session) {
  const roleId = await superRoleId(session);
  if (!roleId) return false;
  const isActiveSuper = await User.exists({ _id: userId, status: 'active', roles: roleId }).session(session || null).maxTimeMS(GUARDED_OP_MAX_MS);
  if (!isActiveSuper) return false;
  const others = await User.countDocuments({ _id: { $ne: userId }, status: 'active', roles: roleId }).session(session || null).maxTimeMS(GUARDED_OP_MAX_MS);
  if (others === 0) {
    throw conflict('LAST_SUPER_ADMIN', 'Không thể thực hiện: đây là super-admin hoạt động cuối cùng của hệ thống.');
  }
  return true;
}

const lastSuperAdminError = () =>
  conflict('LAST_SUPER_ADMIN', 'Không thể thực hiện: đây là super-admin hoạt động cuối cùng của hệ thống.');

// ----- Phát hiện chế độ -----
let transactionSupport = null;
async function detectTransactionSupport() {
  if (transactionSupport === null) {
    const admin = mongoose.connection.db.admin();
    let hello;
    try { hello = await admin.command({ hello: 1 }); } catch (_) { hello = await admin.command({ isMaster: 1 }); }
    // Transaction cần replica set (có setName) hoặc mongos; standalone thì không.
    transactionSupport = !!(hello.setName || hello.msg === 'isdbgrid');
  }
  return transactionSupport;
}

/** 'transaction' | 'lock'. Đọc SUPER_ADMIN_GUARD_MODE mỗi lần gọi (cho phép test ép chế độ). */
async function resolveGuardMode() {
  const forced = process.env.SUPER_ADMIN_GUARD_MODE;
  if (forced === 'lock') return 'lock';
  const supported = await detectTransactionSupport();
  if (forced === 'transaction') {
    if (!supported) throw new Error('SUPER_ADMIN_GUARD_MODE=transaction nhưng MongoDB không hỗ trợ transaction (cần replica set).');
    return 'transaction';
  }
  return supported ? 'transaction' : 'lock';
}

/**
 * Gọi khi khởi động (sau khi kết nối DB). Production bắt buộc có transaction: nếu không, từ chối chạy
 * (trừ khi chủ dự án chủ động chấp nhận rủi ro bằng ALLOW_NON_TRANSACTIONAL_SUPER_ADMIN_GUARD=true).
 */
async function initGuard() {
  const mode = await resolveGuardMode();
  if (mode === 'transaction') {
    await ensureTxnGuardDoc();
    console.log('[GUARD] Bảo vệ super-admin cuối cùng: TRANSACTION (nguyên tử).');
    return mode;
  }
  const accepted = process.env.ALLOW_NON_TRANSACTIONAL_SUPER_ADMIN_GUARD === 'true';
  if (process.env.NODE_ENV === 'production' && !accepted) {
    throw new Error('MongoDB không hỗ trợ transaction (standalone). Production cần replica set/Atlas để bảo đảm BR-04; '
      + 'chỉ khi chấp nhận rủi ro mới đặt ALLOW_NON_TRANSACTIONAL_SUPER_ADMIN_GUARD=true.');
  }
  console.warn('[GUARD] CẢNH BÁO: chế độ LOCK (không có transaction) — chỉ dùng cho dev/test, KHÔNG bảo đảm BR-04 khi process chết giữa chừng.');
  return mode;
}

// ----- Chế độ transaction -----
const TXN_GUARD_ID = 'super-admin-guard:txn';
const TXN_MAX_MS = 8000;
let txnGuardReady = null;
function ensureTxnGuardDoc() {
  if (!txnGuardReady) {
    txnGuardReady = locks().updateOne({ _id: TXN_GUARD_ID }, { $setOnInsert: { version: 0 } }, { upsert: true })
      .catch((err) => { if (err && err.code === 11000) return; txnGuardReady = null; throw err; });
  }
  return txnGuardReady;
}
const hasLabel = (err, label) => !!err && (typeof err.hasErrorLabel === 'function'
  ? err.hasErrorLabel(label)
  : Array.isArray(err.errorLabels) && err.errorLabels.includes(label));

async function commitWithRetry(session, deadline) {
  for (;;) {
    try {
      await session.commitTransaction();
      return;
    } catch (err) {
      // Kết quả commit không rõ: commit lại là an toàn (idempotent).
      if (hasLabel(err, 'UnknownTransactionCommitResult') && Date.now() < deadline) continue;
      throw err;
    }
  }
}

/**
 * Chạy fn(session) trong một transaction snapshot/majority, tự chạy lại khi bị DB hủy do xung đột
 * (TransientTransactionError), có backoff và giới hạn thời gian. fn phải idempotent (chạy lại từ đầu).
 */
async function runTransaction(fn) {
  await ensureTxnGuardDoc();
  const deadline = Date.now() + TXN_MAX_MS;
  for (let attempt = 0; ; attempt += 1) {
    const session = await mongoose.startSession();
    try {
      session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
      const result = await fn(session);
      await commitWithRetry(session, deadline);
      return result;
    } catch (err) {
      try { if (session.inTransaction()) await session.abortTransaction(); } catch (_) { /* đã bị DB hủy */ }
      if (hasLabel(err, 'TransientTransactionError')) {
        if (Date.now() >= deadline) throw new AppError(503, 'SERVICE_BUSY', 'Hệ thống đang bận, vui lòng thử lại sau.');
        const cap = Math.min(100, 5 * 2 ** Math.min(attempt, 4));
        await sleep(cap / 2 + Math.random() * (cap / 2));
        continue; // chạy lại toàn bộ transaction với snapshot mới
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }
}

async function guardedViaTransaction(userId, { write }) {
  return runTransaction(async (session) => {
    // (a) Ép xung đột ghi giữa MỌI transaction bảo vệ super-admin (chống write-skew).
    await locks().updateOne({ _id: TXN_GUARD_ID }, { $inc: { version: 1 } }, { session });
    // (b) Kiểm tra số super-admin còn lại và (c) ghi, cùng một snapshot, cùng một commit.
    await assertNotLastSuperAdmin(userId, session);
    return write(session);
  });
}

// ----- Chế độ lock (dev/test, standalone) -----
async function guardedViaLock(userId, { write, compensate }, opts) {
  return withSuperAdminLock(async (lock) => {
    const reduces = await assertNotLastSuperAdmin(userId);
    await lock.assertHeld(); // không ghi nếu đã mất khóa (giảm xác suất, KHÔNG phải bảo đảm: kiểm tra và ghi không cùng nguyên tử)

    let result;
    let failure = null;
    try {
      result = await write();
    } catch (err) {
      failure = err; // kết quả ghi không rõ (timeout...) => vẫn phải xác minh bên dưới
    }

    // MỌI bên giảm super-admin đều đếm lại sau khi ghi (không chỉ bên mất khóa — xem F1).
    if (reduces && (await countActiveSuperAdmins()) < 1) {
      await compensate();
      console.error('[SUPER_ADMIN_GUARD] Phát hiện vi phạm BR-04 sau khi ghi; đã hoàn tác thao tác.');
      throw lastSuperAdminError();
    }
    if (failure) throw failure;
    return result;
  }, opts);
}

/**
 * Khuôn mẫu cho mọi mutation có thể giảm số super-admin active.
 *   write(session)  : lệnh ghi duy nhất; PHẢI truyền session vào truy vấn (`.session(session || null)`).
 *   compensate()    : chỉ dùng ở chế độ lock; hoàn tác đúng thay đổi của write().
 * Ném 409 LAST_SUPER_ADMIN nếu thao tác sẽ làm còn 0 super-admin active. Trả kết quả của write().
 */
async function guardedSuperAdminMutation(userId, ops, opts) {
  const mode = await resolveGuardMode();
  if (mode !== 'transaction') return guardedViaLock(userId, ops, opts);
  const run = guardedViaTransaction(userId, ops);
  activeSections.add(run); // để shutdown chờ transaction đang chạy (drainLocks)
  run.then(() => activeSections.delete(run), () => activeSections.delete(run));
  return run;
}

// ---------- Đồng bộ xóa Role với gán Role (không dùng khóa toàn cục) ----------
//
// Vấn đề (M-3): DELETE /roles/:id kiểm tra "chưa ai dùng" rồi mới xóa, còn PUT gán role (và
// POST /users kèm roleIds) có thể chen vào giữa, để lại user tham chiếu role không còn.
//
// Giải pháp: giao thức "đánh dấu - đếm" / "ghi - xác minh" (kiểu Dekker), mọi bước đều là
// thao tác nguyên tử trên MỘT document và đặt đồng bộ hóa NGAY TRÊN document Role, nên đúng
// với nhiều process và không phụ thuộc bộ nhớ của app:
//
//   Xóa:  (1) MARK  : đặt `deletingUntil = $$NOW + lease`, `deletionId` (nguyên tử, chỉ khi
//                      chưa có mark còn hạn);
//         (2) COUNT : đếm user (active/locked) đang giữ role; > 0 => bỏ mark, 409 ROLE_IN_USE;
//         (3) DELETE: deleteOne có điều kiện `deletionId` khớp VÀ mark còn hạn (fencing ngay
//                      trên document bị xóa => treo quá lease thì lệnh xóa tự thất bại);
//         (4) dọn tham chiếu (chỉ còn user đã xóa mềm).
//   Gán:  (1) kiểm tra role tồn tại và KHÔNG đang bị mark (đang mark => chờ);
//         (2) WRITE : $addToSet;
//         (3) VERIFY: đọc lại trạng thái role; nếu đã bị mark/xóa => gỡ tham chiếu vừa thêm,
//                      chờ rồi thử lại (role mất hẳn => 404 ROLE_NOT_FOUND).
//
// Tính đúng: Xóa ghi mark RỒI đọc (đếm); Gán ghi RỒI đọc (verify). Với đọc/ghi tuần tự hóa
// trên primary, ít nhất một bên thấy bên kia: hoặc COUNT thấy tham chiếu (=> 409, role còn),
// hoặc VERIFY thấy mark (=> gán lùi lại). Không thể cùng lúc xóa được role và để lại tham chiếu.
// Mark có hạn nên process chết giữa chừng không làm role kẹt vĩnh viễn.
const ROLE_DELETE_LEASE_MS = 15000;
const ROLE_WAIT_MS = 5000;
const oid = (id) => new mongoose.Types.ObjectId(String(id));
const markActive = { $gt: [{ $ifNull: ['$deletingUntil', EPOCH] }, '$$NOW'] };

/** 'missing' | 'deleting' | 'ok' (theo giờ DB). */
async function roleState(roleId) {
  const [doc] = await Role.collection
    .aggregate([{ $match: { _id: oid(roleId) } }, { $project: { deleting: markActive } }])
    .toArray();
  if (!doc) return 'missing';
  return doc.deleting ? 'deleting' : 'ok';
}

/** Đánh dấu role sắp xóa. Trả deletionId nếu thành công, null nếu role không còn/không xóa được/đã có bên khác đang xóa. */
async function beginRoleDeletion(roleId) {
  const deletionId = crypto.randomUUID();
  const doc = await Role.collection.findOneAndUpdate(
    { _id: oid(roleId), isSystem: false, $expr: { $lte: [{ $ifNull: ['$deletingUntil', EPOCH] }, '$$NOW'] } },
    [{ $set: { deletionId, deletingUntil: { $add: ['$$NOW', ROLE_DELETE_LEASE_MS] } } }],
    { returnDocument: 'after' }
  );
  return doc ? deletionId : null;
}

async function abortRoleDeletion(roleId, deletionId) {
  await Role.collection.updateOne({ _id: oid(roleId), deletionId }, { $unset: { deletingUntil: '', deletionId: '' } });
}

/** Xóa role nếu mark của `deletionId` còn hợp lệ ngay tại thời điểm xóa. true nếu đã xóa. */
async function finishRoleDeletion(roleId, deletionId) {
  const res = await Role.collection.deleteOne({
    _id: oid(roleId),
    isSystem: false,
    deletionId,
    $expr: { $gt: ['$deletingUntil', '$$NOW'] },
  });
  return res.deletedCount === 1;
}

/**
 * Gán role cho user (idempotent). Trả {matchedCount, added}: matchedCount=0 nếu user đã bị xóa;
 * added=true nếu CHÍNH lần ghi này thêm tham chiếu (false nếu user đã có role từ trước).
 * (Không dùng modifiedCount vì timestamps của Mongoose luôn $set updatedAt => modifiedCount luôn 1.)
 * Ném 404 ROLE_NOT_FOUND nếu role không còn; 503 SERVICE_BUSY nếu role bị khóa xóa quá lâu.
 */
async function assignRoleRef(userId, roleId) {
  const deadline = Date.now() + ROLE_WAIT_MS;
  for (let attempt = 0; ; attempt += 1) {
    const before = await roleState(roleId);
    if (before === 'missing') throw roleNotFound();
    if (before === 'ok') {
      const prior = await User.findOneAndUpdate(
        { _id: userId, status: { $ne: 'deleted' } },
        { $addToSet: { roles: oid(roleId) } },
        { returnDocument: 'before', projection: { roles: 1 } }
      ).lean();
      if (!prior) return { matchedCount: 0, added: false };
      const added = !(prior.roles || []).some((r) => String(r) === String(roleId));
      const result = { matchedCount: 1, added };
      const after = await roleState(roleId); // VERIFY sau khi ghi
      if (after === 'ok') return result;
      // Role vừa bị đánh dấu/xóa: chỉ gỡ tham chiếu do CHÍNH lần ghi này thêm vào.
      if (added) {
        await User.updateOne({ _id: userId }, { $pull: { roles: oid(roleId) } });
      }
      if (after === 'missing') throw roleNotFound();
    }
    if (Date.now() > deadline) {
      throw new AppError(503, 'SERVICE_BUSY', 'Vai trò đang được xử lý bởi yêu cầu khác, vui lòng thử lại sau.');
    }
    const cap = Math.min(100, 10 * 2 ** Math.min(attempt, 3));
    await sleep(cap / 2 + Math.random() * (cap / 2));
  }
}

/** Trả mảng {id,state} của role không dùng được ngay (missing/deleting). */
async function unusableRoles(roleIds) {
  const out = [];
  for (const id of roleIds) {
    const state = await roleState(id);
    if (state !== 'ok') out.push({ id: String(id), state });
  }
  return out;
}

/**
 * Dùng cho POST /users kèm roleIds: giống assignRoleRef, nếu role chỉ đang bị đánh dấu xóa
 * (xóa có thể còn bị hủy) thì CHỜ cho tới khi nó hoặc biến mất hoặc được mở lại. Trả mảng
 * role còn không dùng được sau khi chờ ('missing', hoặc 'deleting' nếu quá thời gian chờ).
 */
async function settleRoles(roleIds) {
  const deadline = Date.now() + ROLE_WAIT_MS;
  for (let attempt = 0; ; attempt += 1) {
    const blocked = await unusableRoles(roleIds);
    if (!blocked.some((b) => b.state === 'deleting') || Date.now() > deadline) return blocked;
    const cap = Math.min(100, 10 * 2 ** Math.min(attempt, 3));
    await sleep(cap / 2 + Math.random() * (cap / 2));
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
  guardedSuperAdminMutation,
  higherPrivilegeRoleIds,
  assertCanManageUser,
  unmatchedWriteError,
  initGuard,
  drainLocks,
  GUARDED_OP_MAX_MS,
  beginRoleDeletion,
  abortRoleDeletion,
  finishRoleDeletion,
  assignRoleRef,
  unusableRoles,
  settleRoles,
};
