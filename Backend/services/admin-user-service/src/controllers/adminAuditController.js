const AdminAudit = require('../models/AdminAudit');
const { handleRoute } = require('../utils/adminInput');

// GET /api/admin/audit?action=&targetType=&targetId=&page=&limit=
const getAudit = handleRoute('getAudit', async (req, res) => {
  const filter = {};
  for (const key of ['action', 'targetType', 'targetId']) {
    if (typeof req.query[key] === 'string' && req.query[key]) filter[key] = req.query[key];
  }
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));

  const [entries, total] = await Promise.all([
    AdminAudit.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AdminAudit.countDocuments(filter)
  ]);
  return res.status(200).json({ success: true, total, page, totalPages: Math.ceil(total / limit), entries });
});

module.exports = { getAudit };
