const pool = require('../../../config/db');

const ALLOWED_TIPE_HARI = ['weekday', 'weekend'];

async function getAll(req, res, next) {
  try {
    const { lapangan_id } = req.query;
    const lapanganId = lapangan_id === undefined ? null : Number(lapangan_id);
    if (lapanganId !== null && (!Number.isInteger(lapanganId) || lapanganId < 1)) {
      return res.status(400).json({ message: 'lapangan_id harus berupa bilangan bulat positif' });
    }

    let sql = `
      SELECT
        t.id,
        t.lapangan_id,
        l.nama AS lapangan_nama,
        t.tipe_hari,
        t.pakai_lampu,
        t.harga_per_jam
      FROM tarif t
      JOIN lapangan l ON l.id = t.lapangan_id
    `;
    const params = [];

    if (lapanganId !== null) {
      sql += ' WHERE t.lapangan_id = ?';
      params.push(lapanganId);
    }

    sql += ' ORDER BY t.lapangan_id ASC, t.tipe_hari ASC, t.pakai_lampu ASC';

    const [rows] = await pool.query(sql, params);
    const data = rows.map((row) => ({
      ...row,
      id: Number(row.id),
      lapangan_id: Number(row.lapangan_id),
      pakai_lampu: Number(row.pakai_lampu),
      harga_per_jam: row.harga_per_jam === null ? null : Number(row.harga_per_jam),
    }));
    return res.json({ data });
  } catch (err) {
    next(err);
  }
}

async function upsert(req, res, next) {
  try {
    const { lapangan_id, tipe_hari, pakai_lampu, harga_per_jam } = req.body || {};
    const lapanganId = Number(lapangan_id);
    const lampuFlag = Number(pakai_lampu);
    const harga = Number(harga_per_jam);
    const hasPriceValue = (typeof harga_per_jam === 'number' || typeof harga_per_jam === 'string')
      && String(harga_per_jam).trim() !== '';

    if (
      !Number.isInteger(lapanganId)
      || lapanganId < 1
      || !ALLOWED_TIPE_HARI.includes(tipe_hari)
      || ![0, 1, '0', '1'].includes(pakai_lampu)
      || ![0, 1].includes(lampuFlag)
      || !hasPriceValue
    ) {
      return res.status(400).json({
        message: 'lapangan_id, tipe_hari (weekday/weekend), pakai_lampu (0/1), dan harga_per_jam wajib diisi',
      });
    }

    if (!Number.isFinite(harga) || harga < 0) {
      return res.status(400).json({ message: 'harga_per_jam harus berupa angka >= 0' });
    }

    const [lapanganRows] = await pool.query(
      'SELECT id FROM lapangan WHERE id = ? LIMIT 1',
      [lapanganId]
    );
    if (lapanganRows.length === 0) {
      return res.status(404).json({ message: 'Lapangan tidak ditemukan' });
    }

    const [existing] = await pool.query(
      `SELECT id FROM tarif
       WHERE lapangan_id = ? AND tipe_hari = ? AND pakai_lampu = ?
       LIMIT 1`,
      [lapanganId, tipe_hari, lampuFlag]
    );

    if (existing.length > 0) {
      const tarifId = existing[0].id;
      await pool.query(
        'UPDATE tarif SET harga_per_jam = ? WHERE id = ?',
        [harga, tarifId]
      );

      return res.json({
        message: 'Tarif berhasil diperbarui',
        data: {
          id: tarifId,
          lapangan_id: lapanganId,
          tipe_hari,
          pakai_lampu: lampuFlag,
          harga_per_jam: harga,
        },
      });
    }

    const [result] = await pool.query(
      `INSERT INTO tarif (lapangan_id, tipe_hari, pakai_lampu, harga_per_jam)
       VALUES (?, ?, ?, ?)`,
      [lapanganId, tipe_hari, lampuFlag, harga]
    );

    return res.status(201).json({
      message: 'Tarif berhasil disimpan',
      data: {
        id: result.insertId,
        lapangan_id: lapanganId,
        tipe_hari,
        pakai_lampu: lampuFlag,
        harga_per_jam: harga,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const { id } = req.params;
    const [result] = await pool.query('DELETE FROM tarif WHERE id = ?', [id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Tarif tidak ditemukan' });
    }

    return res.json({ message: 'Tarif berhasil dihapus' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAll,
  upsert,
  remove,
};