require('dotenv').config();
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');

async function seed() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'aplikasi_penyewaan_lapangan',
  });

  try {
    const saltRounds = 10;
    const passwordPenyewa1 = await bcrypt.hash('penyewa123', saltRounds);
    const passwordPenyewa2 = await bcrypt.hash('penyewa123', saltRounds);
    const passwordPetugas = await bcrypt.hash('petugas123', saltRounds);
    const passwordAdmin = await bcrypt.hash('admin123', saltRounds);

    const users = [
      ['Andi Pratama', 'penyewa1', passwordPenyewa1, 'penyewa', '081234567801'],
      ['Budi Santoso', 'penyewa2', passwordPenyewa2, 'penyewa', '081234567802'],
      ['Citra Lestari', 'petugas1', passwordPetugas, 'petugas', '081234567803'],
      ['Dimas Saputra', 'admin1', passwordAdmin, 'admin', '081234567804'],
    ];

    await connection.query(
      `INSERT INTO users (nama, username, password, role, no_hp) VALUES ?`,
      [users]
    );

    console.log('Seed users berhasil ditambahkan!');
  } catch (err) {
    console.error('Gagal melakukan seed:', err.message);
  } finally {
    await connection.end();
  }
}

seed();