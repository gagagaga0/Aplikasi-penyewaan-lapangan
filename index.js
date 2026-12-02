require('dotenv').config();
const path = require('path');
const express = require('express');
const session = require('express-session');
const pool = require('./config/db');
const routes = require('./routes');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Middleware parse JSON & form data
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Konfigurasi session untuk login & role (penyewa, petugas, admin)
app.use(
  session({
    name: 'lapangan.sid',
    secret: process.env.SESSION_SECRET || 'rahasia-penyewaan-lapangan',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24, // 1 hari
      sameSite: 'lax',
    },
  })
);

// Sajikan file statis frontend (HTML, CSS, JS, dan gambar di public/uploads)
app.use(express.static(path.join(__dirname, 'public')));

// Cek koneksi database saat startup
pool
  .getConnection()
  .then((conn) => {
    console.log('Terhubung ke database MySQL.');
    conn.release();
  })
  .catch((err) => {
    console.error('Gagal koneksi ke MySQL:', err.message);
  });

// Daftarkan semua route API
app.use('/api', routes);

// Tangani error Multer & error umum agar selalu balas JSON rapi
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ message: 'Ukuran gambar maksimal 2 MB' });
  }
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({
    message: err.message || 'Terjadi kesalahan pada server',
  });
});

app.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});