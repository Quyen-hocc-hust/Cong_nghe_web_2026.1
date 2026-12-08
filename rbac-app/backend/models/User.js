'use strict';

const mongoose = require('mongoose');

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;
const PHONE_REGEX = /^\+[1-9]\d{7,14}$/;
const PASSWORD_REGEX = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email là bắt buộc.'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, 'Email không hợp lệ.'],
    },
    fullName: {
      type: String,
      required: [true, 'Họ tên là bắt buộc.'],
      trim: true,
      minlength: [2, 'Họ tên phải từ 2 đến 100 ký tự.'],
      maxlength: [100, 'Họ tên phải từ 2 đến 100 ký tự.'],
    },
    phone: {
      type: String,
      default: null,
      match: [PHONE_REGEX, 'Số điện thoại không hợp lệ (định dạng quốc tế, ví dụ +84901234567).'],
    },
    passwordHash: { type: String, required: true, select: false },
    status: {
      type: String,
      enum: { values: ['active', 'locked', 'deleted'], message: 'Trạng thái không hợp lệ.' },
      default: 'active',
    },
    roles: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Role' }],
    lastLoginAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform(doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

/**
 * Dạng trả về API. Nếu `roles` đã populate, trả gọn { id, code, name }.
 * `permissions` (nếu truyền) là mảng quyền hiệu lực đã sắp xếp.
 */
userSchema.methods.toApiJSON = function toApiJSON(permissions) {
  const out = this.toJSON();
  if (this.populated('roles')) {
    out.roles = this.roles.map((r) => ({ id: String(r._id), code: r.code, name: r.name }));
  }
  if (permissions) out.permissions = permissions;
  return out;
};

const User = mongoose.models.User || mongoose.model('User', userSchema);

User.EMAIL_REGEX = EMAIL_REGEX;
User.PHONE_REGEX = PHONE_REGEX;
User.PASSWORD_REGEX = PASSWORD_REGEX;
User.isStrongPassword = (password) => typeof password === 'string' && PASSWORD_REGEX.test(password);

module.exports = User;
