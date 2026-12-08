'use strict';

const mongoose = require('mongoose');

const permissionSchema = new mongoose.Schema(
  {
    code: { type: String, required: [true, 'Mã quyền là bắt buộc.'], unique: true, trim: true },
    resource: { type: String, required: [true, 'Resource là bắt buộc.'], trim: true },
    action: { type: String, required: [true, 'Action là bắt buộc.'], trim: true },
    description: { type: String, default: '' },
  },
  {
    toJSON: {
      versionKey: false,
      transform(doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

module.exports = mongoose.models.Permission || mongoose.model('Permission', permissionSchema);
