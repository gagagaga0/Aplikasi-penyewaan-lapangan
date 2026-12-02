const pool = require('../../../config/db');

async function getAll(req, res, next) {
  try {
    const [rows] = await pool.query(
      'SELECT id, nama FROM jenis_lapangan ORDER BY id ASC'
    );
    return res.json({ data: rows });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const nama = req.body.nama ? String(req.body.nama).trim() : '';
    if (!nama) {
      return res.status(400).json({ message: 'Nama jenis lapangan wajib diisi' });
    }

    const [result] = await pool.query(
      'INSERT INTO jenis_lapangan (nama) VALUES (?)',
      [nama]
    );

    return res.status(201).json({
      message: 'Jenis lapangan berhasil ditambahkan',
      data: { id: result.insertId, nama },
    });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const { id } = req.params;
    const nama = req.body.nama ? String(req.body.nama).trim() : '';
    if (!nama) {
      return res.status(400).json({ message: 'Nama jenis lapangan wajib diisi' });
    }

    const [result] = await pool.query(
      'UPDATE jenis_lapangan SET nama = ? WHERE id = ?',
      [nama, id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Jenis lapangan tidak ditemukan' });
    }

    return res.json({
      message: 'Jenis lapangan berhasil diperbarui',
      data: { id: Number(id), nama },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const { id } = req.params;
    const [result] = await pool.query(
      'DELETE FROM jenis_lapangan WHERE id = ?',
      [id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Jenis lapangan tidak ditemukan' });
    }

    return res.json({ message: 'Jenis lapangan berhasil dihapus' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        message: 'Jenis lapangan tidak bisa dihapus karena masih dipakai lapangan',
      });
    }
    next(err);
  }
}

module.exports = {
  getAll,
  create,
  update,
  remove,
};