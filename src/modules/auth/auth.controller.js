const bcrypt = require('bcrypt');
const pool = require('../../../config/db');
const { writeAuditLog } = require('../../helpers/auditLogger');

const SALT_ROUNDS = 10;

async function register(req, res, next) {
  try {
    const { nama, username, password, no_hp } = req.body;

    if (!nama || !username || !password) {
      return res.status(400).json({
        message: 'Nama, username, dan password wajib diisi',
      });
    }

    const cleanUsername = String(username).trim();
    const [existing] = await pool.query(
      'SELECT id FROM users WHERE username = ? LIMIT 1',
      [cleanUsername]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        message: 'Username sudah digunakan',
      });
    }

    const hashedPassword = await bcrypt.hash(String(password), SALT_ROUNDS);

    const [result] = await pool.query(
      `INSERT INTO users (nama, username, password, role, no_hp)
       VALUES (?, ?, ?, 'penyewa', ?)`,
      [String(nama).trim(), cleanUsername, hashedPassword, no_hp ? String(no_hp).trim() : null]
    );

    return res.status(201).json({
      message: 'Registrasi berhasil',
      data: {
        id: result.insertId,
        nama: String(nama).trim(),
        username: cleanUsername,
        role: 'penyewa',
        no_hp: no_hp ? String(no_hp).trim() : null,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        message: 'Username dan password wajib diisi',
      });
    }

    const [rows] = await pool.query(
      'SELECT id, nama, username, password, role, no_hp FROM users WHERE username = ? LIMIT 1',
      [String(username).trim()]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        message: 'Username atau password salah',
      });
    }

    const user = rows[0];
    const isMatch = await bcrypt.compare(String(password), user.password);

    if (!isMatch) {
      return res.status(401).json({
        message: 'Username atau password salah',
      });
    }

    const sessionUser = {
      id: user.id,
      nama: user.nama,
      username: user.username,
      role: user.role,
      no_hp: user.no_hp,
    };

    req.session.user = sessionUser;

    await writeAuditLog({
      userId: user.id,
      aksi: 'login',
      bookingId: null,
    });

    return res.json({
      message: 'Login berhasil',
      user: sessionUser,
    });
  } catch (err) {
    next(err);
  }
}

function logout(req, res, next) {
  if (!req.session) {
    return res.json({ message: 'Logout berhasil' });
  }

  req.session.destroy((err) => {
    if (err) {
      return next(err);
    }
    res.clearCookie('lapangan.sid');
    return res.json({ message: 'Logout berhasil' });
  });
}

function me(req, res) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({
      authenticated: false,
      user: null,
    });
  }

  return res.json({
    authenticated: true,
    user: req.session.user,
  });
}

module.exports = {
  register,
  login,
  logout,
  me,
};