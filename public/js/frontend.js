(() => {
  const app = document.getElementById("app");
  const defaultRoute = document.body.dataset.startRoute || "login";

  const navigation = {
    admin: [
      ["Dashboard", "admin/dashboard"],
      ["Daftar Lapangan", "admin/lapangan"],
      ["Kelola User", "admin/users"],
      ["Pendapatan", "admin/pendapatan"],
      ["History", "admin/history"],
    ],
    staff: [
      ["Dashboard", "staff/dashboard"],
      ["Buat Booking", "staff/create-booking"],
      ["Riwayat Booking", "staff/bookings"],
      ["Verifikasi", "staff/verification"],
      ["History", "staff/history"],
    ],
    user: [
      ["Dashboard", "user/dashboard"],
      ["Riwayat Booking", "user/bookings"],
    ],
  };

  const pageTitles = {
    "admin/dashboard": "Dashboard",
    "admin/types": "Jenis Lapangan",
    "admin/lapangan": "Daftar Lapangan",
    "admin/tariffs": "Tarif Lapangan",
    "admin/users": "Kelola User",
    "admin/pendapatan": "Pendapatan",
    "admin/history": "History",
    "staff/dashboard": "Dashboard",
    "staff/create-booking": "Booking untuk diri sendiri",
    "staff/bookings": "Riwayat Booking",
    "staff/verification": "Verifikasi Booking",
    "staff/history": "History",
    "user/dashboard": "Dashboard",
    "user/lapangan": "Daftar Lapangan",
    "user/bookings": "Riwayat Booking",
  };

  let fieldTypes = ["Sepak Bola", "Mini Soccer", "Futsal", "Voli", "Tennis", "Padel", "Badminton"];
  let fieldTypeOptions = [];
  let demoFields = [
    { id: "futsal-a", name: "Lapangan Futsal A", type: "Futsal", rate: 150000, image: "", opening: "06:00", closing: "23:00", lightStart: "18:00", status: "aktif" },
    { id: "badminton-a", name: "Lapangan Badminton A", type: "Badminton", rate: 75000, image: "", opening: "06:00", closing: "23:00", lightStart: "18:00", status: "aktif" },
    { id: "basket-a", name: "Lapangan Basket A", type: "Basket", rate: 200000, image: "", opening: "06:00", closing: "23:00", lightStart: "18:00", status: "aktif" },
  ];
  const tariffPeriods = [
    { id: "day", label: "Siang tanpa lampu (sampai 17.00)" },
    { id: "night", label: "Malam pakai lampu (setelah 17.00)" },
  ];
  let tariffs = demoFields.map((field) => defaultTariff(field.id, field.rate));
  let demoUsers = [
    { id: "user-admin", name: "Admin", phone: "+62 812-0000-0001", role: "admin" },
    { id: "user-staff", name: "Petugas", phone: "+62 812-0000-0002", role: "petugas" },
    { id: "user-renter", name: "Penyewa", phone: "+62 812-0000-0003", role: "penyewa" },
  ];
  const bookings = [];
  let verificationBookings = [];
  let staffBookings = [];
  let staffDashboardBookings = [];
  let adminTodayBookings = [];
  let adminDashboardActivity = [];
  let verificationPage = 1;
  let verificationPagination = { page: 1, totalPages: 1, total: 0 };
  const auditLogs = [];
  let currentUser = null;
  let pageNotice = "";
  let selectedReceiptBookingId = sessionStorage.getItem("selectedReceiptBookingId");
  let editingTypeId = null;
  let editingFieldId = null;
  let editingUserId = null;
  let selectedTariffFieldId = demoFields[0].id;
  let auditPage = 1;
  let auditLimit = 10;
  let auditPagination = { page: 1, totalPages: 1, total: 0 };

  const now = new Date();
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
  let revenueStart = `${today.slice(0, 7)}-01`;
  let revenueEnd = today;
  let revenueReport = null;

  function currentRoute() {
    return window.location.hash.slice(1) || defaultRoute;
  }

  function roleDestination(role) {
    return {
      admin: "/admin.html",
      petugas: "/booking.html",
      penyewa: "/index.html#user/dashboard",
    }[role] || "";
  }

  async function fetchJson(url, options = {}) {
    const response = await fetch(url, {
      credentials: "same-origin",
      ...options,
    });
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Respons server tidak valid.");
    }
    return { response, data };
  }

  function authErrorMessage(error) {
    if (error instanceof TypeError) {
      return "Tidak dapat menghubungi server. Buka aplikasi melalui http://localhost:3000.";
    }
    return error instanceof Error ? error.message : "Terjadi kesalahan saat menghubungi server.";
  }

  function setAuthMessage(form, message, type = "error") {
    const messageElement = form.querySelector("[data-auth-message]");
    messageElement.textContent = message;
    messageElement.hidden = !message;
    messageElement.setAttribute("role", type === "success" ? "status" : "alert");
    messageElement.classList.toggle("auth-message--error", type === "error");
  }

  function goTo(route) {
    pageNotice = "";
    document.body.classList.remove("modal-open");
    if (window.location.hash === `#${route}`) {
      void routeThroughSession();
    } else {
      window.location.hash = route;
    }
  }

  function selectReceiptBooking(id) {
    selectedReceiptBookingId = String(id);
    sessionStorage.setItem("selectedReceiptBookingId", selectedReceiptBookingId);
  }

  function formatCurrency(amount) {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount);
  }

  function formatDateTime(value) {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(value));
  }

  function recordAudit(actor, action, details = "") {
    auditLogs.unshift({
      actor,
      action,
      details,
      createdAt: new Date().toISOString(),
    });
    auditPage = 1;
  }

  function actorForRole(role) {
    return {
      admin: "Admin",
      staff: "Petugas",
      user: "Penyewa",
    }[role] || "Pengguna";
  }

  function defaultTariff(fieldId, rate) {
    const baseRate = Number(rate);
    return {
      fieldId,
      weekdayRates: {
        day: baseRate,
        night: Math.round(baseRate * 1.2),
      },
      weekendRates: {
        day: Math.round(baseRate * 1.2),
        night: Math.round(baseRate * 1.4),
      },
    };
  }

  function tariffRowsToState(rows) {
    const stateByField = new Map();
    for (const row of rows) {
      const fieldId = String(row.lapangan_id);
      if (!stateByField.has(fieldId)) {
        stateByField.set(fieldId, {
          fieldId,
          weekdayRates: { day: null, night: null },
          weekendRates: { day: null, night: null },
        });
      }
      const tariff = stateByField.get(fieldId);
      const periodKey = row.tipe_hari === "weekend" ? "weekendRates" : "weekdayRates";
      const periodId = Number(row.pakai_lampu) === 1 ? "night" : "day";
      tariff[periodKey][periodId] = row.harga_per_jam === null
        || row.harga_per_jam === undefined
        || row.harga_per_jam === ""
        ? null
        : Number(row.harga_per_jam);
    }
    return [...stateByField.values()];
  }

  async function loadTariffContext() {
    const [fieldsResult, tariffsResult, typesResult] = await Promise.all([
      fetchJson("/api/lapangan"),
      fetchJson("/api/tarif"),
      fetchJson("/api/jenis-lapangan"),
    ]);
    if (!fieldsResult.response.ok) {
      throw new Error(fieldsResult.data.message || "Daftar lapangan gagal dimuat.");
    }
    if (!tariffsResult.response.ok) {
      throw new Error(tariffsResult.data.message || "Daftar tarif gagal dimuat.");
    }
    if (!typesResult.response.ok) {
      throw new Error(typesResult.data.message || "Daftar jenis lapangan gagal dimuat.");
    }
    if (!Array.isArray(fieldsResult.data.data)
      || !Array.isArray(tariffsResult.data.data)
      || !Array.isArray(typesResult.data.data)) {
      throw new Error("Respons daftar lapangan, jenis, atau tarif tidak valid.");
    }

    fieldTypeOptions = typesResult.data.data.map((type) => ({
      id: Number(type.id),
      name: type.nama,
    }));
    fieldTypes = fieldTypeOptions.map((type) => type.name);
    demoFields = fieldsResult.data.data.map((field) => {
      const fieldTariffs = tariffsResult.data.data
        .filter((tariff) => Number(tariff.lapangan_id) === Number(field.id));
      const rates = fieldTariffs
        .map((tariff) => Number(tariff.harga_per_jam))
        .filter(Number.isFinite);
      const allRatesValid = fieldTariffs.every((tariff) =>
        tariff.harga_per_jam !== null
        && tariff.harga_per_jam !== undefined
        && tariff.harga_per_jam !== ""
        && Number.isFinite(Number(tariff.harga_per_jam))
        && Number(tariff.harga_per_jam) >= 0
      );
      const hasCompleteTariffs = ["weekday_0", "weekday_1", "weekend_0", "weekend_1"]
        .every((key) => fieldTariffs.filter((tariff) => `${tariff.tipe_hari}_${Number(tariff.pakai_lampu)}` === key).length === 1);
      return {
        id: String(field.id),
        typeId: Number(field.jenis_id),
        name: field.nama,
        type: field.jenis_nama,
        rate: hasCompleteTariffs && allRatesValid && rates.length === 4 ? Math.min(...rates) : 0,
        image: field.gambar || "",
        opening: String(field.jam_buka).slice(0, 5),
        closing: String(field.jam_tutup).slice(0, 5),
        lightStart: String(field.jam_mulai_lampu || "17:00:00").slice(0, 5),
        status: field.status,
      };
    });
    tariffs = tariffRowsToState(tariffsResult.data.data);
    selectedTariffFieldId = demoFields.some((field) => field.id === selectedTariffFieldId)
      ? selectedTariffFieldId
      : demoFields[0]?.id || "";
  }

  async function loadVerificationBookings(page = verificationPage) {
    const params = new URLSearchParams({
      status: "menunggu_pembayaran",
      page: String(page),
      limit: "100",
    });
    const { response, data } = await fetchJson(`/api/booking?${params}`);
    if (!response.ok) {
      throw new Error(data.message || "Daftar booking untuk verifikasi gagal dimuat.");
    }
    if (!Array.isArray(data.data) || !data.pagination) {
      throw new Error("Respons daftar verifikasi booking tidak valid.");
    }

    const requestedPage = Math.max(1, Number(page) || 1);
    const totalPages = Math.max(1, Number(data.pagination.total_pages) || 1);
    if (Number(data.pagination.total) > 0 && requestedPage > totalPages) {
      return loadVerificationBookings(totalPages);
    }

    verificationBookings = data.data.map(mapApiBooking);
    verificationPage = Math.min(requestedPage, totalPages);
    verificationPagination = {
      page: verificationPage,
      totalPages,
      total: Number(data.pagination.total) || 0,
    };
  }

  function mapApiBooking(booking) {
    return {
      id: String(booking.kode_booking || booking.id),
      backendId: Number(booking.id),
      userId: booking.user_id !== undefined && booking.user_id !== null ? Number(booking.user_id) : null,
      renter: booking.nama_penyewa,
      fieldId: String(booking.lapangan_id),
      fieldName: booking.nama_lapangan,
      fieldImage: booking.gambar_lapangan || "",
      date: String(booking.tanggal).slice(0, 10),
      start: String(booking.jam_mulai).slice(0, 5),
      end: String(booking.jam_selesai).slice(0, 5),
      duration: Number(booking.durasi_jam),
      total: Number(booking.total_biaya),
      status: booking.status,
      createdBy: booking.dibuat_oleh ? "staff" : "user",
      createdById: booking.dibuat_oleh !== undefined && booking.dibuat_oleh !== null ? Number(booking.dibuat_oleh) : null,
    };
  }

  function canCurrentStaffPayBooking(booking) {
    if (!booking || booking.status !== "terverifikasi") {
      return false;
    }
    const actorId = Number(currentUser?.id);
    if (!Number.isInteger(actorId) || actorId < 1) {
      return booking.createdBy === "staff";
    }
    return Number(booking.userId) === actorId || Number(booking.createdById) === actorId;
  }

  async function loadAllBookings(query = "") {
    const params = new URLSearchParams(query);
    params.set("page", "1");
    params.set("limit", "100");
    const allBookings = [];
    let totalPages = 1;

    do {
      const { response, data } = await fetchJson(`/api/booking?${params}`);
      if (!response.ok) {
        throw new Error(data.message || "Daftar booking gagal dimuat.");
      }
      if (!Array.isArray(data.data) || !data.pagination) {
        throw new Error("Respons daftar booking tidak valid.");
      }
      allBookings.push(...data.data.map(mapApiBooking));
      totalPages = Math.max(1, Number(data.pagination.total_pages) || 1);
      params.set("page", String(Number(params.get("page")) + 1));
    } while (Number(params.get("page")) <= totalPages);

    return allBookings;
  }

  async function loadStaffDashboard() {
    const [allBookings, pendingBookings] = await Promise.all([
      loadAllBookings(),
      loadAllBookings("status=menunggu_pembayaran"),
    ]);
    staffDashboardBookings = allBookings;
    verificationBookings = pendingBookings;
    verificationPage = 1;
    verificationPagination = {
      page: 1,
      totalPages: 1,
      total: pendingBookings.length,
    };
  }

  async function loadStaffBookings() {
    staffBookings = await loadAllBookings();
  }

  async function loadAuditLogs(page = auditPage, limit = auditLimit) {
    const requestedPage = Math.max(1, Number(page) || 1);
    const requestedLimit = Math.min(Math.max(Number(limit) || 10, 1), 100);
    const params = new URLSearchParams({
      page: String(requestedPage),
      limit: String(requestedLimit),
    });
    const { response, data } = await fetchJson(`/api/audit-log?${params}`);
    if (!response.ok) {
      throw new Error(data.message || "Riwayat audit log gagal dimuat.");
    }
    if (!Array.isArray(data.data) || !data.pagination) {
      throw new Error("Respons riwayat audit log tidak valid.");
    }

    const totalPages = Math.max(1, Number(data.pagination.total_pages) || 1);
    if (Number(data.pagination.total) > 0 && requestedPage > totalPages) {
      return loadAuditLogs(totalPages, requestedLimit);
    }

    const mapped = data.data.map((item) => {
      const bookingId = item.booking_id ? Number(item.booking_id) : null;
      const bookingCode = bookingId ? `BK-${String(bookingId).padStart(6, "0")}` : null;
      return {
        id: Number(item.id),
        userId: Number(item.user_id),
        actor: item.nama_user,
        actorRole: item.role,
        aksi: item.aksi,
        action: {
          login: "Login",
          booking: "Aktivitas booking",
          bayar: "Pembayaran",
          batal: "Pembatalan booking",
          ekspor: "Ekspor laporan",
        }[item.aksi] || item.aksi,
        bookingId,
        bookingCode,
        bookingStatus: item.booking_status || null,
        bookingUserId: item.booking_user_id !== null && item.booking_user_id !== undefined ? Number(item.booking_user_id) : null,
        bookingCreatedById: item.booking_dibuat_oleh !== null && item.booking_dibuat_oleh !== undefined ? Number(item.booking_dibuat_oleh) : null,
        details: bookingCode
          ? `${bookingCode}${item.nama_lapangan ? ` · ${item.nama_lapangan}` : ""}`
          : "—",
        createdAt: item.waktu,
      };
    });

    auditLogs.splice(0, auditLogs.length, ...mapped);
    auditPage = Math.min(requestedPage, totalPages);
    auditLimit = requestedLimit;
    auditPagination = {
      page: auditPage,
      totalPages,
      total: Number(data.pagination.total) || 0,
    };
  }

  async function loadAdminDashboard() {
    const [todayBookings, activityResult] = await Promise.all([
      loadAllBookings(`tanggal=${today}`),
      fetchJson("/api/audit-log?limit=5"),
    ]);
    if (!activityResult.response.ok) {
      throw new Error(activityResult.data.message || "Aktivitas terakhir gagal dimuat.");
    }
    if (!Array.isArray(activityResult.data.data)) {
      throw new Error("Respons dashboard Admin tidak valid.");
    }

    adminTodayBookings = todayBookings;
    adminDashboardActivity = activityResult.data.data.map((item) => ({
      actor: item.nama_user,
      action: {
        login: "Login",
        booking: "Aktivitas booking",
        bayar: "Pembayaran",
        batal: "Pembatalan booking",
        ekspor: "Ekspor laporan",
      }[item.aksi] || item.aksi,
      details: item.booking_id ? `Booking #${item.booking_id}` : "—",
      createdAt: item.waktu,
    }));
  }

  async function loadUserBookings() {
    const { response, data } = await fetchJson("/api/booking?limit=100");
    if (!response.ok) {
      throw new Error(data.message || "Riwayat booking gagal dimuat.");
    }
    if (!Array.isArray(data.data)) {
      throw new Error("Respons riwayat booking tidak valid.");
    }

    bookings.splice(0, bookings.length, ...data.data.map(mapApiBooking));
  }

  async function loadRevenueReport(start = revenueStart, end = revenueEnd) {
    const params = new URLSearchParams({ dari: start, sampai: end });
    const { response, data } = await fetchJson(`/api/laporan/pendapatan?${params}`);
    if (!response.ok) {
      throw new Error(data.message || "Laporan pendapatan gagal dimuat.");
    }
    if (!data.data?.summary || !Array.isArray(data.data.items)) {
      throw new Error("Respons laporan pendapatan tidak valid.");
    }
    revenueReport = data.data;
  }

  function getTariffForField(fieldId) {
    return tariffs.find((item) => item.fieldId === String(fieldId));
  }

  function tariffDisplayValue(value) {
    return value !== null
      && value !== undefined
      && value !== ""
      && Number.isFinite(Number(value))
      ? formatCurrency(Number(value))
      : "Belum diatur";
  }

  function timeToMinutes(value) {
    const [hour, minute] = value.split(":").map(Number);
    return hour * 60 + minute;
  }

  function minutesToTime(minutes) {
    const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
    const minute = String(minutes % 60).padStart(2, "0");
    return `${hour}:${minute}`;
  }

  function availableStartTimes(field) {
    const opening = timeToMinutes(field.opening);
    const closing = timeToMinutes(field.closing);
    const times = [];
    const firstFullHour = Math.ceil(opening / 60) * 60;
    for (let start = firstFullHour; start + 60 <= closing; start += 60) {
      times.push(minutesToTime(start));
    }
    return times;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  function renderPasswordField(id) {
    return `
      <div class="login-field">
        <label for="${id}">Password</label>
        <span class="password-input-wrap">
          <input id="${id}" name="password" type="password" autocomplete="current-password" placeholder="Masukkan password" required>
          <button class="password-toggle" type="button" data-password-toggle aria-label="Tampilkan password" aria-pressed="false" aria-controls="${id}">
            <svg class="password-eye" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" stroke="currentColor" stroke-width="2"></path>
              <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2"></circle>
            </svg>
            <svg class="password-eye-off" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" stroke="currentColor" stroke-width="2"></path>
              <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2"></circle>
              <path d="m3 3 18 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
            </svg>
          </button>
        </span>
      </div>
    `;
  }

  function renderLogin(mode = "login", notice = "", noticeType = "error", usernameValue = "") {
    document.title = "Login - Penyewaan Lapangan";
    const messageMarkup = `
      <p class="form-notice auth-message${noticeType === "error" ? " auth-message--error" : ""}" data-auth-message role="${noticeType === "success" ? "status" : "alert"}"${notice ? "" : " hidden"}>${notice ? escapeHtml(notice) : ""}</p>
    `;
    const loginForm = `
      <form class="login-card" id="login-form">
        <h1>Login</h1>
        <label class="login-field">
          Username
          <input name="username" type="text" autocomplete="username" placeholder="Masukkan username" value="${escapeHtml(usernameValue)}" required>
        </label>
        ${renderPasswordField("login-password")}
        ${messageMarkup}
        <button class="login-submit" type="submit">Login</button>
        <label class="remember-row">
          Ingatkan saya
          <input type="checkbox" name="remember">
        </label>
        <div class="demo-access">
          <p>Belum memiliki akun?</p>
          <nav class="demo-links" aria-label="Akun">
            <a href="#register" data-auth-view="register">Daftar akun penyewa</a>
          </nav>
        </div>
      </form>
    `;
    const registerForm = `
      <form class="login-card" id="register-form">
        <h1>Daftar Akun</h1>
        <label class="login-field">
          Nama
          <input name="nama" type="text" autocomplete="name" placeholder="Masukkan nama lengkap" required>
        </label>
        <label class="login-field">
          Username
          <input name="username" type="text" autocomplete="username" placeholder="Buat username" required>
        </label>
        ${renderPasswordField("register-password")}
        <label class="login-field">
          Nomor HP
          <input name="no_hp" type="tel" autocomplete="tel" placeholder="Masukkan nomor HP" required>
        </label>
        ${messageMarkup}
        <button class="login-submit" type="submit">Daftar</button>
        <div class="demo-access">
          <p>Sudah memiliki akun?</p>
          <nav class="demo-links" aria-label="Akun">
            <a href="#login" data-auth-view="login">Masuk</a>
          </nav>
        </div>
      </form>
    `;
    app.innerHTML = `
      <section class="login-page">
        ${mode === "register" ? registerForm : loginForm}
      </section>
    `;

    app.querySelectorAll("[data-auth-view]").forEach((link) => {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        renderLogin(link.dataset.authView);
      });
    });

    app.querySelectorAll("[data-password-toggle]").forEach((toggle) => {
      const passwordInput = app.querySelector(`#${toggle.getAttribute("aria-controls")}`);
      toggle.addEventListener("click", () => {
        const isVisible = passwordInput.type === "password";
        passwordInput.type = isVisible ? "text" : "password";
        toggle.setAttribute("aria-label", isVisible ? "Sembunyikan password" : "Tampilkan password");
        toggle.setAttribute("aria-pressed", String(isVisible));
      });
    });

    const loginFormElement = app.querySelector("#login-form");
    if (loginFormElement) {
      loginFormElement.addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const submitButton = form.querySelector('[type="submit"]');
        const username = form.elements.namedItem("username").value.trim();
        const password = form.elements.namedItem("password").value;
        setAuthMessage(form, "");
        submitButton.disabled = true;
        try {
          const { response, data } = await fetchJson("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username, password }),
          });
          if (!response.ok) {
            setAuthMessage(form, data.message || "Login gagal.");
            return;
          }
          const destination = roleDestination(data.user?.role);
          if (!destination) {
            setAuthMessage(form, "Role akun tidak dikenali.");
            return;
          }
          window.location.assign(destination);
        } catch (error) {
          setAuthMessage(form, authErrorMessage(error));
        } finally {
          if (submitButton.isConnected) {
            submitButton.disabled = false;
          }
        }
      });
    }

    const registerFormElement = app.querySelector("#register-form");
    if (registerFormElement) {
      registerFormElement.addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const submitButton = form.querySelector('[type="submit"]');
        const payload = {
          nama: form.elements.namedItem("nama").value.trim(),
          username: form.elements.namedItem("username").value.trim(),
          password: form.elements.namedItem("password").value,
          no_hp: form.elements.namedItem("no_hp").value.trim(),
        };
        setAuthMessage(form, "");
        submitButton.disabled = true;
        try {
          const { response, data } = await fetchJson("/api/auth/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          if (!response.ok) {
            setAuthMessage(form, data.message || "Pendaftaran gagal.");
            return;
          }
          renderLogin("login", data.message || "Akun berhasil dibuat. Silakan masuk.", "success", payload.username);
        } catch (error) {
          setAuthMessage(form, authErrorMessage(error));
        } finally {
          if (submitButton.isConnected) {
            submitButton.disabled = false;
          }
        }
      });
    }
  }

  function renderSidebar(role, route) {
    const links = navigation[role]
      .map(([label, target]) => `
        <a href="#${target}"${target === route || (target === "admin/lapangan" && ["admin/types", "admin/tariffs"].includes(route)) ? ' aria-current="page"' : ""}>${label}</a>
      `)
      .join("");

    return `
      <aside class="sidebar">
        <div class="brand">Penyewaan Lapangan</div>
        <nav class="side-nav" aria-label="Navigasi utama">${links}</nav>
        <button class="logout" type="button">Log out</button>
      </aside>
    `;
  }

  function renderDashboard(role) {
    if (role === "admin") {
      const revenue = Number(revenueReport?.summary.total_pendapatan) || 0;
      const activeToday = adminTodayBookings.filter((booking) =>
        ["menunggu_pembayaran", "terverifikasi", "dikonfirmasi"].includes(booking.status)
      ).length;
      const activeFields = demoFields.filter((field) => field.status === "aktif").length;
      const latestAudit = adminDashboardActivity[0];
      return `
        <section class="dashboard-content">
          ${pageNotice ? `<p class="form-notice" role="alert">${escapeHtml(pageNotice)}</p>` : ""}
          <div class="summary-grid admin-stat-grid">
            <a class="summary-card admin-stat-card" href="#admin/pendapatan">
              <span>Total pendapatan bulan ini</span><strong>${formatCurrency(revenue)}</strong><small>Booking terkonfirmasi atau selesai</small>
            </a>
            <a class="summary-card admin-stat-card" href="#admin/history">
              <span>Booking hari ini / aktif</span><strong>${activeToday}</strong><small>Menunggu pembayaran atau terkonfirmasi</small>
            </a>
            <a class="summary-card admin-stat-card" href="#admin/lapangan">
              <span>Lapangan aktif</span><strong>${activeFields} / ${demoFields.length}</strong><small>Dari semua lapangan terdaftar</small>
            </a>
            <article class="summary-card admin-stat-card">
              <span>Aktivitas terakhir</span><strong>${adminDashboardActivity.length}</strong><small>${latestAudit ? `${escapeHtml(latestAudit.action)} · ${formatDateTime(latestAudit.createdAt)}` : "Belum ada aktivitas"}</small>
            </article>
          </div>
          <section class="content-panel recent-activity-panel">
            <div class="panel-toolbar"><h2>Aktivitas terakhir</h2></div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>User</th><th>Aksi</th><th>Detail</th><th>Waktu</th></tr></thead>
                <tbody>
                  ${adminDashboardActivity.slice(0, 5).map((entry) => `
                    <tr>
                      <td>${escapeHtml(entry.actor)}</td>
                      <td>${escapeHtml(entry.action)}</td>
                      <td>${escapeHtml(entry.details || "—")}</td>
                      <td>${formatDateTime(entry.createdAt)}</td>
                    </tr>
                  `).join("") || '<tr><td class="table-empty" colspan="4">Belum ada aktivitas terbaru.</td></tr>'}
                </tbody>
              </table>
            </div>
          </section>
        </section>
      `;
    }

    if (role === "staff") {
      const countByStatus = (status) => staffDashboardBookings.filter((booking) => booking.status === status).length;
      const pendingBookings = verificationBookings;
      return `
        <section class="dashboard-content">
          ${pageNotice ? `<p class="form-notice" role="alert">${escapeHtml(pageNotice)}</p>` : ""}
          <div class="summary-grid">
            <article class="summary-card"><span>Menunggu verifikasi</span><strong>${countByStatus("menunggu_pembayaran")}</strong></article>
            <article class="summary-card"><span>Menunggu pembayaran</span><strong>${countByStatus("terverifikasi")}</strong></article>
            <article class="summary-card"><span>Pembayaran dikonfirmasi</span><strong>${countByStatus("dikonfirmasi")}</strong></article>
            <article class="summary-card"><span>Booking selesai</span><strong>${countByStatus("selesai")}</strong></article>
          </div>
          <section class="content-panel staff-pending-panel">
            <div class="panel-toolbar">
              <h2>Booking perlu diverifikasi</h2>
              <span>${verificationPagination.total} menunggu verifikasi</span>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Kode</th><th>Penyewa</th><th>Lapangan</th><th>Tanggal</th><th>Waktu</th><th>Total</th><th>Status &amp; aksi</th></tr></thead>
                <tbody>${renderBookingRows(pendingBookings, true)}</tbody>
              </table>
            </div>
          </section>
        </section>
      `;
    }

    const fieldCategories = [...new Set([...fieldTypes, ...demoFields.map((field) => field.type)])].sort();
    return `
      <section class="dashboard-content">
        ${pageNotice ? `<p class="form-notice auth-message--error" role="alert">${escapeHtml(pageNotice)}</p>` : ""}
        <label class="search-box field-search">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="10.8" cy="10.8" r="7.2" stroke="currentColor" stroke-width="2.2"></circle>
            <path d="m16.2 16.2 5 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"></path>
          </svg>
          <input type="search" data-field-search aria-label="Cari nama lapangan" placeholder="Cari nama lapangan">
        </label>
        <section class="content-panel field-catalog">
          <div class="panel-toolbar"><h2>Jadwal Lapangan</h2><span>Harga per jam · pilih lapangan</span></div>
          <div class="field-filter-dropdowns" aria-label="Filter lapangan">
            <details class="field-filter-dropdown" data-filter-label="Kategori lapangan">
              <summary aria-label="Kategori lapangan"><span>Kategori lapangan</span></summary>
              <div class="filter-dropdown-menu" role="group" aria-label="Pilih kategori lapangan">
                ${fieldCategories.map((category) => `<label class="filter-dropdown-option"><input type="checkbox" data-field-filter="category" value="${escapeHtml(category)}"><span>${escapeHtml(category)}</span></label>`).join("")}
              </div>
            </details>
            <details class="field-filter-dropdown" data-filter-label="Kategori biaya">
              <summary aria-label="Kategori biaya"><span>Kategori biaya</span></summary>
              <div class="filter-dropdown-menu" role="group" aria-label="Pilih kategori biaya">
                <label class="filter-dropdown-option"><input type="checkbox" data-field-filter="price" value="75-100"><span>Rp 75.000–100.000</span></label>
                <label class="filter-dropdown-option"><input type="checkbox" data-field-filter="price" value="100-250"><span>Rp 100.000–250.000</span></label>
                <label class="filter-dropdown-option"><input type="checkbox" data-field-filter="price" value="250-500"><span>Rp 250.000–500.000</span></label>
                <label class="filter-dropdown-option"><input type="checkbox" data-field-filter="price" value="500-1000"><span>Rp 500.000–1.000.000</span></label>
              </div>
            </details>
            <details class="field-filter-dropdown" data-filter-label="Ketersediaan">
              <summary aria-label="Ketersediaan"><span>Ketersediaan</span></summary>
              <div class="filter-dropdown-menu" role="group" aria-label="Pilih ketersediaan">
                <label class="filter-dropdown-option"><input type="checkbox" data-field-filter="availability" value="aktif"><span>Tersedia</span></label>
                <label class="filter-dropdown-option"><input type="checkbox" data-field-filter="availability" value="nonaktif"><span>Tidak tersedia</span></label>
              </div>
            </details>
          </div>
          <p class="field-filter-status" data-field-filter-status aria-live="polite"></p>
          <div class="field-grid field-grid--catalog">
            ${demoFields.map((field) => `
              <article class="field-card" data-field-row data-field-name="${escapeHtml(field.name.toLocaleLowerCase())}" data-field-type="${escapeHtml(field.type)}" data-field-rate="${field.rate}" data-field-availability="${field.status === "aktif" ? "aktif" : "nonaktif"}">
                <button class="field-card-select" type="button" data-select-field="${field.id}"${field.status === "aktif" ? "" : " disabled"}>
                  <div class="field-image">${field.image ? `<img src="${escapeHtml(field.image)}" alt="Lapangan ${escapeHtml(field.name)}">` : "<span>Foto Lapangan</span>"}</div>
                  <div class="field-info">
                    <div class="field-card-title">
                      <h2>${escapeHtml(field.name)}</h2>
                      <span class="availability-label${field.status === "aktif" ? "" : " availability-label--unavailable"}">${field.status === "aktif" ? "Tersedia" : "Tidak tersedia"}</span>
                    </div>
                    <p>${escapeHtml(field.type)}</p>
                    <strong>${field.rate > 0 ? `${formatCurrency(field.rate)} <small>/ jam</small>` : "Tarif belum diatur"}</strong>
                    <span class="field-card-action">${field.status === "aktif" ? "Pilih lapangan" : "Tidak tersedia"}</span>
                  </div>
                </button>
              </article>
            `).join("")}
          </div>
          <p class="field-empty" data-no-field-results hidden>Tidak ada lapangan yang sesuai dengan filter.</p>
        </section>
        ${renderBookingForm("user")}
      </section>
    `;
  }

  function renderBookingForm(role) {
    const isStaff = role === "staff";
    const localDate = new Date();
    const minDate = [
      localDate.getFullYear(),
      String(localDate.getMonth() + 1).padStart(2, "0"),
      String(localDate.getDate()).padStart(2, "0"),
    ].join("-");

    const formMarkup = `
      <form class="booking-form" id="booking-form" data-role="${role}">
        ${isStaff ? `
          <label class="form-field booking-date-field">Lapangan
            <select name="field" required>
              <option value="">Pilih lapangan</option>
              ${demoFields.filter((field) => field.status === "aktif").map((field) => `<option value="${field.id}">${escapeHtml(field.name)} — ${field.rate > 0 ? `${formatCurrency(field.rate)}/jam` : "tarif belum diatur"}</option>`).join("")}
            </select>
          </label>
        ` : '<input name="field" type="hidden" required>'}
        <label class="form-field booking-date-field">Tanggal
          <input name="date" type="date" min="${minDate}" required>
        </label>
        <div class="booking-time-grid">
          <label class="form-field">Jam mulai
            <select name="startTime" required>
              <option value="">Pilih lapangan terlebih dahulu</option>
            </select>
          </label>
          <label class="form-field">Durasi sewa
            <select name="duration" required disabled>
              <option value="">Pilih jam mulai terlebih dahulu</option>
            </select>
          </label>
        </div>
        <section class="booking-tariff-info" data-booking-tariff>
          <strong>Tarif per jam lapangan</strong>
          <div class="booking-tariff-grid" data-booking-tariff-rates>
            <span>Pilih lapangan untuk melihat tarif.</span>
          </div>
        </section>
        <div class="booking-estimate" aria-live="polite">
          <span>Waktu booking <strong data-time-range>—</strong></span>
          <span>Durasi <strong data-duration>—</strong></span>
          <span>Tipe hari <strong data-day-type>—</strong></span>
          <span>Estimasi harga <strong data-total>—</strong></span>
        </div>
        <p class="booking-error" data-booking-error role="alert" hidden></p>
        <button class="primary-button booking-submit" type="submit">${isStaff ? "Booking untuk diri sendiri" : "Minta verifikasi"}</button>
      </form>
    `;
    if (isStaff) {
      return `<section class="content-panel booking-panel">${formMarkup}</section>`;
    }

    return `
      <div class="booking-modal" id="booking-modal" hidden>
        <div class="booking-modal-backdrop" data-close-modal></div>
        <section class="booking-modal-dialog" role="dialog" aria-modal="true" aria-label="Pilih tanggal dan waktu booking">
          <button class="modal-close" type="button" data-close-modal aria-label="Tutup">×</button>
          ${formMarkup}
        </section>
      </div>
    `;
  }

  function renderBookingRows(items, isStaff, allowStaffActions = true) {
    if (items.length === 0) {
      return `<tr><td class="table-empty" colspan="${isStaff ? 7 : 6}">Belum ada booking.</td></tr>`;
    }

    return items.map((booking) => {
      const statusText = {
        menunggu_pembayaran: "Menunggu verifikasi",
        terverifikasi: "Menunggu pembayaran",
        dikonfirmasi: "Lunas",
        dibatalkan: "Dibatalkan",
        selesai: "Selesai",
      }[booking.status];
      const actions = isStaff && allowStaffActions ? `
        <div class="table-actions">
          ${booking.status === "menunggu_pembayaran" ? `<button class="text-action" type="button" data-booking-action="confirm" data-booking-id="${booking.id}">Verifikasi</button>` : ""}
          ${canCurrentStaffPayBooking(booking) ? `<button class="text-action" type="button" data-booking-action="pay" data-booking-id="${booking.id}">Bayar</button>` : ""}
          ${["menunggu_pembayaran", "terverifikasi", "dikonfirmasi"].includes(booking.status) ? `<button class="text-action text-action--danger" type="button" data-booking-action="cancel" data-booking-id="${booking.id}">Batalkan</button>` : ""}
          ${booking.status === "dikonfirmasi" ? `<button class="text-action" type="button" data-booking-action="finish" data-booking-id="${booking.id}">Selesaikan</button>` : ""}
        </div>
      ` : "";
      const proofAction = `<button class="text-action" type="button" data-view-receipt="${booking.id}">Bukti</button>`;

      return `
        <tr>
          <td>${escapeHtml(booking.id)}</td>
          ${isStaff ? `<td>${escapeHtml(booking.renter)}<small>${booking.createdBy === "staff" ? "Dibuat petugas" : "Dibuat penyewa"}</small></td>` : ""}
          <td>${escapeHtml(booking.fieldName)}</td>
          <td>${escapeHtml(booking.date)}</td>
          <td>${escapeHtml(booking.start)}–${escapeHtml(booking.end)} WIB (${booking.duration} jam)</td>
          <td>${formatCurrency(booking.total)}</td>
          <td>
            <span class="status">${statusText}</span>
            ${booking.verificationRequestedAt ? '<small class="verification-request-status">Permintaan verifikasi dikirim</small>' : ""}
            ${actions}<div class="table-actions">${proofAction}</div>
          </td>
        </tr>
      `;
    }).join("");
  }

  function renderBookingsPage(role) {
    const visibleBookings = bookings.filter((booking) => booking.createdBy === "user");
    return `
      <header class="page-heading"><h1>Riwayat Booking</h1></header>
      ${pageNotice ? `<p class="form-notice" role="status">${escapeHtml(pageNotice)}</p>` : ""}
      <section class="content-panel">
        <div class="panel-toolbar"><h2>Booking saya</h2></div>
        <div class="table-wrap">
          <table>
            <thead><tr>
              <th>Kode</th>
              <th>Lapangan</th><th>Tanggal</th><th>Waktu</th><th>Total</th><th>Status &amp; aksi</th>
            </tr></thead>
            <tbody>${renderBookingRows(visibleBookings, false)}</tbody>
          </table>
        </div>
        <a class="secondary-button booking-proof-link" href="#${role}/receipt">Lihat bukti booking</a>
      </section>
    `;
  }

  function renderStaffBookingsPage() {
    return `
      <header class="page-heading"><h1>Riwayat Booking</h1></header>
      ${pageNotice ? `<p class="form-notice" role="status">${escapeHtml(pageNotice)}</p>` : ""}
      <section class="content-panel">
        <div class="panel-toolbar"><h2>Riwayat booking penyewa dan petugas</h2><span>${staffBookings.length} booking</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kode</th><th>Penyewa</th><th>Lapangan</th><th>Tanggal</th><th>Waktu</th><th>Total</th><th>Status &amp; bukti</th></tr></thead>
            <tbody>${renderBookingRows(staffBookings, true)}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderStaffCreatePage() {
    return `
      <header class="page-heading"><h1>Booking untuk diri sendiri</h1></header>
      ${pageNotice ? `<p class="form-notice" role="status">${escapeHtml(pageNotice)}</p>` : ""}
      ${renderBookingForm("staff")}
    `;
  }

  function renderVerificationPage() {
    return `
      <header class="page-heading"><h1>Verifikasi Booking</h1></header>
      ${pageNotice ? `<p class="form-notice" role="status">${escapeHtml(pageNotice)}</p>` : ""}
      <section class="content-panel">
        <div class="panel-toolbar">
          <h2>Booking penyewa dan petugas menunggu verifikasi</h2>
          <span>${verificationPagination.total} booking</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Kode</th><th>Penyewa</th><th>Lapangan</th><th>Tanggal</th><th>Waktu</th><th>Total</th><th>Status &amp; aksi</th></tr></thead>
            <tbody>${renderBookingRows(verificationBookings, true)}</tbody>
          </table>
        </div>
        <div class="pagination-controls" aria-label="Halaman verifikasi booking">
          <button class="secondary-button" type="button" data-verification-page="${Math.max(1, verificationPage - 1)}"${verificationPage <= 1 ? " disabled" : ""}>Sebelumnya</button>
          <span>Halaman ${verificationPagination.page} dari ${verificationPagination.totalPages}</span>
          <button class="secondary-button" type="button" data-verification-page="${Math.min(verificationPagination.totalPages, verificationPage + 1)}"${verificationPage >= verificationPagination.totalPages ? " disabled" : ""}>Berikutnya</button>
        </div>
      </section>
    `;
  }

  function attachBookingForm() {
    const form = document.getElementById("booking-form");
    if (!form) {
      return;
    }

    const selectedField = form.elements.namedItem("field");
    const dateInput = form.elements.namedItem("date");
    const startTimeInput = form.elements.namedItem("startTime");
    const durationInput = form.elements.namedItem("duration");
    const timeRangeOutput = form.querySelector("[data-time-range]");
    const durationOutput = form.querySelector("[data-duration]");
    const dayTypeOutput = form.querySelector("[data-day-type]");
    const totalOutput = form.querySelector("[data-total]");
    const tariffRatesOutput = form.querySelector("[data-booking-tariff-rates]");
    let estimateRequest = 0;
    let estimateTimer = null;

    const updateTariffInfo = () => {
      const field = demoFields.find((item) => item.id === String(selectedField.value));
      if (!field) {
        tariffRatesOutput.innerHTML = "<span>Pilih lapangan untuk melihat tarif.</span>";
        return;
      }

      const tariff = getTariffForField(field.id) || {
        weekdayRates: { day: null, night: null },
        weekendRates: { day: null, night: null },
      };
      tariffRatesOutput.innerHTML = `
        <span>Weekday (Senin–Jumat)<strong>Siang: ${tariffDisplayValue(tariff.weekdayRates.day)}</strong><strong>Malam: ${tariffDisplayValue(tariff.weekdayRates.night)}</strong></span>
        <span>Weekend (Sabtu–Minggu)<strong>Siang: ${tariffDisplayValue(tariff.weekendRates.day)}</strong><strong>Malam: ${tariffDisplayValue(tariff.weekendRates.night)}</strong></span>
      `;
    };

    const updateStartTimeOptions = () => {
      const field = demoFields.find((item) => item.id === String(selectedField.value) && item.status === "aktif");
      const options = field ? availableStartTimes(field) : [];
      startTimeInput.innerHTML = `<option value="">${field ? "Pilih jam mulai" : "Pilih lapangan terlebih dahulu"}</option>${options.map((time) => `<option value="${time}">${time}</option>`).join("")}`;
      durationInput.innerHTML = '<option value="">Pilih jam mulai terlebih dahulu</option>';
      durationInput.disabled = true;
    };

    const updateDurationOptions = () => {
      const field = demoFields.find((item) => item.id === String(selectedField.value) && item.status === "aktif");
      const start = timeToMinutes(startTimeInput.value);
      const closing = field ? timeToMinutes(field.closing) : NaN;
      const maxDuration = Number.isFinite(start) && Number.isFinite(closing)
        ? Math.floor((closing - start) / 60)
        : 0;
      const previousDuration = Number(durationInput.value);
      durationInput.innerHTML = `<option value="">Pilih durasi</option>${Array.from({ length: Math.max(0, maxDuration) }, (_, index) => {
        const hours = index + 1;
        return `<option value="${hours}">${hours} jam</option>`;
      }).join("")}`;
      durationInput.disabled = maxDuration < 1;
      if (previousDuration >= 1 && previousDuration <= maxDuration) {
        durationInput.value = String(previousDuration);
      }
    };

    const updateEstimate = async () => {
      const requestId = ++estimateRequest;
      const field = demoFields.find((item) => item.id === String(selectedField.value));
      const startMinutes = startTimeInput.value ? timeToMinutes(startTimeInput.value) : NaN;
      const durationHours = Number(durationInput.value);
      const endMinutes = startMinutes + durationHours * 60;
      if (
        !field
        || !dateInput.value
        || !Number.isFinite(startMinutes)
        || !Number.isInteger(durationHours)
        || durationHours < 1
        || startMinutes < timeToMinutes(field.opening)
        || endMinutes > timeToMinutes(field.closing)
      ) {
        timeRangeOutput.textContent = "—";
        durationOutput.textContent = "—";
        dayTypeOutput.textContent = "—";
        totalOutput.textContent = "—";
        return null;
      }

      const estimate = {
        start: minutesToTime(startMinutes),
        end: minutesToTime(endMinutes),
        duration: durationHours,
      };
      timeRangeOutput.textContent = `${estimate.start}–${estimate.end} WIB`;
      durationOutput.textContent = `${estimate.duration} jam`;
      dayTypeOutput.textContent = new Date(`${dateInput.value}T00:00:00`).getDay() % 6 === 0
        ? "Weekend"
        : "Weekday";
      totalOutput.textContent = "Menghitung…";

      const params = new URLSearchParams({
        lapangan_id: field.id,
        tanggal: dateInput.value,
        jam_mulai: estimate.start,
        jam_selesai: estimate.end,
      });
      try {
        const { response, data } = await fetchJson(`/api/booking/preview?${params}`);
        if (!response.ok) {
          throw new Error(data.message || "Estimasi tarif gagal dihitung.");
        }
        const result = data.data;
        if (
          requestId !== estimateRequest
          || !result
          || !Number.isFinite(Number(result.total_biaya))
          || !Number.isFinite(Number(result.durasi_jam))
        ) {
          return null;
        }
        const dayLabel = result.tipe_hari === "weekend" ? "Weekend" : "Weekday";
        timeRangeOutput.textContent = `${estimate.start}–${estimate.end} WIB`;
        durationOutput.textContent = `${Number(result.durasi_jam)} jam`;
        dayTypeOutput.textContent = dayLabel;
        totalOutput.textContent = formatCurrency(Number(result.total_biaya));
        return {
          field,
          ...estimate,
          duration: Number(result.durasi_jam),
          total: Number(result.total_biaya),
          rate: Number(result.total_biaya) / Number(result.durasi_jam),
        };
      } catch (error) {
        if (requestId === estimateRequest) {
          timeRangeOutput.textContent = "—";
          durationOutput.textContent = "—";
          dayTypeOutput.textContent = "—";
          totalOutput.textContent = "—";
          const message = form.querySelector("[data-booking-error]");
          message.textContent = error instanceof Error ? error.message : "Estimasi tarif gagal dihitung.";
          message.hidden = false;
        }
        return null;
      }
    };

    const scheduleEstimate = () => {
      clearTimeout(estimateTimer);
      estimateTimer = setTimeout(() => void updateEstimate(), 100);
    };

    form.addEventListener("input", () => {
      form.querySelector("[data-booking-error]").hidden = true;
      scheduleEstimate();
    });
    form.addEventListener("change", (event) => {
      form.querySelector("[data-booking-error]").hidden = true;
      if (event.target === selectedField) {
        updateStartTimeOptions();
        updateTariffInfo();
      } else if (event.target === startTimeInput) {
        updateDurationOptions();
      }
      scheduleEstimate();
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearTimeout(estimateTimer);
      const submitButton = form.querySelector('[type="submit"]');
      submitButton.disabled = true;
      const estimate = await updateEstimate();
      if (!estimate) {
        const error = form.querySelector("[data-booking-error]");
        if (error.hidden) {
          error.textContent = "Pilih lapangan, tanggal, jam mulai, dan durasi sewa.";
          error.hidden = false;
        }
        submitButton.disabled = false;
        return;
      }

      const routeRole = form.dataset.role;
      try {
        const payload = {
          lapangan_id: Number(estimate.field.id),
          tanggal: dateInput.value,
          jam_mulai: estimate.start,
          jam_selesai: estimate.end,
        };
        const { response, data } = await fetchJson("/api/booking", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok || !data.data?.id) {
          throw new Error(data.message || "Booking gagal dibuat.");
        }
        const booking = {
          ...mapApiBooking(data.data),
          rate: estimate.rate,
        };
        bookings.unshift(booking);
        recordAudit(actorForRole(routeRole), "Buat booking", booking.id);
        pageNotice = `Booking ${booking.id} berhasil dibuat. Status: menunggu_pembayaran. Total ${formatCurrency(estimate.total)}.`;
        selectReceiptBooking(booking.id);
        goTo(`${routeRole}/receipt`);
      } catch (error) {
        const message = form.querySelector("[data-booking-error]");
        message.textContent = error instanceof Error ? error.message : "Booking gagal dibuat.";
        message.hidden = false;
        submitButton.disabled = false;
      }
    });

    updateTariffInfo();
  }

  function attachBookingActions() {
    app.querySelectorAll("[data-booking-action]").forEach((button) => {
      button.addEventListener("click", async () => {
        const action = button.dataset.bookingAction;
        const booking = [...verificationBookings, ...staffBookings].find(
          (item) => item.id === button.dataset.bookingId
        );
        const endpoint = {
          confirm: "verifikasi",
          pay: "bayar",
          cancel: "batal",
          finish: "selesai",
        }[action];
        if (!booking || !endpoint) {
          return;
        }

        button.disabled = true;
        try {
          const { response, data } = await fetchJson(`/api/booking/${booking.backendId}/${endpoint}`, {
            method: "PATCH",
          });
          if (!response.ok) {
            throw new Error(data.message || "Aksi booking gagal.");
          }
          pageNotice = action === "confirm"
            ? `Booking ${booking.id} berhasil diverifikasi. Pembayaran dapat dilanjutkan.`
            : action === "pay"
              ? `Pembayaran booking ${booking.id} berhasil. Pendapatan telah tercatat.`
              : action === "finish"
                ? `Booking ${booking.id} berhasil diselesaikan.`
                : `Booking ${booking.id} berhasil dibatalkan.`;
          recordAudit("Petugas", {
            confirm: "Verifikasi booking",
            pay: "Bayar booking",
            cancel: "Batalkan booking",
            finish: "Selesaikan booking",
          }[action], booking.id);
          if (currentRoute() === "staff/dashboard") {
            await loadStaffDashboard();
          } else if (currentRoute() === "staff/bookings") {
            await loadStaffBookings();
          } else {
            await loadVerificationBookings();
          }
        } catch (error) {
          pageNotice = error instanceof Error ? error.message : "Aksi booking gagal.";
        }
        render();
      });
    });
  }

  function renderEmptyPage(route) {
    const title = pageTitles[route];
    return `
      <header class="page-heading">
        <h1>${title}</h1>
      </header>
      <section class="content-panel">
        <p class="empty-state">Belum ada data untuk ditampilkan.</p>
      </section>
    `;
  }

  function renderMasterTabs(route) {
    const tabs = [
      ["Jenis Lapangan", "admin/types"],
      ["Data Lapangan", "admin/lapangan"],
      ["Tarif Lapangan", "admin/tariffs"],
    ];
    return `
      <nav class="master-tabs" aria-label="Kelola data master">
        ${tabs.map(([label, target]) => `<a href="#${target}"${route === target ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
      </nav>
    `;
  }

  function renderTypesManager() {
    const currentType = fieldTypeOptions.find((type) => String(type.id) === String(editingTypeId));
    return `
      <section class="content-panel admin-form-panel">
        <h2>${currentType ? "Edit jenis lapangan" : "Tambah jenis lapangan"}</h2>
        <form class="admin-inline-form" data-type-form>
          <label class="form-field">Nama jenis lapangan
            <input name="name" type="text" value="${escapeHtml(currentType?.name || "")}" placeholder="Contoh: Futsal" required>
          </label>
          <div class="admin-form-actions">
            <button class="primary-button" type="submit">${currentType ? "Simpan perubahan" : "Tambah jenis"}</button>
            ${currentType ? '<button class="secondary-button" type="button" data-cancel-type-edit>Batal</button>' : ""}
          </div>
        </form>
      </section>
      <section class="content-panel admin-list-panel">
        <div class="panel-toolbar"><h2>Daftar jenis lapangan</h2><span>${fieldTypeOptions.length} jenis</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Jenis lapangan</th><th>Jumlah lapangan</th><th>Aksi</th></tr></thead>
            <tbody>
              ${fieldTypeOptions.map((type) => `
                <tr>
                  <td>${escapeHtml(type.name)}</td>
                  <td>${demoFields.filter((field) => field.typeId === type.id).length}</td>
                  <td class="table-actions-cell">
                    <button class="text-action" type="button" data-edit-type="${type.id}">Edit</button>
                    <button class="text-action text-action--danger" type="button" data-delete-type="${type.id}">Hapus</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderFieldsManager() {
    const field = demoFields.find((item) => item.id === editingFieldId);
    return `
      <section class="content-panel admin-form-panel">
        <h2>${field ? "Edit data lapangan" : "Tambah lapangan"}</h2>
        <form class="admin-form-grid" data-field-form>
          <label class="form-field">Nama lapangan
            <input name="name" type="text" value="${escapeHtml(field?.name || "")}" required>
          </label>
          <label class="form-field">Jenis lapangan
            <select name="type" required>
              <option value="">Pilih jenis</option>
              ${fieldTypeOptions.map((type) => `<option value="${type.id}"${field?.typeId === type.id ? " selected" : ""}>${escapeHtml(type.name)}</option>`).join("")}
            </select>
          </label>
          <label class="form-field">Jam buka
            <input name="opening" type="time" value="${escapeHtml(field?.opening || "06:00")}" required>
          </label>
          <label class="form-field">Jam tutup
            <input name="closing" type="time" value="${escapeHtml(field?.closing || "23:00")}" required>
          </label>
          <label class="form-field">Jam mulai lampu
            <input name="lightStart" type="time" value="${escapeHtml(field?.lightStart || "18:00")}" required>
          </label>
          <label class="form-field">Status
            <select name="status">
              <option value="aktif"${!field || field.status === "aktif" ? " selected" : ""}>Aktif</option>
              <option value="nonaktif"${field?.status === "nonaktif" ? " selected" : ""}>Nonaktif</option>
            </select>
          </label>
          <label class="form-field form-field--wide">Gambar lapangan
            <input name="image" type="file" accept="image/*">
          </label>
          ${field?.image ? `<img class="field-upload-preview" src="${escapeHtml(field.image)}" alt="Gambar ${escapeHtml(field.name)}">` : ""}
          <div class="admin-form-actions form-field--wide">
            <button class="primary-button" type="submit">${field ? "Simpan perubahan" : "Tambah lapangan"}</button>
            ${field ? '<button class="secondary-button" type="button" data-cancel-field-edit>Batal</button>' : ""}
          </div>
        </form>
      </section>
      <section class="content-panel admin-list-panel">
        <div class="panel-toolbar"><h2>Daftar lapangan</h2><span>${demoFields.length} lapangan</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Lapangan</th><th>Gambar</th><th>Jenis</th><th>Jam buka–tutup</th><th>Mulai lampu</th><th>Status</th><th>Aksi</th></tr></thead>
            <tbody>
              ${demoFields.map((item) => `
                <tr>
                  <td>${escapeHtml(item.name)}</td>
                  <td>${item.image ? `<img class="admin-field-thumb" src="${escapeHtml(item.image)}" alt="Gambar ${escapeHtml(item.name)}">` : '<span class="image-placeholder">Belum ada gambar</span>'}</td>
                  <td>${escapeHtml(item.type)}</td>
                  <td>${escapeHtml(item.opening)}–${escapeHtml(item.closing)}</td>
                  <td>${escapeHtml(item.lightStart)}</td>
                  <td><span class="status ${item.status === "aktif" ? "status--paid" : "status--waiting"}">${item.status === "aktif" ? "Aktif" : "Nonaktif"}</span></td>
                  <td class="table-actions-cell">
                    <button class="text-action" type="button" data-edit-field="${item.id}">Edit</button>
                    <button class="text-action text-action--danger" type="button" data-delete-field="${item.id}">Hapus</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderTariffsManager() {
    const field = demoFields.find((item) => item.id === selectedTariffFieldId) || demoFields[0];
    if (!field) {
      return '<section class="content-panel"><p class="empty-state">Tambahkan lapangan sebelum mengatur tarif.</p></section>';
    }
    const tariff = getTariffForField(field.id) || {
      weekdayRates: { day: null, night: null },
      weekendRates: { day: null, night: null },
    };
    const weekdayWeekend = [
      ["weekdayRates", "Weekday (Senin–Jumat)"],
      ["weekendRates", "Weekend (Sabtu–Minggu)"],
    ];
    return `
      <section class="content-panel admin-form-panel">
        <h2>Atur tarif per jam</h2>
        <form class="admin-form-grid" data-tariff-form>
          <label class="form-field form-field--wide">Pilih lapangan
            <select name="fieldId" data-tariff-field>
              ${demoFields.map((item) => `<option value="${item.id}"${field.id === item.id ? " selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}
            </select>
          </label>
          <p class="form-hint form-field--wide">Atur tarif per jam menurut tipe hari. Jam mulai sebelum pukul 17.00 menggunakan tarif siang tanpa lampu; mulai pukul 17.00 menggunakan tarif malam dengan lampu.</p>
          <div class="tariff-periods form-field--wide">
            ${weekdayWeekend.map(([periodKey, periodLabel]) => `
              <section class="tariff-period">
                <h3>${periodLabel}</h3>
                <div class="tariff-hourly-grid">
                  ${tariffPeriods.map((period) => `
                    <label class="form-field">${period.label}
                      <small>Tarif per jam</small>
                      <input name="${periodKey}_${period.id}" type="number" min="0" step="1000" value="${tariff[periodKey][period.id] ?? ""}" required>
                    </label>
                  `).join("")}
                </div>
              </section>
            `).join("")}
          </div>
          <div class="admin-form-actions form-field--wide">
            <button class="primary-button" type="submit">Simpan tarif</button>
          </div>
        </form>
      </section>
      <section class="content-panel admin-list-panel">
        <div class="panel-toolbar"><h2>Daftar tarif tersimpan</h2><span>Tarif per jam (Rp)</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Lapangan</th><th>Weekday siang tanpa lampu</th><th>Weekday malam pakai lampu</th><th>Weekend siang tanpa lampu</th><th>Weekend malam pakai lampu</th><th>Aksi</th></tr></thead>
            <tbody>
              ${demoFields.map((item) => {
      const itemTariff = getTariffForField(item.id) || {
        weekdayRates: { day: null, night: null },
        weekendRates: { day: null, night: null },
      };
      return `<tr>
                  <td>${escapeHtml(item.name)}</td>
                  <td>${tariffDisplayValue(itemTariff.weekdayRates.day)}</td>
                  <td>${tariffDisplayValue(itemTariff.weekdayRates.night)}</td>
                  <td>${tariffDisplayValue(itemTariff.weekendRates.day)}</td>
                  <td>${tariffDisplayValue(itemTariff.weekendRates.night)}</td>
                  <td><button class="text-action" type="button" data-edit-tariff="${item.id}">Atur</button></td>
                </tr>`;
    }).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderMasterPage(route) {
    const currentTab = route === "admin/types" ? "types" : route === "admin/tariffs" ? "tariffs" : "fields";
    const title = pageTitles[route];
    const content = currentTab === "types"
      ? renderTypesManager()
      : currentTab === "tariffs"
        ? renderTariffsManager()
        : renderFieldsManager();
    return `
      <header class="page-heading"><h1>${title}</h1></header>
      ${renderMasterTabs(route)}
      ${pageNotice ? `<p class="form-notice" role="status">${escapeHtml(pageNotice)}</p>` : ""}
      ${content}
    `;
  }

  function renderUsersPage() {
    const user = demoUsers.find((item) => item.id === editingUserId);
    return `
      <header class="page-heading"><h1>Kelola User</h1></header>
      ${pageNotice ? `<p class="form-notice" role="status">${escapeHtml(pageNotice)}</p>` : ""}
      <section class="content-panel admin-form-panel">
        <h2>${user ? "Edit pengguna" : "Tambah pengguna"}</h2>
        <form class="admin-form-grid" data-user-form>
          <label class="form-field">Nama
            <input name="name" type="text" value="${escapeHtml(user?.name || "")}" required>
          </label>
          <label class="form-field">Nomor HP
            <input name="phone" type="tel" autocomplete="tel" value="${escapeHtml(user?.phone || "")}" required>
          </label>
          <label class="form-field">Role
            <select name="role">
              <option value="admin"${user?.role === "admin" ? " selected" : ""}>Admin</option>
              <option value="petugas"${!user || user.role === "petugas" ? " selected" : ""}>Petugas</option>
              <option value="penyewa"${user?.role === "penyewa" ? " selected" : ""}>Penyewa</option>
            </select>
          </label>
          <div class="admin-form-actions form-field--wide">
            <button class="primary-button" type="submit">${user ? "Simpan perubahan" : "Tambah user"}</button>
            ${user ? '<button class="secondary-button" type="button" data-cancel-user-edit>Batal</button>' : ""}
          </div>
        </form>
      </section>
      <section class="content-panel admin-list-panel">
        <div class="panel-toolbar"><h2>Daftar pengguna</h2><span>${demoUsers.length} user</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Nama</th><th>Nomor HP</th><th>Role</th><th>Aksi</th></tr></thead>
            <tbody>
              ${demoUsers.map((item) => `
                <tr>
                  <td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.phone)}</td><td>${escapeHtml(item.role)}</td>
                  <td class="table-actions-cell">
                    <button class="text-action" type="button" data-edit-user="${item.id}">Edit role</button>
                    <button class="text-action text-action--danger" type="button" data-delete-user="${item.id}">Hapus</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>
    `;
  }

  function renderRevenuePage() {
    const rows = revenueReport?.items.map((item) => ({
      name: item.nama_lapangan,
      count: Number(item.jumlah_transaksi),
      total: Number(item.total_pendapatan),
    })) || [];
    const total = Number(revenueReport?.summary.total_pendapatan) || 0;
    const count = Number(revenueReport?.summary.total_transaksi) || 0;

    return `
      <header class="page-heading"><h1>Rekap Pendapatan</h1></header>
      ${pageNotice ? `<p class="form-notice" role="status">${escapeHtml(pageNotice)}</p>` : ""}
      <section class="content-panel revenue-report report-print">
        <div class="report-heading">
          <div>
            <p class="eyebrow">LAPORAN PEMBAYARAN</p>
            <h2>Pendapatan per Lapangan</h2>
            <p>Periode pembayaran ${escapeHtml(revenueStart)} sampai ${escapeHtml(revenueEnd)}</p>
          </div>
          <div class="report-controls no-print">
            <form class="date-filter" data-revenue-filter>
              <label class="form-field">Tanggal mulai<input name="start" type="date" value="${revenueStart}" required></label>
              <label class="form-field">Tanggal selesai<input name="end" type="date" value="${revenueEnd}" required></label>
              <button class="primary-button" type="submit">Terapkan</button>
            </form>
            <button class="success-button" type="button" data-export-pdf>Simpan PDF</button>
          </div>
        </div>
        <div class="report-summary">
          <div><span>Total pendapatan</span><strong>${formatCurrency(total)}</strong></div>
          <div><span>Booking terbayar</span><strong>${count}</strong></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Lapangan</th><th>Booking terbayar</th><th>Total pendapatan</th></tr></thead>
            <tbody>
              ${rows.length
        ? rows.map((row) => `<tr><td>${escapeHtml(row.name)}</td><td>${row.count}</td><td>${formatCurrency(row.total)}</td></tr>`).join("")
        : `<tr><td class="table-empty" colspan="3">${revenueReport ? "Belum ada pembayaran pada periode ini." : "Laporan pendapatan belum tersedia."}</td></tr>`}
              <tr class="table-total"><th>Total keseluruhan</th><th>${count}</th><th>${formatCurrency(total)}</th></tr>
            </tbody>
          </table>
        </div>
        <p class="report-footnote">Pendapatan dikelompokkan berdasarkan tanggal pembayaran, bukan tanggal sewa.</p>
      </section>
    `;
  }

  const bookingStatusLabels = {
    menunggu_pembayaran: "Menunggu verifikasi",
    terverifikasi: "Menunggu pembayaran",
    dikonfirmasi: "Lunas",
    dibatalkan: "Dibatalkan",
    selesai: "Selesai",
  };

  function renderAuditPage(role = "admin") {
    const isStaff = role === "staff";
    const total = Number(auditPagination.total) || 0;
    const totalPages = Math.max(1, Number(auditPagination.totalPages) || 1);
    const currentPage = Math.min(Math.max(1, Number(auditPagination.page) || 1), totalPages);
    const startIndex = (currentPage - 1) * auditLimit;
    const colSpan = isStaff ? 5 : 4;
    const actorId = Number(currentUser?.id);
    return `
      <header class="page-heading"><h1>Riwayat Audit Log</h1></header>
      ${pageNotice ? `<p class="form-notice" role="status">${escapeHtml(pageNotice)}</p>` : ""}
      <section class="content-panel audit-panel">
        <div class="panel-toolbar">
          <div><h2>Aktivitas sistem</h2><p>Log terbaru ditampilkan lebih dahulu.</p></div>
          <label class="limit-control">Baris per halaman
            <select data-audit-limit>
              ${[10, 25, 50].map((limit) => `<option value="${limit}"${auditLimit === limit ? " selected" : ""}>${limit}</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>User</th><th>Aksi</th><th>Detail</th><th>Waktu</th>${isStaff ? "<th>Status &amp; aksi</th>" : ""}</tr></thead>
            <tbody>
              ${auditLogs.length ? auditLogs.map((entry) => {
        const canPay = isStaff
          && entry.bookingId
          && entry.bookingStatus === "terverifikasi"
          && Number.isInteger(actorId)
          && (entry.bookingUserId === actorId || entry.bookingCreatedById === actorId);
        const statusText = entry.bookingStatus
          ? (bookingStatusLabels[entry.bookingStatus] || entry.bookingStatus)
          : "";
        return `
                <tr>
                  <td>${escapeHtml(entry.actor)}${entry.actorRole ? `<small>${escapeHtml(entry.actorRole)}</small>` : ""}</td>
                  <td>${escapeHtml(entry.action)}</td>
                  <td>${escapeHtml(entry.details || "—")}</td>
                  <td>${formatDateTime(entry.createdAt)}</td>
                  ${isStaff ? `<td>${entry.bookingId ? `
                    ${statusText ? `<span class="status">${escapeHtml(statusText)}</span>` : ""}
                    <div class="table-actions">
                      ${canPay ? `<button class="text-action" type="button" data-audit-pay-booking="${entry.bookingId}" data-audit-booking-code="${escapeHtml(entry.bookingCode)}">Bayar</button>` : ""}
                      <button class="text-action" type="button" data-view-receipt="${escapeHtml(entry.bookingCode)}">Bukti</button>
                    </div>
                  ` : "—"}</td>` : ""}
                </tr>
              `;
      }).join("") : `<tr><td class="table-empty" colspan="${colSpan}">Belum ada aktivitas terbaru.</td></tr>`}
            </tbody>
          </table>
        </div>
        <footer class="pagination-controls">
          <span>${total ? `${startIndex + 1}–${Math.min(startIndex + auditLimit, total)} dari ${total} aktivitas` : "0 aktivitas"} · Halaman ${currentPage} dari ${totalPages}</span>
          <div>
            <button class="secondary-button" type="button" data-audit-page="${currentPage - 1}"${currentPage <= 1 ? " disabled" : ""}>Sebelumnya</button>
            <button class="secondary-button" type="button" data-audit-page="${currentPage + 1}"${currentPage >= totalPages ? " disabled" : ""}>Berikutnya</button>
          </div>
        </footer>
        <p class="report-footnote">Menampilkan riwayat aktivitas tersimpan dari database.</p>
      </section>
    `;
  }

  function attachAdminActions() {
    const typeForm = app.querySelector("[data-type-form]");
    if (typeForm) {
      typeForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const name = typeForm.elements.namedItem("name").value.trim();
        const duplicate = fieldTypeOptions.some((type) =>
          type.name.toLocaleLowerCase() === name.toLocaleLowerCase()
          && String(type.id) !== String(editingTypeId)
        );
        if (duplicate) {
          pageNotice = "Jenis lapangan tersebut sudah ada.";
          render();
          return;
        }

        const submitButton = typeForm.querySelector('[type="submit"]');
        submitButton.disabled = true;
        try {
          const { response, data } = await fetchJson(
            editingTypeId ? `/api/jenis-lapangan/${editingTypeId}` : "/api/jenis-lapangan",
            {
              method: editingTypeId ? "PUT" : "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ nama: name }),
            }
          );
          if (!response.ok) {
            throw new Error(data.message || "Jenis lapangan gagal disimpan.");
          }
          await loadTariffContext();
          recordAudit("Admin", editingTypeId ? "Edit jenis lapangan" : "Tambah jenis lapangan", name);
          pageNotice = data.message || `Jenis lapangan ${name} berhasil disimpan.`;
          editingTypeId = null;
        } catch (error) {
          pageNotice = error instanceof Error ? error.message : "Jenis lapangan gagal disimpan.";
        } finally {
          if (submitButton.isConnected) {
            submitButton.disabled = false;
          }
        }
        render();
      });
    }

    app.querySelectorAll("[data-edit-type]").forEach((button) => {
      button.addEventListener("click", () => {
        editingTypeId = button.dataset.editType;
        pageNotice = "";
        render();
      });
    });
    app.querySelectorAll("[data-cancel-type-edit]").forEach((button) => {
      button.addEventListener("click", () => {
        editingTypeId = null;
        render();
      });
    });
    app.querySelectorAll("[data-delete-type]").forEach((button) => {
      button.addEventListener("click", async () => {
        const type = fieldTypeOptions.find((item) => String(item.id) === button.dataset.deleteType);
        if (!type) {
          pageNotice = "Jenis lapangan tidak ditemukan.";
          render();
          return;
        }
        if (demoFields.some((field) => field.typeId === type.id)) {
          pageNotice = `Jenis ${type.name} masih dipakai oleh lapangan. Ubah jenis lapangan terlebih dahulu.`;
          render();
          return;
        }

        button.disabled = true;
        try {
          const { response, data } = await fetchJson(`/api/jenis-lapangan/${type.id}`, { method: "DELETE" });
          if (!response.ok) {
            throw new Error(data.message || "Jenis lapangan gagal dihapus.");
          }
          await loadTariffContext();
          editingTypeId = null;
          recordAudit("Admin", "Hapus jenis lapangan", type.name);
          pageNotice = data.message || `Jenis lapangan ${type.name} berhasil dihapus.`;
        } catch (error) {
          pageNotice = error instanceof Error ? error.message : "Jenis lapangan gagal dihapus.";
        }
        render();
      });
    });

    const fieldForm = app.querySelector("[data-field-form]");
    if (fieldForm) {
      fieldForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const previous = demoFields.find((field) => field.id === editingFieldId);
        const formData = new FormData();
        formData.append("nama", fieldForm.elements.namedItem("name").value.trim());
        formData.append("jenis_id", fieldForm.elements.namedItem("type").value);
        formData.append("jam_buka", fieldForm.elements.namedItem("opening").value);
        formData.append("jam_tutup", fieldForm.elements.namedItem("closing").value);
        formData.append("jam_mulai_lampu", fieldForm.elements.namedItem("lightStart").value);
        formData.append("status", fieldForm.elements.namedItem("status").value);
        const imageFile = fieldForm.elements.namedItem("image").files[0];
        if (imageFile) {
          formData.append("gambar", imageFile);
        }

        const submitButton = fieldForm.querySelector('[type="submit"]');
        submitButton.disabled = true;
        let saved = false;
        const fieldName = fieldForm.elements.namedItem("name").value.trim();
        try {
          const { response, data } = await fetchJson(
            previous ? `/api/lapangan/${previous.id}` : "/api/lapangan",
            {
              method: previous ? "PUT" : "POST",
              body: formData,
            }
          );
          if (!response.ok) {
            throw new Error(data.message || "Lapangan gagal disimpan.");
          }
          saved = true;
          editingFieldId = null;
          await loadTariffContext();
          recordAudit("Admin", previous ? "Edit data lapangan" : "Tambah lapangan", fieldName);
          pageNotice = data.message || `Lapangan ${fieldName} berhasil disimpan.`;
        } catch (error) {
          const message = error instanceof Error ? error.message : "Lapangan gagal disimpan.";
          pageNotice = saved
            ? `Lapangan ${fieldName} berhasil disimpan, tetapi daftar terbaru gagal dimuat: ${message}`
            : message;
        } finally {
          if (submitButton.isConnected) {
            submitButton.disabled = false;
          }
        }
        render();
      });
    }
    app.querySelectorAll("[data-edit-field]").forEach((button) => {
      button.addEventListener("click", () => {
        editingFieldId = button.dataset.editField;
        pageNotice = "";
        render();
      });
    });
    app.querySelectorAll("[data-cancel-field-edit]").forEach((button) => {
      button.addEventListener("click", () => {
        editingFieldId = null;
        render();
      });
    });
    app.querySelectorAll("[data-delete-field]").forEach((button) => {
      button.addEventListener("click", async () => {
        const field = demoFields.find((item) => item.id === button.dataset.deleteField);
        if (!field) {
          pageNotice = "Lapangan tidak ditemukan.";
          render();
          return;
        }
        button.disabled = true;
        try {
          const { response, data } = await fetchJson(`/api/lapangan/${field.id}`, { method: "DELETE" });
          if (!response.ok) {
            throw new Error(data.message || "Lapangan gagal dihapus.");
          }
          await loadTariffContext();
          selectedTariffFieldId = demoFields[0]?.id || "";
          editingFieldId = null;
          recordAudit("Admin", "Hapus lapangan", field.name);
          pageNotice = data.message || `Lapangan ${field.name} berhasil dihapus.`;
        } catch (error) {
          pageNotice = error instanceof Error ? error.message : "Lapangan gagal dihapus.";
        }
        render();
      });
    });

    const tariffSelect = app.querySelector("[data-tariff-field]");
    if (tariffSelect) {
      tariffSelect.addEventListener("change", () => {
        selectedTariffFieldId = tariffSelect.value;
        pageNotice = "";
        render();
      });
    }
    const tariffForm = app.querySelector("[data-tariff-form]");
    if (tariffForm) {
      tariffForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const fieldId = tariffForm.elements.namedItem("fieldId").value;
        const submitButton = tariffForm.querySelector('[type="submit"]');
        const field = demoFields.find((item) => item.id === fieldId);
        const rates = [
          { tipe_hari: "weekday", pakai_lampu: 0, name: "weekday siang", key: "weekdayRates_day" },
          { tipe_hari: "weekday", pakai_lampu: 1, name: "weekday malam", key: "weekdayRates_night" },
          { tipe_hari: "weekend", pakai_lampu: 0, name: "weekend siang", key: "weekendRates_day" },
          { tipe_hari: "weekend", pakai_lampu: 1, name: "weekend malam", key: "weekendRates_night" },
        ];
        let savedCount = 0;
        submitButton.disabled = true;
        try {
          for (const rate of rates) {
            const { response, data } = await fetchJson("/api/tarif", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                lapangan_id: Number(fieldId),
                tipe_hari: rate.tipe_hari,
                pakai_lampu: rate.pakai_lampu,
                harga_per_jam: Number(tariffForm.elements.namedItem(rate.key).value),
              }),
            });
            if (!response.ok) {
              throw new Error(data.message || `Gagal menyimpan tarif ${rate.name}.`);
            }
            savedCount += 1;
          }
          await loadTariffContext();
          recordAudit("Admin", "Ubah tarif lapangan", field?.name || fieldId);
          pageNotice = `Tarif ${field?.name || "lapangan"} berhasil disimpan.`;
        } catch (error) {
          const saveError = error instanceof Error ? error.message : "Tarif gagal disimpan.";
          try {
            await loadTariffContext();
          } catch (reloadError) {
            pageNotice = `${saveError} Daftar tarif terbaru gagal dimuat: ${authErrorMessage(reloadError)}`;
            render();
            return;
          }
          pageNotice = savedCount > 0
            ? `${saveError} Sebagian tarif tersimpan (${savedCount} dari 4); daftar telah diperbarui.`
            : saveError;
        } finally {
          if (submitButton.isConnected) {
            submitButton.disabled = false;
          }
        }
        render();
      });
    }
    app.querySelectorAll("[data-edit-tariff]").forEach((button) => {
      button.addEventListener("click", () => {
        selectedTariffFieldId = button.dataset.editTariff;
        pageNotice = "";
        render();
      });
    });

    const userForm = app.querySelector("[data-user-form]");
    if (userForm) {
      userForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const previous = demoUsers.find((item) => item.id === editingUserId);
        const phone = userForm.elements.namedItem("phone").value.trim();
        const normalizedPhone = phone.replace(/\D/g, "");
        const duplicate = demoUsers.some((item) =>
          item.phone.replace(/\D/g, "") === normalizedPhone && item.id !== editingUserId
        );
        if (duplicate) {
          pageNotice = "Nomor HP tersebut sudah digunakan.";
          render();
          return;
        }
        const userData = {
          id: previous?.id || `user-${Date.now()}`,
          name: userForm.elements.namedItem("name").value.trim(),
          phone,
          role: userForm.elements.namedItem("role").value,
        };
        if (previous) {
          Object.assign(previous, userData);
          recordAudit("Admin", "Edit role / data user", userData.phone);
          pageNotice = `Data ${userData.name} berhasil diperbarui.`;
        } else {
          demoUsers.push(userData);
          recordAudit("Admin", "Tambah user", userData.phone);
          pageNotice = `User ${userData.name} berhasil ditambahkan.`;
        }
        editingUserId = null;
        render();
      });
    }
    app.querySelectorAll("[data-edit-user]").forEach((button) => {
      button.addEventListener("click", () => {
        editingUserId = button.dataset.editUser;
        pageNotice = "";
        render();
      });
    });
    app.querySelectorAll("[data-cancel-user-edit]").forEach((button) => {
      button.addEventListener("click", () => {
        editingUserId = null;
        render();
      });
    });
    app.querySelectorAll("[data-delete-user]").forEach((button) => {
      button.addEventListener("click", () => {
        const user = demoUsers.find((item) => item.id === button.dataset.deleteUser);
        demoUsers = demoUsers.filter((item) => item.id !== button.dataset.deleteUser);
        editingUserId = null;
        recordAudit("Admin", "Hapus user", user?.phone || "User");
        pageNotice = `User ${user?.name || ""} berhasil dihapus.`;
        render();
      });
    });

    const revenueFilter = app.querySelector("[data-revenue-filter]");
    if (revenueFilter) {
      revenueFilter.addEventListener("submit", async (event) => {
        event.preventDefault();
        const start = revenueFilter.elements.namedItem("start").value;
        const end = revenueFilter.elements.namedItem("end").value;
        if (end < start) {
          pageNotice = "Tanggal selesai harus sama atau lebih akhir dari tanggal mulai.";
          render();
          return;
        }
        revenueStart = start;
        revenueEnd = end;
        const submitButton = revenueFilter.querySelector('[type="submit"]');
        submitButton.disabled = true;
        pageNotice = "";
        try {
          await loadRevenueReport(start, end);
        } catch (error) {
          pageNotice = authErrorMessage(error);
        }
        render();
      });
    }
    app.querySelectorAll("[data-export-pdf]").forEach((button) => {
      button.addEventListener("click", () => {
        recordAudit("Admin", "Ekspor rekap pendapatan PDF", `${revenueStart} — ${revenueEnd}`);
        window.print();
      });
    });
  }

  function attachAuditActions() {
    const limitSelect = app.querySelector("[data-audit-limit]");
    if (limitSelect) {
      limitSelect.addEventListener("change", async () => {
        const nextLimit = Number(limitSelect.value);
        limitSelect.disabled = true;
        try {
          await loadAuditLogs(1, nextLimit);
          pageNotice = "";
        } catch (error) {
          pageNotice = error instanceof Error ? error.message : "Riwayat audit log gagal dimuat.";
        }
        render();
      });
    }
    app.querySelectorAll("[data-audit-page]").forEach((button) => {
      button.addEventListener("click", async () => {
        const nextPage = Number(button.dataset.auditPage);
        if (nextPage === auditPage) {
          return;
        }
        button.disabled = true;
        try {
          await loadAuditLogs(nextPage, auditLimit);
          pageNotice = "";
        } catch (error) {
          pageNotice = error instanceof Error ? error.message : "Riwayat audit log gagal dimuat.";
        }
        render();
      });
    });
    app.querySelectorAll("[data-audit-pay-booking]").forEach((button) => {
      button.addEventListener("click", async () => {
        const bookingId = Number(button.dataset.auditPayBooking);
        const bookingCode = button.dataset.auditBookingCode || `BK-${String(bookingId).padStart(6, "0")}`;
        if (!Number.isInteger(bookingId) || bookingId < 1) {
          return;
        }
        button.disabled = true;
        try {
          const { response, data } = await fetchJson(`/api/booking/${bookingId}/bayar`, {
            method: "PATCH",
          });
          if (!response.ok) {
            throw new Error(data.message || "Pembayaran booking gagal.");
          }
          pageNotice = `Pembayaran booking ${bookingCode} berhasil. Pendapatan telah tercatat.`;
          await loadAuditLogs(auditPage, auditLimit);
        } catch (error) {
          pageNotice = error instanceof Error ? error.message : "Pembayaran booking gagal.";
        }
        render();
      });
    });
  }

  function renderReceipt(role) {
    document.title = "Bukti Booking - Penyewaan Lapangan";
    const backRoute = role === "user" ? "user/bookings" : "staff/bookings";
    const booking = bookings.find((item) => item.id === selectedReceiptBookingId)
      || verificationBookings.find((item) => item.id === selectedReceiptBookingId)
      || staffBookings.find((item) => item.id === selectedReceiptBookingId);
    const verificationRequested = Boolean(booking?.verificationRequestedAt);
    const statusText = booking ? {
      menunggu_pembayaran: "Menunggu verifikasi",
      terverifikasi: "Menunggu pembayaran",
      dikonfirmasi: "Lunas",
      dibatalkan: "Dibatalkan",
      selesai: "Selesai",
    }[booking.status] : "Menunggu verifikasi";
    const fieldName = booking?.fieldName || "Lapangan Futsal A";
    const bookingCode = booking?.id || "BK-2026-001";
    const bookingTime = booking
      ? `${booking.date}, ${booking.start}–${booking.end} WIB`
      : "30 November 2026, 09.00–10.00";
    const total = booking ? formatCurrency(booking.total) : "Rp 150.000";
    return `
      <section class="receipt-page">
        <header class="receipt-header">
          <a class="back-link" href="#${backRoute}" aria-label="Kembali ke daftar booking">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M19 12H5M12 19l-7-7 7-7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"></path>
            </svg>
          </a>
          <h1>Nama Tempat</h1>
          <div class="receipt-header-actions no-print">
            ${(role === "user" || (role === "staff" && canCurrentStaffPayBooking(booking)))
        && booking?.status === "terverifikasi"
        && booking.backendId
        ? `<button class="success-button" type="button" data-pay-booking="${booking.backendId}">Bayar</button>`
        : ""}
            <button class="secondary-button receipt-print" type="button" data-print>Cetak sebagai PDF</button>
          </div>
        </header>
        ${pageNotice ? `<p class="form-notice receipt-notice" role="status">${escapeHtml(pageNotice)}</p>` : ""}
        <div class="receipt-details">
          ${booking?.fieldImage
        ? `<img class="receipt-photo" src="${escapeHtml(booking.fieldImage)}" alt="Foto ${escapeHtml(fieldName)}">`
        : '<div class="receipt-photo" role="img" aria-label="Foto lapangan tidak tersedia"></div>'}
          <div class="receipt-fields">
            <div class="receipt-field"><label>Kode booking</label><div class="receipt-value">${escapeHtml(bookingCode)}</div></div>
            <div class="receipt-field"><label>Nama &amp; Jenis Lapangan</label><div class="receipt-value">${escapeHtml(fieldName)}</div></div>
            <div class="receipt-field"><label>Tanggal &amp; Jam</label><div class="receipt-value">${escapeHtml(bookingTime)}</div></div>
            <div class="receipt-field"><label>Total Biaya</label><div class="receipt-value">${escapeHtml(total)}</div></div>
            <div class="receipt-field"><label>Status</label><div class="receipt-value">${escapeHtml(statusText)}</div></div>
          </div>
        </div>
        <section class="receipt-description">
          <h2>Deskripsi</h2>
          <p>${booking ? `Bukti booking ${escapeHtml(booking.renter)}.` : "Bukti booking."}</p>
        </section>
        <div class="receipt-actions no-print">
          <a class="danger-button" href="#${backRoute}">Kembali</a>
          ${["user", "staff"].includes(role) && booking?.status === "menunggu_pembayaran" ? `<button class="primary-button" type="button" data-request-verification="${escapeHtml(booking.id)}"${verificationRequested ? " disabled" : ""}>${verificationRequested ? "Permintaan terkirim" : "Minta verifikasi"}</button>` : ""}
        </div>
      </section>
    `;
  }

  function attachReceiptActions(role) {
    app.querySelector("[data-print]")?.addEventListener("click", () => window.print());
    app.querySelector("[data-pay-booking]")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      const booking = [...bookings, ...verificationBookings, ...staffBookings].find(
        (item) => item.backendId === Number(button.dataset.payBooking)
      );
      if (!booking) {
        pageNotice = "Booking tidak ditemukan. Muat ulang riwayat booking lalu coba lagi.";
        app.innerHTML = renderReceipt(role);
        attachReceiptActions(role);
        return;
      }

      button.disabled = true;
      try {
        const { response, data } = await fetchJson(`/api/booking/${booking.backendId}/bayar`, {
          method: "PATCH",
        });
        if (!response.ok) {
          throw new Error(data.message || "Pembayaran booking gagal.");
        }
        if (data.data?.status !== "dikonfirmasi") {
          throw new Error("Respons pembayaran dari server tidak valid.");
        }
        booking.status = data.data.status;
        pageNotice = `Pembayaran booking ${booking.id} berhasil. Pendapatan telah tercatat.`;
        recordAudit(booking.renter, "Bayar booking", booking.id);
      } catch (error) {
        pageNotice = error instanceof Error ? error.message : "Pembayaran booking gagal.";
      }
      app.innerHTML = renderReceipt(role);
      attachReceiptActions(role);
    });
    app.querySelector("[data-request-verification]")?.addEventListener("click", (event) => {
      const booking = [...bookings, ...verificationBookings, ...staffBookings].find(
        (item) => item.id === event.currentTarget.dataset.requestVerification
      );
      if (!booking) {
        pageNotice = "Booking tidak ditemukan. Silakan kembali ke daftar booking.";
      } else if (!booking.verificationRequestedAt) {
        booking.verificationRequestedAt = new Date().toISOString();
        recordAudit(booking.renter, "Minta verifikasi booking", booking.id);
        pageNotice = `Permintaan verifikasi booking ${booking.id} telah dikirim kepada petugas.`;
      }
      app.innerHTML = renderReceipt(role);
      attachReceiptActions(role);
    });
  }

  async function routeThroughSession() {
    const route = currentRoute();
    const isLoginRoute = route === "login";
    try {
      const { response, data } = await fetchJson("/api/auth/me");
      if (currentRoute() !== route) {
        return;
      }
      if (response.status === 401) {
        if (isLoginRoute) {
          render();
        } else {
          window.location.replace("/login.html");
        }
        return;
      }
      if (!response.ok) {
        throw new Error(data.message || "Tidak dapat memeriksa sesi.");
      }
      if (data.authenticated !== true || !data.user) {
        currentUser = null;
        if (isLoginRoute) {
          render();
        } else {
          window.location.replace("/login.html");
        }
        return;
      }
      currentUser = data.user;

      const destination = roleDestination(data.user.role);
      if (!destination) {
        window.location.replace("/login.html");
        return;
      }
      if (isLoginRoute) {
        window.location.replace(destination);
        return;
      }

      const routeRole = route.split("/")[0];
      const requiredRole = routeRole === "staff"
        ? "petugas"
        : routeRole === "user"
          ? "penyewa"
          : routeRole;
      if (requiredRole !== data.user.role) {
        window.location.replace(destination);
        return;
      }
      if (["admin/dashboard", "admin/types", "admin/lapangan", "admin/tariffs", "staff/create-booking", "user/dashboard"].includes(route)) {
        try {
          await loadTariffContext();
        } catch (error) {
          demoFields = [];
          tariffs = [];
          selectedTariffFieldId = "";
          pageNotice = authErrorMessage(error);
        }
        if (currentRoute() !== route) {
          return;
        }
      }
      if (route === "staff/dashboard") {
        try {
          await loadStaffDashboard();
        } catch (error) {
          staffDashboardBookings = [];
          verificationBookings = [];
          verificationPagination = { page: 1, totalPages: 1, total: 0 };
          pageNotice = authErrorMessage(error);
        }
        if (currentRoute() !== route) {
          return;
        }
      } else if (route === "staff/verification") {
        try {
          await loadVerificationBookings();
        } catch (error) {
          verificationBookings = [];
          verificationPagination = { page: 1, totalPages: 1, total: 0 };
          pageNotice = authErrorMessage(error);
        }
        if (currentRoute() !== route) {
          return;
        }
      }
      if (route === "admin/dashboard") {
        try {
          await loadRevenueReport();
        } catch (error) {
          revenueReport = null;
          pageNotice = authErrorMessage(error);
        }
        try {
          await loadAdminDashboard();
        } catch (error) {
          adminTodayBookings = [];
          adminDashboardActivity = [];
          pageNotice = authErrorMessage(error);
        }
        if (currentRoute() !== route) {
          return;
        }
      } else if (route === "admin/pendapatan") {
        try {
          await loadRevenueReport();
        } catch (error) {
          revenueReport = null;
          pageNotice = authErrorMessage(error);
        }
        if (currentRoute() !== route) {
          return;
        }
      }
      if (route === "staff/bookings" || route === "staff/receipt") {
        try {
          await loadStaffBookings();
        } catch (error) {
          staffBookings = [];
          pageNotice = authErrorMessage(error);
        }
        if (currentRoute() !== route) {
          return;
        }
      }
      if (route === "admin/history" || route === "staff/history") {
        try {
          await loadAuditLogs();
        } catch (error) {
          auditLogs.splice(0, auditLogs.length);
          auditPagination = { page: 1, totalPages: 1, total: 0 };
          pageNotice = authErrorMessage(error);
        }
        if (currentRoute() !== route) {
          return;
        }
      }
      if (route === "user/bookings" || route === "user/receipt") {
        try {
          await loadUserBookings();
        } catch (error) {
          bookings.splice(0, bookings.length);
          pageNotice = authErrorMessage(error);
        }
        if (currentRoute() !== route) {
          return;
        }
      }
      render();
    } catch (error) {
      if (currentRoute() !== route) {
        return;
      }
      if (isLoginRoute) {
        renderLogin("login", authErrorMessage(error));
      } else if (window.location.protocol === "file:") {
        renderLogin("login", authErrorMessage(error));
      } else {
        window.location.replace("/login.html");
      }
    }
  }

  function render() {
    const route = currentRoute();
    if (route === "login") {
      renderLogin();
      return;
    }

    if (route === "staff/receipt" || route === "user/receipt") {
      app.innerHTML = renderReceipt(route.split("/")[0]);
      attachReceiptActions(route.split("/")[0]);
      return;
    }

    const [role] = route.split("/");
    if (!navigation[role]) {
      goTo("login");
      return;
    }

    let content;
    if (route.endsWith("/dashboard")) {
      content = renderDashboard(role);
    } else if (route === "staff/create-booking") {
      content = renderStaffCreatePage();
    } else if (route === "staff/verification") {
      content = renderVerificationPage();
    } else if (route === "staff/bookings") {
      content = renderStaffBookingsPage();
    } else if (route === "user/bookings") {
      content = renderBookingsPage(role);
    } else if (role === "admin" && ["admin/types", "admin/lapangan", "admin/tariffs"].includes(route)) {
      content = renderMasterPage(route);
    } else if (route === "admin/users") {
      content = renderUsersPage();
    } else if (route === "admin/pendapatan") {
      content = renderRevenuePage();
    } else if (route === "admin/history" || route === "staff/history") {
      content = renderAuditPage(role);
    } else {
      content = renderEmptyPage(route);
    }
    document.title = `${pageTitles[route] || "Penyewaan Lapangan"} - Penyewaan Lapangan`;
    app.innerHTML = `
      <div class="app-shell">
        ${renderSidebar(role, route)}
        <main class="main-content">${content}</main>
      </div>
    `;

    app.querySelector(".logout").addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        const { response, data } = await fetchJson("/api/auth/logout", { method: "POST" });
        if (response.status === 401) {
          window.location.assign("/login.html");
          return;
        }
        if (!response.ok) {
          pageNotice = data.message || "Logout gagal.";
          render();
          return;
        }
        window.location.assign("/login.html");
      } catch (error) {
        pageNotice = authErrorMessage(error);
        render();
      } finally {
        if (button.isConnected) {
          button.disabled = false;
        }
      }
    });
    app.querySelectorAll(".side-nav a").forEach((link) => {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        goTo(link.getAttribute("href").slice(1));
      });
    });

    attachBookingForm();
    attachBookingActions();
    app.querySelectorAll("[data-verification-page]").forEach((button) => {
      button.addEventListener("click", async () => {
        const nextPage = Number(button.dataset.verificationPage);
        if (nextPage === verificationPage) {
          return;
        }
        button.disabled = true;
        try {
          await loadVerificationBookings(nextPage);
          pageNotice = "";
        } catch (error) {
          pageNotice = error instanceof Error ? error.message : "Daftar verifikasi booking gagal dimuat.";
        }
        render();
      });
    });
    attachAdminActions();
    attachAuditActions();
    app.querySelectorAll("[data-view-receipt]").forEach((button) => {
      button.addEventListener("click", () => {
        selectReceiptBooking(button.dataset.viewReceipt);
        goTo(`${role}/receipt`);
      });
    });
    const fieldSearch = app.querySelector("[data-field-search]");
    if (fieldSearch) {
      const filterControls = [...app.querySelectorAll("[data-field-filter]")];
      const filterDropdowns = [...app.querySelectorAll(".field-filter-dropdown")];
      const filterStatus = app.querySelector("[data-field-filter-status]");
      const noResults = app.querySelector("[data-no-field-results]");
      const priceRanges = {
        "75-100": { min: 75000, max: 100000 },
        "100-250": { min: 100000, max: 250000, minExclusive: true },
        "250-500": { min: 250000, max: 500000, minExclusive: true },
        "500-1000": { min: 500000, max: 1000000, minExclusive: true },
      };
      const getSelectedValues = (key) => [...app.querySelectorAll(`[data-field-filter="${key}"]:checked`)].map((input) => input.value);
      const updateDropdownStates = () => {
        filterDropdowns.forEach((dropdown) => {
          const selectedCount = dropdown.querySelectorAll("[data-field-filter]:checked").length;
          dropdown.classList.toggle("has-selection", selectedCount > 0);
          dropdown.querySelector("summary").setAttribute(
            "aria-label",
            selectedCount ? `${dropdown.dataset.filterLabel}, ${selectedCount} dipilih` : dropdown.dataset.filterLabel
          );
        });
      };
      const applyFieldFilters = () => {
        const query = fieldSearch.value.trim().toLocaleLowerCase();
        const categories = getSelectedValues("category");
        const selectedPriceRanges = getSelectedValues("price").map((key) => priceRanges[key]);
        const availabilities = getSelectedValues("availability");
        let visibleCount = 0;

        app.querySelectorAll("[data-field-row]").forEach((row) => {
          const rate = Number(row.dataset.fieldRate);
          const matchesPrice = selectedPriceRanges.length === 0
            || selectedPriceRanges.some((range) => (
              (range.minExclusive ? rate > range.min : rate >= range.min) && rate <= range.max
            ));
          const matches = row.dataset.fieldName.includes(query)
            && (categories.length === 0 || categories.includes(row.dataset.fieldType))
            && matchesPrice
            && (availabilities.length === 0 || availabilities.includes(row.dataset.fieldAvailability));
          row.hidden = !matches;
          visibleCount += row.hidden ? 0 : 1;
        });

        updateDropdownStates();
        noResults.hidden = visibleCount > 0;
        filterStatus.textContent = `Menampilkan ${visibleCount} dari ${app.querySelectorAll("[data-field-row]").length} lapangan.`;
      };

      fieldSearch.addEventListener("input", applyFieldFilters);
      filterControls.forEach((control) => {
        control.addEventListener("input", applyFieldFilters);
        control.addEventListener("change", applyFieldFilters);
      });
      filterDropdowns.forEach((dropdown) => {
        dropdown.addEventListener("toggle", () => {
          if (dropdown.open) {
            filterDropdowns.forEach((other) => {
              if (other !== dropdown) {
                other.open = false;
              }
            });
          }
        });
      });
      app.addEventListener("click", (event) => {
        if (!event.target.closest(".field-filter-dropdown")) {
          filterDropdowns.forEach((dropdown) => {
            dropdown.open = false;
          });
        }
      });
      applyFieldFilters();
    }
    app.querySelectorAll("[data-select-field]").forEach((button) => {
      button.addEventListener("click", () => {
        const selectedField = app.querySelector('#booking-form [name="field"]');
        const modal = app.querySelector("#booking-modal");
        const dateInput = app.querySelector('#booking-form input[name="date"]');
        if (selectedField && modal) {
          selectedField.value = button.dataset.selectField;
          selectedField.dispatchEvent(new Event("change", { bubbles: true }));
          modal.hidden = false;
          document.body.classList.add("modal-open");
          dateInput.focus();
        }
      });
    });
    app.querySelectorAll("[data-close-modal]").forEach((button) => {
      button.addEventListener("click", (event) => {
        if (button.classList.contains("booking-modal-backdrop") && event.target !== button) {
          return;
        }
        const modal = app.querySelector("#booking-modal");
        if (modal) {
          modal.hidden = true;
          document.body.classList.remove("modal-open");
        }
      });
    });
  }

  window.addEventListener("hashchange", () => {
    pageNotice = "";
    document.body.classList.remove("modal-open");
    void routeThroughSession();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const modal = app.querySelector("#booking-modal");
      if (modal && !modal.hidden) {
        modal.hidden = true;
        document.body.classList.remove("modal-open");
      }
      app.querySelectorAll(".field-filter-dropdown[open]").forEach((dropdown) => {
        dropdown.open = false;
      });
    }
  });
  void routeThroughSession();
})();
