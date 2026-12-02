const express = require('express');
const controller = require('./booking.controller');
const { requireAuth } = require('../../middlewares/authMiddleware');
const { requireRole } = require('../../middlewares/roleMiddleware');

const router = express.Router();

router.get('/preview', requireAuth, controller.previewBooking);
router.get('/', requireAuth, requireRole('penyewa', 'petugas', 'admin'), controller.listBookings);
router.get('/:id/bukti', requireAuth, requireRole('penyewa', 'petugas', 'admin'), controller.getBuktiBooking);
router.post('/', requireAuth, requireRole('penyewa', 'petugas'), controller.createBooking);
router.patch('/:id/verifikasi', requireAuth, requireRole('petugas'), controller.verifikasiBooking);
router.patch('/:id/bayar', requireAuth, requireRole('penyewa', 'petugas'), controller.konfirmasiPembayaran);
router.patch('/:id/batal', requireAuth, requireRole('penyewa', 'petugas'), controller.batalkanBooking);
router.patch('/:id/selesai', requireAuth, requireRole('petugas'), controller.selesaikanBooking);

module.exports = router;