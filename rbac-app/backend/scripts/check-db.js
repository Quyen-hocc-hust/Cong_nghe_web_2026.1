'use strict';

/**
 * Kiểm tra MongoDB đang kết nối (MONGODB_URI trong .env hoặc biến môi trường) có hỗ trợ transaction không.
 * Chạy:  npm run check:db
 * Không in chuỗi kết nối/credential. Chỉ đọc: không ghi dữ liệu nào (transaction chỉ chạy một lệnh đọc rồi commit).
 * Mã thoát: 0 = hỗ trợ transaction; 2 = không hỗ trợ (standalone) ; 1 = lỗi kết nối.
 */
try { require('dotenv').config(); } catch (_) { /* dotenv không bắt buộc */ }
const mongoose = require('mongoose');

(async () => {
  if (!process.env.MONGODB_URI) { console.error('Thiếu MONGODB_URI.'); process.exit(1); }
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const admin = mongoose.connection.db.admin();
  let hello;
  try { hello = await admin.command({ hello: 1 }); } catch (_) { hello = await admin.command({ isMaster: 1 }); }
  const { version } = await admin.command({ buildInfo: 1 });
  const topology = hello.setName ? `replica set (${hello.setName})` : hello.msg === 'isdbgrid' ? 'sharded (mongos)' : 'standalone';
  const srv = /^mongodb\+srv:/.test(process.env.MONGODB_URI) ? 'có (mongodb+srv)' : 'không';
  console.log(`Phiên bản MongoDB     : ${version}`);
  console.log(`Topology              : ${topology}`);
  console.log(`Dùng SRV (thường Atlas): ${srv}`);
  console.log(`Là primary ghi được   : ${hello.isWritablePrimary || hello.ismaster ? 'có' : 'không'}`);

  let txnOk = false;
  if (hello.setName || hello.msg === 'isdbgrid') {
    const session = await mongoose.startSession();
    try {
      session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
      await mongoose.connection.collection('locks').findOne({}, { session });
      await session.commitTransaction();
      txnOk = true;
    } catch (err) {
      console.log(`Thử transaction       : THẤT BẠI (${err.codeName || err.message})`);
    } finally { await session.endSession(); }
  }
  if (txnOk) console.log('Thử transaction       : THÀNH CÔNG -> chế độ bảo vệ super-admin sẽ là TRANSACTION.');
  else console.log('Thử transaction       : KHÔNG khả dụng -> chỉ chế độ LOCK (dev/test); production sẽ từ chối khởi động.');
  await mongoose.disconnect();
  process.exit(txnOk ? 0 : 2);
})().catch((err) => { console.error('Lỗi kết nối:', err.message); process.exit(1); });
