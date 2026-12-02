const express = require('express');
const controller = require('./laporan.controller');
const { requireRole } = require('../../middlewares/roleMiddleware');

const router = express.Router();

router.get('/pendapatan', requireRole('admin'), controller.getRekapPendapatan);
router.get('/pendapatan/export', requireRole('admin'), controller.exportExcel);

module.exports = router;