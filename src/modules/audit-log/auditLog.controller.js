const pool = require('../../../config/db');

const ALLOWED_ACTIONS = ['login', 'booking', 'bayar', 'batal', 'ekspor'];

async function getAuditLogs(req, res, next) {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 15, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const offset = (page - 1) * limit;
    const { aksi } = req.query;

    const whereClauses = [];
    const params = [];

    if (aksi) {
      if (!ALLOWED_ACTIONS.includes(aksi)) {
        return res.status(400).json({ message: 'Filter aksi tidak valid' });
      }
      whereClauses.push('a.aksi = ?');
      params.push(aksi);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM audit_log a ${whereSql}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT
         a.id,
         a.user_id,
         u.nama AS nama_user,
         u.username,
         u.role,
         a.aksi,
         a.booking_id,
         b.status AS booking_status,
         b.user_id AS booking_user_id,
         b.dibuat_oleh AS booking_dibuat_oleh,
         b.total_biaya AS booking_total_biaya,
         l.nama AS nama_lapangan,
         a.waktu
       FROM audit_log a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN booking b ON b.id = a.booking_id
       LEFT JOIN lapangan l ON l.id = b.lapangan_id
       ${whereSql}
       ORDER BY a.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const total = Number(countRows[0].total);

    return res.json({
      data: rows,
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

module.exports = {
  getAuditLogs,
};