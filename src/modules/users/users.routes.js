const express = require('express');
const controller = require('./users.controller');
const { requireRole } = require('../../middlewares/roleMiddleware');

const router = express.Router();

// Petugas boleh mengambil daftar penyewa (?role=penyewa) untuk booking atas nama penyewa;
// CRUD penuh user hanya untuk admin
router.get('/', requireRole('admin', 'petugas'), controller.getAll);
router.post('/', requireRole('admin'), controller.create);
router.put('/:id', requireRole('admin'), controller.update);
router.delete('/:id', requireRole('admin'), controller.remove);

module.exports = router;