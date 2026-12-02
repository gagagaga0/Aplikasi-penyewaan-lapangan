const express = require('express');
const controller = require('./lapangan.controller');
const uploadLapangan = require('../../../config/multer');
const { requireRole } = require('../../middlewares/roleMiddleware');

const router = express.Router();

router.get('/', controller.getAll);
router.get('/:id', controller.getById);
router.get('/:id/jadwal', controller.getJadwal);
router.post('/', requireRole('admin'), uploadLapangan.single('gambar'), controller.create);
router.put('/:id', requireRole('admin'), uploadLapangan.single('gambar'), controller.update);
router.delete('/:id', requireRole('admin'), controller.remove);

module.exports = router;