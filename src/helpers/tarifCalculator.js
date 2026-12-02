function parseTimeToMinutes(timeStr) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(String(timeStr || '').trim());
  if (!match) {
    return NaN;
  }
  const [, hours, minutes, seconds = '0'] = match;
  return Number(hours) * 60 + Number(minutes) + Number(seconds) / 60;
}

function getTipeHari(tanggalStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(tanggalStr || ''));
  if (!match) {
    throw new Error('Format tanggal harus YYYY-MM-DD');
  }
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    throw new Error('Tanggal booking tidak valid');
  }
  const dayOfWeek = date.getUTCDay(); // 0 = Minggu, 1 = Senin, ..., 6 = Sabtu
  return dayOfWeek === 0 || dayOfWeek === 6 ? 'weekend' : 'weekday';
}

/**
 * Menghitung biaya berdasarkan tarif weekday/weekend dan batas lampu pukul 17.00.
 */
function hitungDurasiDanBiaya({
  tanggal,
  jamMulai,
  jamSelesai,
  tarifList = [],
}) {
  const startMin = parseTimeToMinutes(jamMulai);
  const endMin = parseTimeToMinutes(jamSelesai);

  if (Number.isNaN(startMin) || Number.isNaN(endMin) || endMin <= startMin) {
    throw new Error('Jam mulai dan jam selesai tidak valid');
  }

  const totalMenit = endMin - startMin;
  if (startMin % 60 !== 0 || endMin % 60 !== 0 || totalMenit % 60 !== 0) {
    throw new Error('Jam mulai dan selesai harus pada pergantian jam penuh');
  }

  const durasiJam = totalMenit / 60;
  const tipeHari = getTipeHari(tanggal);

  if (!Array.isArray(tarifList)) {
    throw new Error('Daftar tarif lapangan tidak valid');
  }

  const tarifMap = new Map();
  for (const t of tarifList) {
    if (!t || ![0, 1, '0', '1'].includes(t.pakai_lampu)) {
      throw new Error('Data kombinasi tarif hari atau lampu tidak valid');
    }
    const tipeTarifHari = String(t.tipe_hari);
    const pakaiLampu = Number(t.pakai_lampu);
    const hargaPerJam = Number(t.harga_per_jam);
    if (!['weekday', 'weekend'].includes(tipeTarifHari) || ![0, 1].includes(pakaiLampu)) {
      throw new Error('Data kombinasi tarif hari atau lampu tidak valid');
    }
    if (
      t.harga_per_jam === null
      || t.harga_per_jam === undefined
      || t.harga_per_jam === ''
      || !Number.isFinite(hargaPerJam)
      || hargaPerJam < 0
    ) {
      throw new Error(`Harga tarif ${tipeTarifHari} ${pakaiLampu ? 'malam' : 'siang'} tidak valid`);
    }

    const key = `${tipeTarifHari}_${pakaiLampu}`;
    if (tarifMap.has(key)) {
      throw new Error(`Tarif ${tipeTarifHari} ${pakaiLampu ? 'malam' : 'siang'} tercatat lebih dari satu kali`);
    }
    tarifMap.set(key, hargaPerJam);
  }

  let totalBiaya = 0;
  const rincian = [];

  for (let i = 0; i < durasiJam; i++) {
    const slotStart = startMin + i * 60;
    const pakaiLampu = slotStart >= 17 * 60 ? 1 : 0;
    const key = `${tipeHari}_${pakaiLampu}`;

    if (!tarifMap.has(key)) {
      const periode = pakaiLampu ? 'malam setelah pukul 17.00 (pakai lampu)' : 'siang sampai pukul 17.00 (tanpa lampu)';
      throw new Error(
        `Tarif ${tipeHari} ${periode} belum diatur untuk lapangan ini`
      );
    }

    const hargaJam = tarifMap.get(key);
    if (!Number.isFinite(hargaJam)) {
      throw new Error(`Tarif ${tipeHari} pakai_lampu=${pakaiLampu} tidak valid`);
    }
    totalBiaya += hargaJam;
    rincian.push({
      jam_ke: i + 1,
      jam_mulai: `${String(Math.floor(slotStart / 60)).padStart(2, '0')}:00`,
      jam_selesai: `${String(Math.floor((slotStart + 60) / 60)).padStart(2, '0')}:00`,
      tipe_hari: tipeHari,
      pakai_lampu: pakaiLampu,
      harga_per_jam: hargaJam,
    });
  }

  return {
    tipe_hari: tipeHari,
    durasi_jam: durasiJam,
    total_biaya: totalBiaya,
    rincian,
  };
}

module.exports = {
  parseTimeToMinutes,
  getTipeHari,
  hitungDurasiDanBiaya,
};