const assert = require('node:assert/strict');
const test = require('node:test');
const pool = require('../config/db');
const { createBooking, konfirmasiPembayaran } = require('../src/modules/booking/booking.controller');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function createFakeConnection(queryHandler) {
  let committed = false;
  let rolledBack = false;
  let released = false;
  return {
    async beginTransaction() {},
    async query(sql, params) {
      return queryHandler(sql, params);
    },
    async commit() {
      committed = true;
    },
    async rollback() {
      rolledBack = true;
    },
    release() {
      released = true;
    },
    get state() {
      return { committed, rolledBack, released };
    },
  };
}

test('petugas dapat membuat booking untuk dirinya sendiri tanpa user_id', async (t) => {
  const originalGetConnection = pool.getConnection;
  let insertedParams = null;

  const conn = createFakeConnection(async (sql, params) => {
    if (sql.includes('FROM users WHERE id = ?')) {
      return [[{ id: 3, nama: 'Citra Lestari', role: 'petugas' }]];
    }
    if (sql.includes('FROM lapangan WHERE id = ?')) {
      return [[{
        id: 1,
        nama: 'Lapangan Futsal A',
        jam_buka: '06:00:00',
        jam_tutup: '23:00:00',
        status: 'aktif',
      }]];
    }
    if (sql.includes('FROM booking')) {
      return [[]];
    }
    if (sql.includes('FROM tarif WHERE lapangan_id = ?')) {
      return [[
        { tipe_hari: 'weekday', pakai_lampu: 0, harga_per_jam: 100000 },
        { tipe_hari: 'weekday', pakai_lampu: 1, harga_per_jam: 150000 },
      ]];
    }
    if (sql.includes('INSERT INTO booking')) {
      insertedParams = params;
      return [{ insertId: 12 }];
    }
    if (sql.includes('INSERT INTO audit_log')) {
      return [{ insertId: 99 }];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  pool.getConnection = async () => conn;
  t.after(() => {
    pool.getConnection = originalGetConnection;
  });

  const req = {
    session: { user: { id: 3, nama: 'Citra Lestari', role: 'petugas' } },
    body: {
      lapangan_id: 1,
      tanggal: '2026-11-30',
      jam_mulai: '16:00',
      jam_selesai: '18:00',
    },
  };
  const res = createMockRes();
  let nextErr = null;

  await createBooking(req, res, (err) => {
    nextErr = err;
  });

  assert.equal(nextErr, null);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.user_id, 3);
  assert.equal(res.body.data.dibuat_oleh, 3);
  assert.equal(res.body.data.nama_penyewa, 'Citra Lestari');
  assert.equal(res.body.data.total_biaya, 250000);
  assert.equal(res.body.data.status, 'menunggu_pembayaran');
  assert.equal(insertedParams[0], 3);
  assert.equal(insertedParams[1], 3);
  assert.equal(conn.state.committed, true);
  assert.equal(conn.state.released, true);
});

test('penyewa tetap membuat booking untuk dirinya sendiri dengan dibuat_oleh null', async (t) => {
  const originalGetConnection = pool.getConnection;

  const conn = createFakeConnection(async (sql) => {
    if (sql.includes('FROM users WHERE id = ?')) {
      return [[{ id: 1, nama: 'Andi Pratama', role: 'penyewa' }]];
    }
    if (sql.includes('FROM lapangan WHERE id = ?')) {
      return [[{
        id: 1,
        nama: 'Lapangan Futsal A',
        jam_buka: '06:00:00',
        jam_tutup: '23:00:00',
        status: 'aktif',
      }]];
    }
    if (sql.includes('FROM booking')) {
      return [[]];
    }
    if (sql.includes('FROM tarif WHERE lapangan_id = ?')) {
      return [[{ tipe_hari: 'weekday', pakai_lampu: 0, harga_per_jam: 100000 }]];
    }
    if (sql.includes('INSERT INTO booking')) {
      return [{ insertId: 13 }];
    }
    if (sql.includes('INSERT INTO audit_log')) {
      return [{ insertId: 100 }];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  pool.getConnection = async () => conn;
  t.after(() => {
    pool.getConnection = originalGetConnection;
  });

  const req = {
    session: { user: { id: 1, nama: 'Andi Pratama', role: 'penyewa' } },
    body: {
      lapangan_id: 1,
      tanggal: '2026-11-30',
      jam_mulai: '10:00',
      jam_selesai: '12:00',
    },
  };
  const res = createMockRes();

  await createBooking(req, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.user_id, 1);
  assert.equal(res.body.data.dibuat_oleh, null);
  assert.equal(res.body.data.total_biaya, 200000);
});

test('admin ditolak saat mencoba membuat booking', async (t) => {
  const originalGetConnection = pool.getConnection;
  const conn = createFakeConnection(async () => {
    throw new Error('Query tidak boleh dijalankan untuk admin');
  });

  pool.getConnection = async () => conn;
  t.after(() => {
    pool.getConnection = originalGetConnection;
  });

  const req = {
    session: { user: { id: 4, nama: 'Dimas Saputra', role: 'admin' } },
    body: {
      lapangan_id: 1,
      tanggal: '2026-11-30',
      jam_mulai: '10:00',
      jam_selesai: '11:00',
    },
  };
  const res = createMockRes();

  await createBooking(req, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 403);
  assert.equal(conn.state.released, true);
});

test('petugas dapat membayar booking miliknya sendiri yang sudah terverifikasi', async (t) => {
  const originalGetConnection = pool.getConnection;

  const conn = createFakeConnection(async (sql) => {
    if (sql.includes('FROM booking WHERE id = ?')) {
      return [[{
        id: 12,
        user_id: 3,
        dibuat_oleh: null,
        status: 'terverifikasi',
      }]];
    }
    if (sql.includes("UPDATE booking SET status = 'dikonfirmasi'")) {
      return [{ affectedRows: 1 }];
    }
    if (sql.includes('INSERT INTO audit_log')) {
      return [{ insertId: 101 }];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  pool.getConnection = async () => conn;
  t.after(() => {
    pool.getConnection = originalGetConnection;
  });

  const req = {
    session: { user: { id: 3, nama: 'Citra Lestari', role: 'petugas' } },
    params: { id: '12' },
  };
  const res = createMockRes();

  await konfirmasiPembayaran(req, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.status, 'dikonfirmasi');
  assert.equal(conn.state.committed, true);
});

test('petugas tidak dapat membayar booking milik orang lain yang bukan dibuat olehnya', async (t) => {
  const originalGetConnection = pool.getConnection;

  const conn = createFakeConnection(async (sql) => {
    if (sql.includes('FROM booking WHERE id = ?')) {
      return [[{
        id: 14,
        user_id: 1,
        dibuat_oleh: null,
        status: 'terverifikasi',
      }]];
    }
    throw new Error(`Unexpected SQL: ${sql}`);
  });

  pool.getConnection = async () => conn;
  t.after(() => {
    pool.getConnection = originalGetConnection;
  });

  const req = {
    session: { user: { id: 3, nama: 'Citra Lestari', role: 'petugas' } },
    params: { id: '14' },
  };
  const res = createMockRes();

  await konfirmasiPembayaran(req, res, (err) => {
    throw err;
  });

  assert.equal(res.statusCode, 403);
  assert.equal(conn.state.rolledBack, true);
});

