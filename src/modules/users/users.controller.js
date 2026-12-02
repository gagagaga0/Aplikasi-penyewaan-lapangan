const bcrypt = require('bcrypt');
const pool = require('../../../config/db');

const SALT_ROUNDS = 10;
const ALLOWED_ROLES = ['penyewa', 'petugas', 'admin'];

async function getAll(req, res, next) {
  try {
    const { role } = req.query;
    let sql = 'SELECT id, nama, username, role, no_hp FROM users';
    const params = [];

    if (role) {
      if (!ALLOWED_ROLES.includes(role)) {
        return res.status(400).json({ message: 'Role tidak valid' });
      }
      sql += ' WHERE role = ?';
      params.push(role);
    }

    sql += ' ORDER BY id ASC';
    const [rows] = await pool.query(sql, params);
    return res.json({ data: rows });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const { nama, username, password, role = 'penyewa', no_hp } = req.body;

    if (!nama || !username || !password) {
      return res.status(400).json({
        message: 'Nama, username, dan password wajib diisi',
      });
    }

    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ message: 'Role tidak valid' });
    }

    const cleanUsername = String(username).trim();
    const [existing] = await pool.query(
      'SELECT id FROM users WHERE username = ? LIMIT 1',
      [cleanUsername]
    );

    if (existing.length > 0) {
      return res.status(409).json({ message: 'Username sudah terdaftar' });
    }

    const hashedPassword = await bcrypt.hash(String(password), SALT_ROUNDS);
    const cleanHp = no_hp ? String(no_hp).trim() : null;

    const [result] = await pool.query(
      'INSERT INTO users (nama, username, password, role, no_hp) VALUES (?, ?, ?, ?, ?)',
      [String(nama).trim(), cleanUsername, hashedPassword, role, cleanHp]
    );

    return res.status(201).json({
      message: 'User berhasil ditambahkan',
      data: {
        id: result.insertId,
        nama: String(nama).trim(),
        username: cleanUsername,
        role,
        no_hp: cleanHp,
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
      'SELECT id, nama, username, role, no_hp FROM users WHERE id = ? LIMIT 1',
      [id]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }

    const current = existingRows[0];
    const nama = req.body.nama ? String(req.body.nama).trim() : current.nama;
    const username = req.body.username ? String(req.body.username).trim() : current.username;
    const role = req.body.role || current.role;
    const noHp = req.body.no_hp !== undefined
      ? (req.body.no_hp ? String(req.body.no_hp).trim() : null)
      : current.no_hp;

    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ message: 'Role tidak valid' });
    }

    const [dupUser] = await pool.query(
      'SELECT id FROM users WHERE username = ? AND id <> ? LIMIT 1',
      [username, id]
    );
    if (dupUser.length > 0) {
      return res.status(409).json({ message: 'Username sudah digunakan user lain' });
    }

    if (req.body.password) {
      const hashedPassword = await bcrypt.hash(String(req.body.password), SALT_ROUNDS);
      await pool.query(
        'UPDATE users SET nama = ?, username = ?, password = ?, role = ?, no_hp = ? WHERE id = ?',
        [nama, username, hashedPassword, role, noHp, id]
      );
    } else {
      await pool.query(
        'UPDATE users SET nama = ?, username = ?, role = ?, no_hp = ? WHERE id = ?',
        [nama, username, role, noHp, id]
      );
    }

    return res.json({
      message: 'Data user berhasil diperbarui',
      data: {
        id: Number(id),
        nama,
        username,
        role,
        no_hp: noHp,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const { id } = req.params;

    if (req.session.user && Number(req.session.user.id) === Number(id)) {
      return res.status(400).json({ message: 'Tidak bisa menghapus akun sendiri yang sedang login' });
    }

    const [result] = await pool.query('DELETE FROM users WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }

    return res.json({ message: 'User berhasil dihapus' });
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2') {
      return res.status(409).json({
        message: 'User tidak bisa dihapus karena masih memiliki data booking atau audit log',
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