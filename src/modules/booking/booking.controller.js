const pool = require('../../../config/db');
const { writeAuditLog } = require('../../helpers/auditLogger');
const {
  parseTimeToMinutes,
  hitungDurasiDanBiaya,
} = require('../../helpers/tarifCalculator');

function formatKodeBooking(id) {
  return `BK-${String(id).padStart(6, '0')}`;
}

function isValidTimeFormat(val) {
  return /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(String(val || '').trim());
}

function normalizeTime(val) {
  const str = String(val).trim();
  return str.length === 5 ? `${str}:00` : str;
}

async function previewBooking(req, res, next) {
  try {
    const { lapangan_id, tanggal, jam_mulai, jam_selesai } = req.query;
    const lapanganId = Number(lapangan_id);

    if (!lapangan_id || !tanggal || !jam_mulai || !jam_selesai) {
      return res.status(400).json({
        message: 'lapangan_id, tanggal, jam_mulai, dan jam_selesai wajib diisi',
      });
    }
    if (!Number.isInteger(lapanganId) || lapanganId < 1) {
      return res.status(400).json({ message: 'lapangan_id harus berupa bilangan bulat positif' });
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal))) {
      return res.status(400).json({ message: 'Format tanggal harus YYYY-MM-DD' });
    }

    if (!isValidTimeFormat(jam_mulai) || !isValidTimeFormat(jam_selesai)) {
      return res.status(400).json({ message: 'Format jam harus HH:MM atau HH:MM:SS' });
    }

    const [lapRows] = await pool.query(
      'SELECT * FROM lapangan WHERE id = ? LIMIT 1',
      [lapanganId]
    );

    if (lapRows.length === 0) {
      return res.status(404).json({ message: 'Lapangan tidak ditemukan' });
    }

    const [tarifRows] = await pool.query(
      'SELECT tipe_hari, pakai_lampu, harga_per_jam FROM tarif WHERE lapangan_id = ?',
      [lapanganId]
    );

    let hasil;
    try {
      hasil = hitungDurasiDanBiaya({
        tanggal,
        jamMulai: normalizeTime(jam_mulai),
        jamSelesai: normalizeTime(jam_selesai),
        tarifList: tarifRows,
      });
    } catch (err) {
      return res.status(400).json({ message: err.message });
    }

    return res.json({ data: hasil });
  } catch (err) {
    next(err);
  }
}

async function createBooking(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const actor = req.session.user;
    const { lapangan_id, tanggal, jam_mulai, jam_selesai } = req.body;
    const lapanganId = Number(lapangan_id);

    if (!lapangan_id || !tanggal || !jam_mulai || !jam_selesai) {
      return res.status(400).json({
        message: 'lapangan_id, tanggal, jam_mulai, dan jam_selesai wajib diisi',
      });
    }
    if (!Number.isInteger(lapanganId) || lapanganId < 1) {
      return res.status(400).json({ message: 'lapangan_id harus berupa bilangan bulat positif' });
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal))) {
      return res.status(400).json({ message: 'Format tanggal harus YYYY-MM-DD' });
    }

    if (!isValidTimeFormat(jam_mulai) || !isValidTimeFormat(jam_selesai)) {
      return res.status(400).json({ message: 'Format jam harus HH:MM atau HH:MM:SS' });
    }

    // Penyewa dan petugas sama-sama membuat booking untuk akunnya sendiri
    if (!['penyewa', 'petugas'].includes(actor.role)) {
      return res.status(403).json({
        message: 'Hanya penyewa atau petugas yang dapat membuat booking',
      });
    }
    const targetUserId = actor.id;

    const normMulai = normalizeTime(jam_mulai);
    const normSelesai = normalizeTime(jam_selesai);
    const reqStartMin = parseTimeToMinutes(normMulai);
    const reqEndMin = parseTimeToMinutes(normSelesai);

    await conn.beginTransaction();

    // Pastikan akun pembuat booking ada
    const [userRows] = await conn.query(
      'SELECT id, nama, role FROM users WHERE id = ? LIMIT 1',
      [targetUserId]
    );
    if (userRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Akun pembuat booking tidak ditemukan' });
    }

    // Lock baris lapangan agar tidak terjadi race condition saat booking bersamaan
    const [lapRows] = await conn.query(
      'SELECT * FROM lapangan WHERE id = ? FOR UPDATE',
      [lapanganId]
    );
    if (lapRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Lapangan tidak ditemukan' });
    }

    const lapangan = lapRows[0];
    if (lapangan.status !== 'aktif') {
      await conn.rollback();
      return res.status(400).json({
        message: `Lapangan sedang berstatus "${lapangan.status}" dan tidak dapat dibooking`,
      });
    }

    const bukaMin = parseTimeToMinutes(lapangan.jam_buka);
    const tutupMin = parseTimeToMinutes(lapangan.jam_tutup);
    if (reqStartMin < bukaMin || reqEndMin > tutupMin || reqEndMin <= reqStartMin) {
      await conn.rollback();
      return res.status(400).json({
        message: `Jam booking harus di antara jam buka (${lapangan.jam_buka}) dan jam tutup (${lapangan.jam_tutup})`,
      });
    }

    // Cek jadwal bentrok pada lapangan & tanggal yang sama (abaikan booking yang dibatalkan)
    const [bentrokRows] = await conn.query(
      `SELECT id, jam_mulai, jam_selesai, status
       FROM booking
       WHERE lapangan_id = ?
         AND tanggal = ?
         AND status <> 'dibatalkan'
         AND jam_mulai < ?
         AND jam_selesai > ?
       FOR UPDATE`,
      [lapanganId, tanggal, normSelesai, normMulai]
    );

    if (bentrokRows.length > 0) {
      await conn.rollback();
      return res.status(409).json({
        message: 'Jadwal bentrok: lapangan sudah dibooking pada tanggal dan rentang jam tersebut',
        bentrok_dengan: bentrokRows,
      });
    }

    const [tarifRows] = await conn.query(
      'SELECT tipe_hari, pakai_lampu, harga_per_jam FROM tarif WHERE lapangan_id = ?',
      [lapanganId]
    );

    let hargaBooking;
    try {
      hargaBooking = hitungDurasiDanBiaya({
        tanggal,
        jamMulai: normMulai,
        jamSelesai: normSelesai,
        tarifList: tarifRows,
      });
    } catch (err) {
      await conn.rollback();
      return res.status(400).json({ message: err.message });
    }
    const { durasi_jam, total_biaya } = hargaBooking;

    const statusAwal = 'menunggu_pembayaran';
    const dibuatOleh = actor.role === 'petugas' ? actor.id : null;

    const [insertRes] = await conn.query(
      `INSERT INTO booking
         (user_id, dibuat_oleh, lapangan_id, tanggal, jam_mulai, jam_selesai, durasi_jam, total_biaya, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        targetUserId,
        dibuatOleh,
        lapanganId,
        tanggal,
        normMulai,
        normSelesai,
        durasi_jam,
        total_biaya,
        statusAwal,
      ]
    );

    const bookingId = insertRes.insertId;

    await writeAuditLog({
      userId: actor.id,
      aksi: 'booking',
      bookingId,
      executor: conn,
    });

    await conn.commit();

    return res.status(201).json({
      message: 'Booking berhasil dibuat',
      data: {
        id: bookingId,
        kode_booking: formatKodeBooking(bookingId),
        user_id: targetUserId,
        dibuat_oleh: dibuatOleh,
        nama_penyewa: userRows[0].nama,
        lapangan_id: lapanganId,
        nama_lapangan: lapangan.nama,
        tanggal,
        jam_mulai: normMulai,
        jam_selesai: normSelesai,
        durasi_jam,
        total_biaya,
        status: statusAwal,
      },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

async function listBookings(req, res, next) {
  try {
    const actor = req.session.user;
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = (page - 1) * limit;
    const { status, tanggal, lapangan_id, dibuat_oleh } = req.query;

    const whereClauses = [];
    const params = [];

    if (actor.role === 'penyewa') {
      whereClauses.push('b.user_id = ?');
      params.push(actor.id);
    }

    if (dibuat_oleh !== undefined) {
      if (dibuat_oleh !== 'saya' || actor.role !== 'petugas') {
        return res.status(400).json({ message: 'Filter pembuat booking tidak valid' });
      }
      whereClauses.push('b.dibuat_oleh = ?');
      params.push(actor.id);
    }

    if (status) {
      whereClauses.push('b.status = ?');
      params.push(status);
    }

    if (tanggal) {
      whereClauses.push('b.tanggal = ?');
      params.push(tanggal);
    }

    if (lapangan_id) {
      whereClauses.push('b.lapangan_id = ?');
      params.push(Number(lapangan_id));
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM booking b ${whereSql}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT
         b.id,
         b.user_id,
         b.dibuat_oleh,
         u.nama AS nama_penyewa,
         b.lapangan_id,
         l.nama AS nama_lapangan,
         l.gambar AS gambar_lapangan,
         j.nama AS jenis_lapangan,
         b.tanggal,
         b.jam_mulai,
         b.jam_selesai,
         b.durasi_jam,
         b.total_biaya,
         b.status,
         b.created_at
       FROM booking b
       JOIN users u ON u.id = b.user_id
       JOIN lapangan l ON l.id = b.lapangan_id
       JOIN jenis_lapangan j ON j.id = l.jenis_id
       ${whereSql}
       ORDER BY b.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const data = rows.map((row) => ({
      ...row,
      kode_booking: formatKodeBooking(row.id),
    }));

    const total = Number(countRows[0].total);

    return res.json({
      data,
      pagination: {
        page,
        limit,
        total,
        total_pages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getBuktiBooking(req, res, next) {
  try {
    const actor = req.session.user;
    const { id } = req.params;

    const [rows] = await pool.query(
      `SELECT
         b.id,
         b.user_id,
         b.dibuat_oleh,
         u.nama AS nama_penyewa,
         u.no_hp,
         b.lapangan_id,
         l.nama AS nama_lapangan,
         l.gambar AS gambar_lapangan,
         j.nama AS jenis_lapangan,
         b.tanggal,
         b.jam_mulai,
         b.jam_selesai,
         b.durasi_jam,
         b.total_biaya,
         b.status,
         b.created_at
       FROM booking b
       JOIN users u ON u.id = b.user_id
       JOIN lapangan l ON l.id = b.lapangan_id
       JOIN jenis_lapangan j ON j.id = l.jenis_id
       WHERE b.id = ?
       LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Data booking tidak ditemukan' });
    }

    const booking = rows[0];

    if (actor.role === 'penyewa' && booking.user_id !== actor.id) {
      return res.status(403).json({ message: 'Anda tidak berhak melihat bukti booking ini' });
    }

    return res.json({
      data: {
        ...booking,
        kode_booking: formatKodeBooking(booking.id),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function verifikasiBooking(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const actor = req.session.user;
    const { id } = req.params;

    await conn.beginTransaction();

    const [rows] = await conn.query(
      'SELECT * FROM booking WHERE id = ? FOR UPDATE',
      [id]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Booking tidak ditemukan' });
    }

    const booking = rows[0];
    if (booking.status !== 'menunggu_pembayaran') {
      await conn.rollback();
      return res.status(400).json({
        message: `Booking hanya bisa diverifikasi saat berstatus "menunggu_pembayaran" (status saat ini: ${booking.status})`,
      });
    }

    await conn.query(
      `UPDATE booking SET status = 'terverifikasi' WHERE id = ?`,
      [id]
    );

    await writeAuditLog({
      userId: actor.id,
      aksi: 'booking',
      bookingId: Number(id),
      executor: conn,
    });

    await conn.commit();

    return res.json({
      message: 'Booking berhasil diverifikasi',
      data: {
        id: Number(id),
        kode_booking: formatKodeBooking(id),
        status: 'terverifikasi',
      },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

async function konfirmasiPembayaran(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const actor = req.session.user;
    const { id } = req.params;

    await conn.beginTransaction();

    const [rows] = await conn.query(
      'SELECT * FROM booking WHERE id = ? FOR UPDATE',
      [id]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Booking tidak ditemukan' });
    }

    const booking = rows[0];
    const isBookingOwner = ['penyewa', 'petugas'].includes(actor.role)
      && Number(booking.user_id) === Number(actor.id);
    const isCreatingStaff = actor.role === 'petugas'
      && Number(booking.dibuat_oleh) === Number(actor.id);
    if (!isBookingOwner && !isCreatingStaff) {
      await conn.rollback();
      return res.status(403).json({ message: 'Anda tidak berhak membayar booking ini' });
    }
    if (booking.status !== 'terverifikasi') {
      await conn.rollback();
      return res.status(400).json({
        message: `Pembayaran hanya bisa dilakukan untuk booking yang sudah diverifikasi (status saat ini: ${booking.status})`,
      });
    }

    await conn.query(
      `UPDATE booking SET status = 'dikonfirmasi' WHERE id = ?`,
      [id]
    );

    await writeAuditLog({
      userId: actor.id,
      aksi: 'bayar',
      bookingId: Number(id),
      executor: conn,
    });

    await conn.commit();

    return res.json({
      message: 'Pembayaran berhasil',
      data: {
        id: Number(id),
        kode_booking: formatKodeBooking(id),
        status: 'dikonfirmasi',
      },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

async function batalkanBooking(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const actor = req.session.user;
    const { id } = req.params;

    await conn.beginTransaction();

    const [rows] = await conn.query(
      'SELECT * FROM booking WHERE id = ? FOR UPDATE',
      [id]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Booking tidak ditemukan' });
    }

    const booking = rows[0];

    if (actor.role === 'penyewa') {
      if (booking.user_id !== actor.id) {
        await conn.rollback();
        return res.status(403).json({ message: 'Anda tidak berhak membatalkan booking milik orang lain' });
      }
      if (!['menunggu_pembayaran', 'terverifikasi'].includes(booking.status)) {
        await conn.rollback();
        return res.status(400).json({
          message: 'Penyewa hanya dapat membatalkan booking yang belum dibayar',
        });
      }
    } else if (actor.role === 'petugas') {
      if (booking.status === 'selesai' || booking.status === 'dibatalkan') {
        await conn.rollback();
        return res.status(400).json({
          message: `Booking berstatus "${booking.status}" tidak dapat dibatalkan`,
        });
      }
    } else {
      await conn.rollback();
      return res.status(403).json({ message: 'Akses ditolak' });
    }

    await conn.query(
      `UPDATE booking SET status = 'dibatalkan' WHERE id = ?`,
      [id]
    );

    await writeAuditLog({
      userId: actor.id,
      aksi: 'batal',
      bookingId: Number(id),
      executor: conn,
    });

    await conn.commit();

    return res.json({
      message: 'Booking berhasil dibatalkan',
      data: {
        id: Number(id),
        kode_booking: formatKodeBooking(id),
        status: 'dibatalkan',
      },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

async function selesaikanBooking(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const { id } = req.params;

    await conn.beginTransaction();

    const [rows] = await conn.query(
      'SELECT * FROM booking WHERE id = ? FOR UPDATE',
      [id]
    );

    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Booking tidak ditemukan' });
    }

    const booking = rows[0];
    if (booking.status !== 'dikonfirmasi') {
      await conn.rollback();
      return res.status(400).json({
        message: 'Hanya booking berstatus "dikonfirmasi" yang dapat ditandai selesai',
      });
    }

    await conn.query(
      `UPDATE booking SET status = 'selesai' WHERE id = ?`,
      [id]
    );

    await conn.commit();

    return res.json({
      message: 'Booking berhasil ditandai selesai',
      data: {
        id: Number(id),
        kode_booking: formatKodeBooking(id),
        status: 'selesai',
      },
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

module.exports = {
  previewBooking,
  createBooking,
  listBookings,
  getBuktiBooking,
  verifikasiBooking,
  konfirmasiPembayaran,
  batalkanBooking,
  selesaikanBooking,
};