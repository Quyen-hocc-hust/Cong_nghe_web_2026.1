'use strict';

/**
 * Helper phản hồi HTTP thống nhất.
 * Lỗi luôn có dạng: { error: { code, message, details: [{ field, issue, message }] } }
 */

class AppError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// ---------- Success ----------
const sendOk = (res, body, status = 200) => res.status(status).json(body);

const sendCreated = (res, body, location) => {
  if (location) res.set('Location', location);
  return res.status(201).json(body);
};

const sendList = (res, data, meta) => res.status(200).json({ data, meta });

const sendNoContent = (res) => res.status(204).end();

// ---------- Error ----------
const sendError = (res, status, code, message, details = []) =>
  res.status(status).json({ error: { code, message, details } });

// ---------- Error factories (dùng với `throw`) ----------
const badRequest = (code, message, details = []) => new AppError(400, code, message, details);

const validationError = (details = [], message = 'Dữ liệu không hợp lệ.') =>
  new AppError(400, 'VALIDATION_ERROR', message, details);

const unauthorized = (code = 'UNAUTHORIZED', message = 'Bạn chưa đăng nhập hoặc phiên đăng nhập không hợp lệ.') =>
  new AppError(401, code, message);

const forbidden = (code = 'FORBIDDEN', message = 'Bạn không có quyền thực hiện thao tác này.', details = []) =>
  new AppError(403, code, message, details);

const notFound = (code = 'NOT_FOUND', message = 'Không tìm thấy tài nguyên.') =>
  new AppError(404, code, message);

const conflict = (code = 'CONFLICT', message = 'Xung đột dữ liệu.', details = []) =>
  new AppError(409, code, message, details);

// ---------- Handlers ----------
const notFoundHandler = (req, res) =>
  sendError(res, 404, 'ENDPOINT_NOT_FOUND', 'Không tìm thấy đường dẫn yêu cầu.');

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    return sendError(res, err.status, err.code, err.message, err.details);
  }

  // JSON body lỗi cú pháp / quá lớn (body-parser)
  if (err && err.type === 'entity.parse.failed') {
    return sendError(res, 400, 'MALFORMED_JSON', 'Nội dung yêu cầu không phải JSON hợp lệ.', [
      { field: 'body', issue: 'INVALID_JSON', message: 'Nội dung JSON không hợp lệ.' },
    ]);
  }
  if (err && err.type === 'entity.too.large') {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ.', [
      { field: 'body', issue: 'TOO_LARGE', message: 'Nội dung gửi lên quá lớn.' },
    ]);
  }

  // Mongoose validation
  if (err && err.name === 'ValidationError' && err.errors) {
    const details = Object.values(err.errors).map((e) => ({
      field: e.path,
      issue: String(e.kind || 'INVALID').toUpperCase(),
      message: e.message,
    }));
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ.', details);
  }
  if (err && err.name === 'CastError') {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ.', [
      { field: err.path || 'unknown', issue: 'INVALID_FORMAT', message: 'Giá trị không đúng định dạng.' },
    ]);
  }

  // Duplicate key (không lộ chi tiết DB)
  if (err && err.code === 11000) {
    const keys = Object.keys(err.keyPattern || {});
    if (keys.includes('email')) {
      return sendError(res, 409, 'EMAIL_ALREADY_EXISTS', 'Email đã tồn tại.');
    }
    if (keys.includes('code')) {
      return sendError(res, 409, 'ROLE_CODE_EXISTS', 'Mã đã tồn tại.');
    }
    return sendError(res, 409, 'CONFLICT', 'Xung đột dữ liệu.');
  }

  // Lỗi không lường trước: chỉ log phía server, không trả stack/DB info.
  console.error('[UNHANDLED_ERROR]', err);
  return sendError(res, 500, 'INTERNAL_ERROR', 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.');
};

module.exports = {
  AppError,
  sendOk,
  sendCreated,
  sendList,
  sendNoContent,
  sendError,
  badRequest,
  validationError,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  notFoundHandler,
  errorHandler,
};
