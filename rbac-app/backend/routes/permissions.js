'use strict';

const express = require('express');
const Permission = require('../models/Permission');
const { authenticate, requirePermission } = require('../middleware/auth');
const { sendList } = require('../utils/http');
const rbac = require('../utils/rbac');

const router = express.Router();
router.use(authenticate);

// GET /api/v1/permissions?resource=users&sort=-code&page=1&limit=100
router.get('/', requirePermission('permissions:read'), async (req, res) => {
  const { page, limit, skip } = rbac.parsePagination(req.query, { defaultLimit: 100 });

  const filter = {};
  const resource = rbac.queryString(req.query, 'resource');
  if (resource !== undefined) {
    if (!resource.trim()) throw rbac.invalidQuery('resource', 'resource không được để trống.');
    filter.resource = resource.trim();
  }

  const sortKey = rbac.queryString(req.query, 'sort');
  let sort = { resource: 1, code: 1 };
  if (sortKey !== undefined) {
    const desc = sortKey.startsWith('-');
    const field = desc ? sortKey.slice(1) : sortKey;
    if (!['resource', 'code'].includes(field)) {
      throw rbac.invalidQuery('sort', 'sort chỉ nhận resource hoặc code (thêm "-" để giảm dần).');
    }
    sort = field === 'resource' ? { resource: desc ? -1 : 1, code: 1 } : { code: desc ? -1 : 1 };
  }

  const [items, totalItems] = await Promise.all([
    Permission.find(filter).sort(sort).skip(skip).limit(limit),
    Permission.countDocuments(filter),
  ]);
  return sendList(res, items.map((p) => p.toJSON()), rbac.buildMeta(page, limit, totalItems));
});

module.exports = router;
