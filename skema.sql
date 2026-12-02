CREATE DATABASE IF NOT EXISTS `aplikasi_penyewaan_lapangan`;
USE `aplikasi_penyewaan_lapangan`;

CREATE TABLE `users` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nama` VARCHAR(100) NOT NULL,
  `username` VARCHAR(50) NOT NULL UNIQUE,
  `password` VARCHAR(255) NOT NULL,
  `role` ENUM('penyewa', 'petugas', 'admin') NOT NULL DEFAULT 'penyewa',
  `no_hp` VARCHAR(15) NULL,
  PRIMARY KEY (`id`)
);

CREATE TABLE `jenis_lapangan` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nama` VARCHAR(50) NOT NULL,
  PRIMARY KEY (`id`)
);

CREATE TABLE `lapangan` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nama` VARCHAR(50) NOT NULL,
  `jenis_id` INT NOT NULL,
  `gambar` VARCHAR(255) NULL,
  `jam_buka` TIME NOT NULL,
  `jam_tutup` TIME NOT NULL,
  `jam_mulai_lampu` TIME NOT NULL,
  `status` ENUM('aktif', 'nonaktif', 'perbaikan') NOT NULL DEFAULT 'aktif',
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_lapangan_jenis`
    FOREIGN KEY (`jenis_id`) REFERENCES `jenis_lapangan` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE `tarif` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `lapangan_id` INT NOT NULL,
  `tipe_hari` ENUM('weekday', 'weekend') NOT NULL,
  `pakai_lampu` TINYINT(1) NOT NULL DEFAULT 0,
  `harga_per_jam` DECIMAL(10, 0) NOT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_tarif_lapangan`
    FOREIGN KEY (`lapangan_id`) REFERENCES `lapangan` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE `booking` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `dibuat_oleh` INT NOT NULL,
  `lapangan_id` INT NOT NULL,
  `tanggal` DATE NOT NULL,
  `jam_mulai` TIME NOT NULL,
  `jam_selesai` TIME NOT NULL,
  `durasi_jam` INT NOT NULL,
  `total_biaya` DECIMAL(10, 0) NOT NULL,
  `status` ENUM('menunggu_pembayaran', 'terverifikasi', 'dikonfirmasi', 'selesai', 'dibatalkan')
    NOT NULL DEFAULT 'menunggu_pembayaran',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_booking_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_booking_dibuat_oleh`
    FOREIGN KEY (`dibuat_oleh`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_booking_lapangan`
    FOREIGN KEY (`lapangan_id`) REFERENCES `lapangan` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE `audit_log` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `aksi` ENUM('login', 'booking', 'bayar', 'batal', 'ekspor') NOT NULL,
  `booking_id` INT NULL,
  `waktu` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_audit_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_audit_booking`
    FOREIGN KEY (`booking_id`) REFERENCES `booking` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
);
```[cite: 5]
