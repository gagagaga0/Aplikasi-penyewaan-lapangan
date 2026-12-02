const express = require('express');
const controller = require('./auditLog.controller');
const { requireRole } = require('../../middlewares/roleMiddleware');

const router = express.Router();

router.get('/', requireRole('admin', 'petugas'), controller.getAuditLogs);

module.exports = router;