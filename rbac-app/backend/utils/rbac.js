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

// ---------- Bảo vệ super-admin hoạt động cuối cùng ----------
//
// MỤC TIÊU (BR-04): luôn còn >= 1 user `active` mang role `super-admin`.
//
// RÀNG BUỘC MÔI TRƯỜNG: không dùng transaction (MongoDB standalone không hỗ trợ; chưa
// xác minh được môi trường deploy). Vì vậy KHÔNG có cách nào ghi nguyên tử "kiểm tra
// nhiều document rồi sửa một document". Thiết kế dưới đây gồm 4 lớp, mỗi lớp chỉ dựa
// trên thao tác nguyên tử TRÊN MỘT document (`locks/super-admin-guard`):
//
//  1. LEASE theo GIỜ DB. Lấy khóa bằng một `findOneAndUpdate` upsert với pipeline `$$NOW`:
//     "nếu chưa có hoặc expiresAt <= $$NOW thì owner = tôi, expiresAt = $$NOW + TTL".
//     Một thao tác nguyên tử duy nhất nên đúng một bên thắng (so `owner` trả về). Không dùng đồng hồ của app => lệch đồng hồ giữa các process
//     không làm khóa hết hạn sớm (M-1). Khóa hết hạn được thu hồi ngay bởi chính thao
//     tác lấy khóa (không có bước "xóa rồi insert" tách rời).
//  2. HEARTBEAT: trong lúc giữ khóa, gia hạn mỗi TTL/3 bằng `updateOne({_id, owner})`.
//     Critical section chạy lâu (DB chậm) không bị mất khóa chỉ vì quá TTL.
//  3. FENCING bằng owner (UUID duy nhất mỗi lần lấy khóa, đóng vai trò fencing token):
//     owner chỉ bị đổi khi có bên khác lấy khóa và không bao giờ quay lại giá trị cũ.
//     => "owner của document khóa vẫn là tôi" nghĩa là KHÔNG có ai khác từng giữ khóa
//     kể từ lúc tôi lấy. `assertHeld()` (gia hạn + kiểm tra nguyên tử) chạy ngay TRƯỚC
//     lệnh ghi để không ghi khi đã mất khóa.
//  4. XÁC MINH SAU GHI + BÙ TRỪ: một tiến trình có thể bị treo (GC, mạng, failover)
//     NGAY SAU `assertHeld()` lâu hơn TTL rồi mới ghi. Không lớp nào ở trên chặn được
//     việc ghi đó (không có fencing xuyên document). Do đó sau khi ghi ta kiểm tra lại
//     `isHeld()`: nếu còn là owner thì chắc chắn không có chồng lấn; nếu đã mất khóa thì
//     đếm lại super-admin active và HOÀN TÁC thao tác của chính mình nếu còn 0.
//     Chứng minh: hai thao tác chồng lấn A, B đều "ghi rồi đếm"; nếu kết quả cuối là 0 thì
//     bên đếm sau cùng thấy cả hai lệnh ghi => bên đó (và vì nó là bên bị mất khóa, nó
//     luôn đếm) hoàn tác. Bên không mất khóa không cần đếm vì mọi bên mất khóa đều đếm.
//
// INVARIANT được đảm bảo: (a) mọi lệnh ghi làm giảm số super-admin diễn ra khi người ghi
// đang là owner (khi không có treo > TTL giữa assertHeld và ghi) => các critical section
// loại trừ nhau; (b) nếu có treo > TTL gây chồng lấn, hậu quả được phát hiện NGAY SAU
// lệnh ghi và hoàn tác trước khi trả lời client.
//
// GIỚI HẠN (không thể loại bỏ nếu thiếu transaction): giữa lúc ghi của bên bị treo và lúc
// hoàn tác có một khoảng ngắn số super-admin active có thể bằng 0; nếu process chết đúng
// trong khoảng đó thì không hoàn tác được. Hướng dài hạn: chuyển sang transaction khi đã
// xác minh deployment là replica set (Atlas luôn là replica set).
//
// YÊU CẦU: MongoDB >= 4.2 (`$$NOW` trong update pipeline), đọc/ghi qua primary.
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

const superRoleId = async () => {
  const role = await Role.findOne({ code: 'super-admin' }).select('_id').maxTimeMS(GUARDED_OP_MAX_MS).lean();
  return role ? role._id : null;
};

const countActiveSuperAdmins = async () => {
  const id = await superRoleId();
  if (!id) return 0;
  return User.countDocuments({ status: 'active', roles: id }).maxTimeMS(GUARDED_OP_MAX_MS);
};

/**
 * Gọi BÊN TRONG withSuperAdminLock, ngay trước thao tác làm `userId` mất tư cách
 * super-admin active (khóa / xóa / gỡ role super-admin). Ném 409 LAST_SUPER_ADMIN nếu đó là
 * người cuối. Trả về true nếu `userId` hiện là super-admin active (tức thao tác sắp tới làm
 * GIẢM số super-admin), false nếu không.
 */
async function assertNotLastSuperAdmin(userId) {
  const roleId = await superRoleId();
  if (!roleId) return false;
  const isActiveSuper = await User.exists({ _id: userId, status: 'active', roles: roleId }).maxTimeMS(GUARDED_OP_MAX_MS);
  if (!isActiveSuper) return false;
  const others = await User.countDocuments({ _id: { $ne: userId }, status: 'active', roles: roleId }).maxTimeMS(GUARDED_OP_MAX_MS);
  if (others === 0) {
    throw conflict('LAST_SUPER_ADMIN', 'Không thể thực hiện: đây là super-admin hoạt động cuối cùng của hệ thống.');
  }
  return true;
}

/**
 * Khuôn mẫu cho mọi mutation có thể giảm số super-admin active.
 *   write()      : lệnh ghi duy nhất (nên là một updateOne), dùng .maxTimeMS(GUARDED_OP_MAX_MS).
 *   compensate() : hoàn tác đúng thay đổi của write() (chỉ chạy khi phát hiện vi phạm).
 * Trả về kết quả của write().
 */
async function guardedSuperAdminMutation(userId, { write, compensate }, opts) {
  return withSuperAdminLock(async (lock) => {
    const reduces = await assertNotLastSuperAdmin(userId);
    await lock.assertHeld(); // fencing: không ghi nếu đã mất khóa

    let result;
    let failure = null;
    try {
      result = await write();
    } catch (err) {
      failure = err; // kết quả ghi không rõ (timeout...) => vẫn phải xác minh bên dưới
    }

    // Xác minh sau ghi: còn là owner => chắc chắn không chồng lấn. Mất khóa (hoặc ghi lỗi
    // mơ hồ) => đếm lại và hoàn tác nếu vi phạm BR-04.
    if (reduces && (failure || !(await lock.isHeld()))) {
      if ((await countActiveSuperAdmins()) < 1) {
        await compensate();
        console.error('[SUPER_ADMIN_GUARD] Phát hiện chồng lấn khóa; đã hoàn tác thao tác để giữ BR-04.');
        throw conflict('LAST_SUPER_ADMIN', 'Không thể thực hiện: đây là super-admin hoạt động cuối cùng của hệ thống.');
      }
    }
    if (failure) throw failure;
    return result;
  }, opts);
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
  drainLocks,
  GUARDED_OP_MAX_MS,
  beginRoleDeletion,
  abortRoleDeletion,
  finishRoleDeletion,
  assignRoleRef,
  unusableRoles,
  settleRoles,
};
