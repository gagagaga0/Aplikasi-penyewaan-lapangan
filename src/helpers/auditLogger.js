const pool = require('../../config/db');

const ALLOWED_ACTIONS = ['login', 'booking', 'bayar', 'batal', 'ekspor'];

async function writeAuditLog({ userId, aksi, bookingId = null, executor = pool }) {
  if (!userId || !ALLOWED_ACTIONS.includes(aksi)) {
    throw new Error(`Aksi audit log tidak valid: ${aksi}`);
  }

  await executor.query(
    `INSERT INTO audit_log (user_id, aksi, booking_id) VALUES (?, ?, ?)`,
    [userId, aksi, bookingId]
  );
}

module.exports = {
  writeAuditLog,
  ALLOWED_ACTIONS,
};