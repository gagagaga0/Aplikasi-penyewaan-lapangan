const assert = require('node:assert/strict');
const test = require('node:test');
const { hitungDurasiDanBiaya } = require('../src/helpers/tarifCalculator');

const tarif = [
  { tipe_hari: 'weekday', pakai_lampu: 0, harga_per_jam: 100 },
  { tipe_hari: 'weekday', pakai_lampu: 1, harga_per_jam: 200 },
  { tipe_hari: 'weekend', pakai_lampu: 0, harga_per_jam: 300 },
  { tipe_hari: 'weekend', pakai_lampu: 1, harga_per_jam: 400 },
];

test('menghitung tiap jam dan berpindah tarif tepat setelah pukul 17.00', () => {
  const result = hitungDurasiDanBiaya({
    tanggal: '2026-11-30',
    jamMulai: '15:00',
    jamSelesai: '19:00',
    tarifList: tarif,
  });

  assert.equal(result.tipe_hari, 'weekday');
  assert.equal(result.durasi_jam, 4);
  assert.equal(result.total_biaya, 600);
  assert.deepEqual(result.rincian.map(({ jam_mulai, pakai_lampu }) => [jam_mulai, pakai_lampu]), [
    ['15:00', 0],
    ['16:00', 0],
    ['17:00', 1],
    ['18:00', 1],
  ]);
});

test('menggunakan tarif weekend untuk Sabtu dan Minggu', () => {
  for (const tanggal of ['2026-12-05', '2026-12-06']) {
    const result = hitungDurasiDanBiaya({
      tanggal,
      jamMulai: '16:00',
      jamSelesai: '18:00',
      tarifList: tarif,
    });

    assert.equal(result.tipe_hari, 'weekend');
    assert.equal(result.total_biaya, 700);
  }
});

test('menolak booking jika kombinasi tarif yang diperlukan belum diatur', () => {
  assert.throws(
    () => hitungDurasiDanBiaya({
      tanggal: '2026-11-30',
      jamMulai: '17:00',
      jamSelesai: '18:00',
      tarifList: tarif.filter((item) => item.tipe_hari !== 'weekday' || item.pakai_lampu !== 1),
    }),
    /Tarif weekday malam.*belum diatur/
  );
});

test('menolak harga tarif tidak valid dan rentang waktu yang bukan jam penuh', () => {
  assert.throws(
    () => hitungDurasiDanBiaya({
      tanggal: '2026-11-30',
      jamMulai: '15:00',
      jamSelesai: '16:00',
      tarifList: [{ ...tarif[0], harga_per_jam: 'bukan angka' }],
    }),
    /Harga tarif weekday siang tidak valid/
  );
  assert.throws(
    () => hitungDurasiDanBiaya({
      tanggal: '2026-11-30',
      jamMulai: '15:00',
      jamSelesai: '16:00',
      tarifList: [{ ...tarif[0], harga_per_jam: null }],
    }),
    /Harga tarif weekday siang tidak valid/
  );
  assert.throws(
    () => hitungDurasiDanBiaya({
      tanggal: '2026-11-30',
      jamMulai: '15:30',
      jamSelesai: '16:30',
      tarifList: tarif,
    }),
    /pergantian jam penuh/
  );
});
