'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
// Đăng ký đủ 3 model trước khi dùng populate (User.roles -> Role).
require('./models/Permission');
require('./models/Role');
require('./models/User');
const authRoutes = require('./routes/auth');
const usersRoutes = require('./routes/users');
const rolesRoutes = require('./routes/roles');
const permissionsRoutes = require('./routes/permissions');
const { errorHandler, notFoundHandler, sendOk, sendError } = require('./utils/http');
const { drainLocks, initGuard } = require('./utils/rbac');

const REQUIRED_ENV = ['MONGODB_URI', 'JWT_SECRET', 'ACCESS_TOKEN_TTL'];

function validateEnv() {
  const missing = REQUIRED_ENV.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Thiếu biến môi trường: ${missing.join(', ')}`);
  }
  const ttl = Number(process.env.ACCESS_TOKEN_TTL);
  if (!Number.isInteger(ttl) || ttl <= 0) {
    throw new Error('ACCESS_TOKEN_TTL phải là số nguyên dương (giây).');
  }
  // Chặn chạy nhầm với placeholder copy nguyên từ .env.example (giá trị công khai, không phải secret).
  const placeholders = ['MONGODB_URI', 'JWT_SECRET'].filter((k) => /^<.*>$/.test(process.env[k].trim()));
  if (placeholders.length) {
    throw new Error(`Biến môi trường còn là placeholder, hãy điền giá trị thật: ${placeholders.join(', ')}`);
  }
  if (process.env.JWT_SECRET.length < 16) {
    throw new Error('JWT_SECRET quá ngắn (khuyến nghị >= 32 ký tự ngẫu nhiên).');
  }
}

const parseOrigins = (value) =>
  (value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.use(
    cors({
      origin: parseOrigins(process.env.CORS_ORIGINS),
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      exposedHeaders: ['Location'],
    })
  );
  app.use(express.json({ limit: '100kb' }));

  // Health check nằm ngoài /api/v1 để không ảnh hưởng API contract.
  app.get('/health', (req, res) => {
    if (mongoose.connection.readyState !== 1) {
      return sendError(res, 503, 'SERVICE_UNAVAILABLE', 'Dịch vụ chưa sẵn sàng.');
    }
    return sendOk(res, { status: 'ok' });
  });

  app.use('/api/v1', authRoutes);
  app.use('/api/v1/users', usersRoutes);
  app.use('/api/v1/roles', rolesRoutes);
  app.use('/api/v1/permissions', permissionsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

async function start() {
  validateEnv();

  // Chỉ nhận request sau khi DB đã kết nối thành công.
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  console.log('[DB] Kết nối MongoDB thành công.');
  await initGuard(); // production: bắt buộc có transaction (replica set/Atlas), nếu không thì từ chối chạy

  const app = createApp();
  const port = Number(process.env.PORT) || 3001;
  const server = app.listen(port, (err) => {
    if (err) {
      console.error('[SERVER] Không thể lắng nghe cổng:', err.message);
      process.exit(1);
    }
    console.log(`[SERVER] Đang chạy tại http://localhost:${port}`);
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close();
    if (server.closeIdleConnections) server.closeIdleConnections();
    // Chờ các critical section (khóa super-admin) đang chạy xong để không bỏ lại lệnh ghi dở/khóa mồ côi.
    await drainLocks(8000);
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  start().catch((err) => {
    console.error('[STARTUP_ERROR]', err.message);
    process.exit(1);
  });
}

module.exports = { createApp, start };
