const express = require('express');
const authRoutes = require('./src/modules/auth/auth.routes');
const usersRoutes = require('./src/modules/users/users.routes');
const jenisLapanganRoutes = require('./src/modules/jenis-lapangan/jenisLapangan.routes');
const lapanganRoutes = require('./src/modules/lapangan/lapangan.routes');
const tarifRoutes = require('./src/modules/tarif/tarif.routes');
const bookingRoutes = require('./src/modules/booking/booking.routes');
const laporanRoutes = require('./src/modules/laporan/laporan.routes');
const auditLogRoutes = require('./src/modules/audit-log/auditLog.routes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/jenis-lapangan', jenisLapanganRoutes);
router.use('/lapangan', lapanganRoutes);
router.use('/tarif', tarifRoutes);
router.use('/booking', bookingRoutes);
router.use('/laporan', laporanRoutes);
router.use('/audit-log', auditLogRoutes);

module.exports = router;