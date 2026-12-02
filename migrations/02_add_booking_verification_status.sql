ALTER TABLE booking
  MODIFY COLUMN status ENUM(
    'menunggu_pembayaran',
    'terverifikasi',
    'dikonfirmasi',
    'selesai',
    'dibatalkan'
  ) NOT NULL DEFAULT 'menunggu_pembayaran';
