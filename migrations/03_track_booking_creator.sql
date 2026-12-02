ALTER TABLE booking
  ADD COLUMN dibuat_oleh INT NULL AFTER user_id,
  ADD INDEX idx_booking_dibuat_oleh (dibuat_oleh);
