'use strict';

/**
 * Process con cho test: gọi utils/rbac.js THẬT để khóa/xóa một user, có thể "treo" STALL_MS ngay trước lệnh ghi.
 * Env: MONGODB_URI, TARGET_ID, OP=lock|delete, STALL_MS, TTL_MS, HEARTBEAT_MS, SUPER_ADMIN_GUARD_MODE.
 * In đúng một dòng: RESULT {"ok":true} hoặc RESULT {"ok":false,"code":"..."}.
 */
const mongoose = require('mongoose');
const User = require('../../models/User');
const rbac = require('../../utils/rbac');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const id = new mongoose.Types.ObjectId(process.env.TARGET_ID);
  const status = process.env.OP === 'delete' ? 'deleted' : 'locked';
  const stall = Number(process.env.STALL_MS || 0);
  let out;
  try {
    await rbac.guardedSuperAdminMutation(id, {
      write: async (session) => {
        if (stall) await sleep(stall);
        return User.updateOne({ _id: id }, { $set: { status } }).session(session || null);
      },
      compensate: () => User.updateOne({ _id: id, status }, { $set: { status: 'active' } }),
    }, {
      ttlMs: Number(process.env.TTL_MS || 10000),
      heartbeatMs: process.env.HEARTBEAT_MS === undefined ? undefined : Number(process.env.HEARTBEAT_MS),
      waitMs: 15000,
    });
    out = { ok: true };
  } catch (err) {
    out = { ok: false, code: err.code || err.name, message: err.message };
  }
  console.log(`RESULT ${JSON.stringify(out)}`);
  await mongoose.disconnect();
})().catch((err) => { console.error(err); process.exit(1); });
