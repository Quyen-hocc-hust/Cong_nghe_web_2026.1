'use strict';

const mongoose = require('mongoose');

const ROLE_CODE_REGEX = /^[a-z][a-z0-9-]{2,49}$/;

const roleSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Mã vai trò là bắt buộc.'],
      unique: true,
      immutable: true,
      match: [ROLE_CODE_REGEX, 'Mã vai trò không hợp lệ.'],
    },
    name: {
      type: String,
      required: [true, 'Tên vai trò là bắt buộc.'],
      trim: true,
      minlength: [2, 'Tên vai trò phải từ 2 đến 100 ký tự.'],
      maxlength: [100, 'Tên vai trò phải từ 2 đến 100 ký tự.'],
    },
    description: { type: String, default: null },
    isSystem: { type: Boolean, default: false, immutable: true },
    permissions: { type: [String], default: [] },
    // Trường nội bộ cho giao thức xóa role an toàn (utils/rbac.js); không bao giờ trả ra API.
    deletingUntil: { type: Date, select: false },
    deletionId: { type: String, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      versionKey: false,
      transform(doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.deletingUntil;
        delete ret.deletionId;
        return ret;
      },
    },
  }
);

const Role = mongoose.models.Role || mongoose.model('Role', roleSchema);
Role.ROLE_CODE_REGEX = ROLE_CODE_REGEX;

module.exports = Role;
