const pool = require('../../../config/db');

const ALLOWED_STATUS = ['aktif', 'nonaktif', 'perbaikan'];

function parseHour(timeStr) {
  // Mendukung format "HH:MM:SS" atau "HH:MM"
  const parts = String(timeStr).split(':');
  return Number(parts[0]);
}

function formatHour(hour) {
  return `${String(hour).padStart(2, '0')}:00:00`;
}

function timeToMinutes(timeStr) {
  const parts = String(timeStr).split(':');
  const h = Number(parts[0] || 0);
  const m = Number(parts[1] || 0);
  const s = Number(parts[2] || 0);
  return h * 60 + m + s / 60;
}

function normalizeTarifRow(tarif) {
  return {
    ...tarif,
    id: Number(tarif.id),
    lapangan_id: Number(tarif.lapangan_id),
    pakai_lampu: Number(tarif.pakai_lampu),
    harga_per_jam: tarif.harga_per_jam === null ? null : Number(tarif.harga_per_jam),
  };
}

async function getAll(req, res, next) {
  try {
    const [lapanganRows] = await pool.query(
      `SELECT
         l.id,
         l.nama,
         l.jenis_id,
         j.nama AS jenis_nama,
         l.gambar,
         l.jam_buka,
         l.jam_tutup,
         l.jam_mulai_lampu,
         l.status
       FROM lapangan l
       JOIN jenis_lapangan j ON j.id = l.jenis_id
       ORDER BY l.id ASC`
    );

    const [tarifRows] = await pool.query(
      `SELECT id, lapangan_id, tipe_hari, pakai_lampu, harga_per_jam
       FROM tarif
       ORDER BY lapangan_id ASC, tipe_hari ASC, pakai_lampu ASC`
    );

    const tarifByLapangan = new Map();
    for (const row of tarifRows) {
      const t = normalizeTarifRow(row);
      if (!tarifByLapangan.has(t.lapangan_id)) {
        tarifByLapangan.set(t.lapangan_id, []);
      }
      tarifByLapangan.get(t.lapangan_id).push(t);
    }

    const data = lapanganRows.map((l) => ({
      ...l,
      tarif: tarifByLapangan.get(l.id) || [],
    }));

    return res.json({ data });
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const { id } = req.params;
    const [rows] = await pool.query(
      `SELECT
         l.id,
         l.nama,
         l.jenis_id,
         j.nama AS jenis_nama,
         l.gambar,
         l.jam_buka,
         l.jam_tutup,
         l.jam_mulai_lampu,
         l.status
       FROM lapangan l
       JOIN jenis_lapangan j ON j.id = l.jenis_id
       WHERE l.id = ?
       LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Lapangan tidak ditemukan' });
    }

    const [tarifRows] = await pool.query(
      `SELECT id, lapangan_id, tipe_hari, pakai_lampu, harga_per_jam
       FROM tarif
       WHERE lapangan_id = ?`,
      [id]
    );

    return res.json({
      data: {
        ...rows[0],
        tarif: tarifRows.map(normalizeTarifRow),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getJadwal(req, res, next) {
  try {
    const { id } = req.params;
    const { tanggal } = req.query;

    if (!tanggal || !/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal))) {
      return res.status(400).json({
        message: 'Parameter tanggal wajib diisi dengan format YYYY-MM-DD',
      });
    }

    const [lapanganRows] = await pool.query(
      `SELECT
         l.id,
         l.nama,
         l.jenis_id,
         j.nama AS jenis_nama,
         l.gambar,
         l.jam_buka,
         l.jam_tutup,
         l.jam_mulai_lampu,
         l.status
       FROM lapangan l
       JOIN jenis_lapangan j ON j.id = l.jenis_id
       WHERE l.id = ?
       LIMIT 1`,
      [id]
    );

    if (lapanganRows.length === 0) {
      return res.status(404).json({ message: 'Lapangan tidak ditemukan' });
    }

    const lapangan = lapanganRows[0];

    const [bookings] = await pool.query(
      `SELECT id, jam_mulai, jam_selesai, status
       FROM booking
       WHERE lapangan_id = ?
         AND tanggal = ?
         AND status <> 'dibatalkan'
       ORDER BY jam_mulai ASC`,
      [id, tanggal]
    );

    const jamBuka = parseHour(lapangan.jam_buka);
    const jamTutup = parseHour(lapangan.jam_tutup);
    const slots = [];

    for (let h = jamBuka; h < jamTutup; h++) {
      const slotStart = formatHour(h);
      const slotEnd = formatHour(h + 1);
      const slotStartMin = h * 60;
      const slotEndMin = (h + 1) * 60;

      const terisi = bookings.some((b) => {
        const bStartMin = timeToMinutes(b.jam_mulai);
        const bEndMin = timeToMinutes(b.jam_selesai);
        return slotStartMin < bEndMin && slotEndMin > bStartMin;
      });

      slots.push({
        jam_mulai: slotStart,
        jam_selesai: slotEnd,
        status: terisi ? 'terisi' : 'kosong',
      });
    }

    return res.json({
      lapangan,
      tanggal,
      slots,
      bookings,
    });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const {
      nama,
      jenis_id,
      jam_buka,
      jam_tutup,
      jam_mulai_lampu = '17:00:00',
      status = 'aktif',
    } = req.body;

    if (!nama || !jenis_id || !jam_buka || !jam_tutup) {
      return res.status(400).json({
        message: 'Nama, jenis_id, jam_buka, dan jam_tutup wajib diisi',
      });
    }

    if (!ALLOWED_STATUS.includes(status)) {
      return res.status(400).json({ message: 'Status lapangan tidak valid' });
    }

    const gambarPath = req.file
      ? `/uploads/lapangan/${req.file.filename}`
      : null;

    const [result] = await pool.query(
      `INSERT INTO lapangan
         (nama, jenis_id, gambar, jam_buka, jam_tutup, jam_mulai_lampu, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        String(nama).trim(),
        Number(jenis_id),
        gambarPath,
        jam_buka,
        jam_tutup,
        jam_mulai_lampu,
        status,
      ]
    );

    return res.status(201).json({
      message: 'Lapangan berhasil ditambahkan',
      data: {
        id: result.insertId,
        nama: String(nama).trim(),
        jenis_id: Number(jenis_id),
        gambar: gambarPath,
        jam_buka,
        jam_tutup,
        jam_mulai_lampu,
        status,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const { id } = req.params;
    const [existingRows] = await pool.query(
      'SELECT * FROM lapangan WHERE id = ? LIMIT 1',
      [id]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'Lapangan tidak ditemukan' });
    }

    const current = existingRows[0];
    const nama = req.body.nama ? String(req.body.nama).trim() : current.nama;
    const jenisId = req.body.jenis_id ? Number(req.body.jenis_id) : current.jenis_id;
    const jamBuka = req.body.jam_buka || current.jam_buka;
    const jamTutup = req.body.jam_tutup || current.jam_tutup;
    const jamMulaiLampu = req.body.jam_mulai_lampu || current.jam_mulai_lampu;
    const status = req.body.status || current.status;
    const gambarPath = req.file
      ? `/uploads/lapangan/${req.file.filename}`
      : current.gambar;

    if (!ALLOWED_STATUS.includes(status)) {
      return res.status(400).json({ message: 'Status lapangan tidak valid' });
    }

    await pool.query(
      `UPDATE lapangan
       SET nama = ?, jenis_id = ?, gambar = ?, jam_buka = ?, jam_tutup = ?, jam_mulai_lampu = ?, status = ?
       WHERE id = ?`,
      [nama, jenisId, gambarPath, jamBuka, jamTutup, jamMulaiLampu, status, id]
    );

    return res.json({
      message: 'Lapangan berhasil diperbarui',
      data: {
        id: Number(id),
        nama,
        jenis_id: jenisId,
        gambar: gambarPath,
        jam_buka: jamBuka,
        jam_tutup: jamTutup,
        jam_mulai_lampu: jamMulaiLampu,
        status,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const { id } = req.params;
    const [result] = await pool.query('DELETE FROM lapangan WHERE id = ?', [id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Lapangan tidak ditemukan' });
    }

    return res.json({ message: 'Lapangan berhasil dihapus' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        message: 'Lapangan tidak bisa dihapus karena masih memiliki data tarif/booking',
      });
    }
    next(err);
  }
}

module.exports = {
  getAll,
  getById,
  getJadwal,
  create,
  update,
  remove,
};