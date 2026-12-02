const ExcelJS = require('exceljs');
const pool = require('../../../config/db');
const { writeAuditLog } = require('../../helpers/auditLogger');

function validateDateRange(dari, sampai) {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  if (!dari || !sampai || !dateRegex.test(String(dari)) || !dateRegex.test(String(sampai))) {
    return 'Parameter dari dan sampai wajib diisi dengan format YYYY-MM-DD';
  }
  if (String(dari) > String(sampai)) {
    return 'Tanggal awal (dari) tidak boleh lebih besar dari tanggal akhir (sampai)';
  }
  return null;
}

async function queryRekapPendapatan(dari, sampai) {
  const [rows] = await pool.query(
    `SELECT
       l.id AS lapangan_id,
       l.nama AS nama_lapangan,
       j.nama AS jenis_lapangan,
       COUNT(pembayaran.booking_id) AS jumlah_transaksi,
       COALESCE(SUM(CASE WHEN pembayaran.booking_id IS NOT NULL THEN b.durasi_jam ELSE 0 END), 0) AS total_jam,
       COALESCE(SUM(CASE WHEN pembayaran.booking_id IS NOT NULL THEN b.total_biaya ELSE 0 END), 0) AS total_pendapatan
     FROM lapangan l
     JOIN jenis_lapangan j ON j.id = l.jenis_id
     LEFT JOIN booking b
       ON b.lapangan_id = l.id
       AND b.status IN ('dikonfirmasi', 'selesai')
     LEFT JOIN (
       SELECT booking_id, MAX(waktu) AS waktu_bayar
       FROM audit_log
       WHERE aksi = 'bayar' AND booking_id IS NOT NULL
       GROUP BY booking_id
     ) pembayaran
       ON pembayaran.booking_id = b.id
       AND DATE(pembayaran.waktu_bayar) BETWEEN ? AND ?
     GROUP BY l.id, l.nama, j.nama
     ORDER BY l.id ASC`,
    [dari, sampai]
  );

  const items = rows.map((r) => ({
    lapangan_id: r.lapangan_id,
    nama_lapangan: r.nama_lapangan,
    jenis_lapangan: r.jenis_lapangan,
    jumlah_transaksi: Number(r.jumlah_transaksi),
    total_jam: Number(r.total_jam),
    total_pendapatan: Number(r.total_pendapatan),
  }));

  const grandTotalPendapatan = items.reduce((acc, item) => acc + item.total_pendapatan, 0);
  const grandTotalTransaksi = items.reduce((acc, item) => acc + item.jumlah_transaksi, 0);
  const grandTotalJam = items.reduce((acc, item) => acc + item.total_jam, 0);

  return {
    periode: { dari, sampai },
    items,
    summary: {
      total_transaksi: grandTotalTransaksi,
      total_jam: grandTotalJam,
      total_pendapatan: grandTotalPendapatan,
    },
  };
}

async function getRekapPendapatan(req, res, next) {
  try {
    const { dari, sampai } = req.query;
    const errorMsg = validateDateRange(dari, sampai);
    if (errorMsg) {
      return res.status(400).json({ message: errorMsg });
    }

    const rekap = await queryRekapPendapatan(dari, sampai);
    return res.json({ data: rekap });
  } catch (err) {
    next(err);
  }
}

async function exportExcel(req, res, next) {
  try {
    const { dari, sampai } = req.query;
    const errorMsg = validateDateRange(dari, sampai);
    if (errorMsg) {
      return res.status(400).json({ message: errorMsg });
    }

    const rekap = await queryRekapPendapatan(dari, sampai);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Rekap Pendapatan');

    sheet.addRow([`Rekap Pendapatan per Lapangan (${dari} s/d ${sampai})`]);
    sheet.addRow([]);
    sheet.addRow([
      'ID Lapangan',
      'Nama Lapangan',
      'Jenis Lapangan',
      'Jumlah Transaksi',
      'Total Jam',
      'Total Pendapatan',
    ]);

    for (const item of rekap.items) {
      sheet.addRow([
        item.lapangan_id,
        item.nama_lapangan,
        item.jenis_lapangan,
        item.jumlah_transaksi,
        item.total_jam,
        item.total_pendapatan,
      ]);
    }

    sheet.addRow([
      '',
      'TOTAL KESELURUHAN',
      '',
      rekap.summary.total_transaksi,
      rekap.summary.total_jam,
      rekap.summary.total_pendapatan,
    ]);

    await writeAuditLog({
      userId: req.session.user.id,
      aksi: 'ekspor',
      bookingId: null,
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="rekap-pendapatan-${dari}-to-${sampai}.xlsx"`
    );

    await workbook.xlsx.write(res);
    res.end();
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getRekapPendapatan,
  exportExcel,
};