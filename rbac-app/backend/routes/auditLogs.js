'use strict';

const express = require('express');
const AuditLog = require('../models/AuditLog');
const { authenticate } = require('../middleware/auth');
const { sendList } = require('../utils/http');
const rbac = require('../utils/rbac');

const router = express.Router();
router.use(authenticate);

// GET /api/v1/audit-logs?action=LOGIN&q=admin&page=1&limit=10
router.get('/', async (req, res) => {
  const { page, limit, skip } = rbac.parsePagination(req.query, { defaultLimit: 10 });
  const canReadAll = req.permissions.includes('users:read') || req.permissions.includes('roles:read');
  const filter = canReadAll ? {} : { actorId: req.user._id };

  const action = rbac.queryString(req.query, 'action');
  if (action !== undefined && action.trim()) {
    filter.action = action.trim();
  }

  const q = rbac.queryString(req.query, 'q');
  if (q !== undefined && q.trim()) {
    const term = q.trim();
    if (term.length < 2) throw rbac.invalidQuery('q', 'q phải có ít nhất 2 ký tự.');
    const re = new RegExp(rbac.escapeRegex(term), 'i');
    filter.$or = [{ actorEmail: re }, { summary: re }, { action: re }];
  }

  const [items, totalItems] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
    AuditLog.countDocuments(filter),
  ]);
  return sendList(res, items.map((l) => l.toJSON()), rbac.buildMeta(page, limit, totalItems));
});

module.exports = router;
