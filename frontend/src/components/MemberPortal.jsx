import { useCallback, useEffect, useState } from 'react';
import { getMemberToken, memberApi } from '../services/api';
import { OUTLET_CONFIG } from '../config/outlet';
import zrLogo from '../assets/zr-logo.png';

const formatRupiah = (value) =>
  `Rp ${Number(value || 0).toLocaleString('id-ID')}`;

const validateProofFile = (file) => {
  if (!file) return { valid: true, error: '' };
  const allowedTypes = [
    'image/jpeg',
    'image/png',
    'image/jpg',
    'application/pdf',
  ];
  if (!allowedTypes.includes(file.type)) {
    return {
      valid: false,
      error: 'Format file tidak valid! Unggah foto (JPG/PNG) atau PDF.',
    };
  }
  if (file.size > 2 * 1024 * 1024) {
    return {
      valid: false,
      error: 'Ukuran file terlalu besar! Maksimal 2MB.',
    };
  }
  return { valid: true, error: '' };
};

export default function MemberPortal({
  initialTab = 'login',
  onBackToHome,
  onOrderNow,
  onMemberSessionChange,
}) {
  const [authTab, setAuthTab] = useState(initialTab);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [profileData, setProfileData] = useState(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);

  // Login form state
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register + Payment form state
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regPaymentMethod, setRegPaymentMethod] = useState('Cash (Tunai)');
  const [regProofFile, setRegProofFile] = useState(null);
  const [regProofName, setRegProofName] = useState('');
  const [regUploadError, setRegUploadError] = useState('');

  // Resubscribe form state (inside logged-in dashboard)
  const [resubPaymentMethod, setResubPaymentMethod] = useState('Cash (Tunai)');
  const [resubProofFile, setResubProofFile] = useState(null);
  const [resubProofName, setResubProofName] = useState('');
  const [resubUploadError, setResubUploadError] = useState('');
  const [isResubmitting, setIsResubmitting] = useState(false);

  // Shared feedback
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const syncParentSession = useCallback(
    (data) => {
      if (!onMemberSessionChange) return;
      if (!data?.member) {
        onMemberSessionChange(null);
        return;
      }
      onMemberSessionChange({
        member: data.member,
        isActive: Boolean(data.isActive),
      });
    },
    [onMemberSessionChange]
  );

  const loadMemberProfile = useCallback(async () => {
    setIsLoadingProfile(true);
    try {
      const res = await memberApi.getProfile();
      setProfileData(res.data || null);
      syncParentSession(res.data || null);
      setErrorMessage('');
    } catch (error) {
      memberApi.logout();
      setProfileData(null);
      syncParentSession(null);
      setErrorMessage(error.message || 'Sesi member berakhir. Silakan login kembali.');
    } finally {
      setIsLoadingProfile(false);
    }
  }, [syncParentSession]);

  useEffect(() => {
    let isMounted = true;
    const init = async () => {
      if (!getMemberToken()) {
        if (isMounted) setIsCheckingSession(false);
        return;
      }
      try {
        const res = await memberApi.getProfile();
        if (isMounted) {
          setProfileData(res.data || null);
          syncParentSession(res.data || null);
        }
      } catch {
        memberApi.logout();
        if (isMounted) {
          setProfileData(null);
          syncParentSession(null);
        }
      } finally {
        if (isMounted) setIsCheckingSession(false);
      }
    };
    init();
    return () => {
      isMounted = false;
    };
  }, [syncParentSession]);

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!loginPhone.trim() || !loginPassword) {
      setErrorMessage('Nomor WhatsApp dan kata sandi wajib diisi.');
      return;
    }

    try {
      setIsSubmitting(true);
      await memberApi.login(loginPhone.trim(), loginPassword);
      setLoginPassword('');
      await loadMemberProfile();
    } catch (error) {
      setErrorMessage(error.message || 'Login member gagal.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterProofChange = (e) => {
    const file = e.target.files?.[0] || null;
    const check = validateProofFile(file);
    if (!check.valid) {
      setRegUploadError(check.error);
      setRegProofFile(null);
      setRegProofName('');
      e.target.value = '';
      return;
    }
    setRegUploadError('');
    setRegProofFile(file);
    setRegProofName(file ? file.name : '');
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!regName.trim() || !regPhone.trim()) {
      setErrorMessage('Nama lengkap dan nomor WhatsApp wajib diisi.');
      return;
    }
    if (regPassword.length < 4) {
      setErrorMessage('Kata sandi minimal 4 karakter.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMessage('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    if (regPaymentMethod === 'Transfer Bank' && !regProofFile) {
      setErrorMessage('Mohon unggah bukti transfer terlebih dahulu.');
      return;
    }

    const formData = new FormData();
    formData.append('name', regName.trim());
    formData.append('phone', regPhone.trim());
    formData.append('password', regPassword);
    formData.append('paymentMethod', regPaymentMethod);
    if (regPaymentMethod === 'Transfer Bank' && regProofFile) {
      formData.append('paymentProof', regProofFile);
    }

    try {
      setIsSubmitting(true);
      const res = await memberApi.register(formData);
      setRegName('');
      setRegPhone('');
      setRegPassword('');
      setRegConfirmPassword('');
      setRegProofFile(null);
      setRegProofName('');
      setSuccessMessage(
        res.message ||
          'Pendaftaran member berhasil! Menunggu verifikasi kasir.'
      );
      await loadMemberProfile();
    } catch (error) {
      setErrorMessage(error.message || 'Pendaftaran member gagal.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResubProofChange = (e) => {
    const file = e.target.files?.[0] || null;
    const check = validateProofFile(file);
    if (!check.valid) {
      setResubUploadError(check.error);
      setResubProofFile(null);
      setResubProofName('');
      e.target.value = '';
      return;
    }
    setResubUploadError('');
    setResubProofFile(file);
    setResubProofName(file ? file.name : '');
  };

  const handleResubscribeSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (resubPaymentMethod === 'Transfer Bank' && !resubProofFile) {
      setErrorMessage('Mohon unggah bukti transfer terlebih dahulu.');
      return;
    }

    const formData = new FormData();
    formData.append('paymentMethod', resubPaymentMethod);
    if (resubPaymentMethod === 'Transfer Bank' && resubProofFile) {
      formData.append('paymentProof', resubProofFile);
    }

    try {
      setIsResubmitting(true);
      const res = await memberApi.resubscribe(formData);
      setResubProofFile(null);
      setResubProofName('');
      setResubPaymentMethod('Cash (Tunai)');
      setSuccessMessage(
        res.message ||
          'Pengajuan berlangganan ulang berhasil dikirim! Menunggu verifikasi kasir.'
      );
      await loadMemberProfile();
    } catch (error) {
      setErrorMessage(error.message || 'Gagal mengajukan berlangganan ulang.');
    } finally {
      setIsResubmitting(false);
    }
  };

  const handleLogout = () => {
    memberApi.logout();
    setProfileData(null);
    syncParentSession(null);
    setSuccessMessage('');
    setErrorMessage('');
  };

  const openWhatsAppConfirm = (memberCode, memberName) => {
    const text = encodeURIComponent(
      `Halo Admin ZR Laundry, saya ${memberName} (Kode Member: ${memberCode}) ingin konfirmasi pembayaran paket Member 60 Kg.`
    );
    window.open(
      `https://wa.me/${OUTLET_CONFIG.whatsappNumber}?text=${text}`,
      '_blank'
    );
  };

  // ==================== LOADING SESSION ====================

  if (isCheckingSession) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-8 text-center max-w-sm w-full space-y-3">
          <img
            src={zrLogo}
            alt="ZR Laundry"
            className="h-12 w-auto mx-auto object-contain"
          />
          <p className="text-sm font-semibold text-slate-600">
            Memeriksa sesi member...
          </p>
        </div>
      </div>
    );
  }

  // ==================== LOGIN & REGISTER PAGE ====================

  if (!profileData?.member) {
    return (
      <div className="min-h-[calc(100vh-76px)] bg-gradient-to-br from-slate-50 via-sky-50/60 to-indigo-50/60 py-10 px-4 sm:px-8">
        <div className="max-w-5xl mx-auto">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden grid lg:grid-cols-12">
            {/* LEFT: MODERN SHOWCASE */}
            <div className="lg:col-span-5 bg-gradient-to-br from-[#0f2942] via-[#026aa7] to-[#0294a5] text-white p-7 sm:p-9 flex flex-col justify-between gap-8">
              <div className="space-y-5">
                <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur px-3.5 py-1.5 rounded-full text-xs font-bold border border-white/20">
                  <span>👑</span>
                  <span>ZR LAUNDRY PREMIUM MEMBER</span>
                </div>

                <div className="space-y-2">
                  <h1 className="text-2xl sm:text-3xl font-black leading-tight">
                    Laundry Lebih Hemat dengan Kuota 60 Kg
                  </h1>
                  <p className="text-sky-100 text-xs sm:text-sm leading-relaxed">
                    Kelola keanggotaan, pantau sisa kuota real-time, lihat riwayat cucian, dan berlangganan ulang kapan saja langsung dari akun member Anda.
                  </p>
                </div>

                {/* Price Highlight */}
                <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-2xl p-4">
                  <p className="text-[11px] uppercase tracking-wider text-cyan-200 font-bold">
                    Paket Langganan Member
                  </p>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-3xl font-black text-white">
                      Rp 150.000
                    </span>
                    <span className="text-xs font-semibold text-sky-100">
                      / Kuota 60 Kg
                    </span>
                  </div>
                  <p className="text-[11px] text-sky-100/90 mt-1">
                    Tanpa batas waktu bulanan — aktif sampai kuota 60 kg habis!
                  </p>
                </div>

                {/* Benefits */}
                <ul className="space-y-2.5 text-xs sm:text-sm text-sky-50">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-400/25 text-emerald-200 flex items-center justify-center text-xs shrink-0 mt-0.5">
                      ✓
                    </span>
                    <span>
                      <strong>Gratis Rp 0</strong> Cuci Kiloan Reguler hingga total 60 kg.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-400/25 text-emerald-200 flex items-center justify-center text-xs shrink-0 mt-0.5">
                      ✓
                    </span>
                    <span>
                      <strong>Diskon 20%</strong> untuk semua layanan lain (Express, Bed Cover, Sepatu, dll).
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-400/25 text-emerald-200 flex items-center justify-center text-xs shrink-0 mt-0.5">
                      ✓
                    </span>
                    <span>
                      <strong>Berlangganan ulang instan</strong> di dalam akun saat kuota habis.
                    </span>
                  </li>
                </ul>
              </div>

              {onBackToHome && (
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="text-left text-xs font-bold text-cyan-200 hover:text-white transition inline-flex items-center gap-1.5"
                >
                  ← Kembali ke Beranda Pelanggan
                </button>
              )}
            </div>

            {/* RIGHT: AUTH & PAYMENT FORMS */}
            <div className="lg:col-span-7 p-6 sm:p-9 space-y-6">
              {/* Tab Switcher */}
              <div className="bg-slate-100 p-1.5 rounded-2xl grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setErrorMessage('');
                  }}
                  className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold transition ${
                    authTab === 'login'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  🔐 Masuk Member
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setErrorMessage('');
                  }}
                  className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-extrabold transition ${
                    authTab === 'register'
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  👑 Daftar & Bayar
                </button>
              </div>

              {errorMessage && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-xs font-semibold">
                  {errorMessage}
                </div>
              )}

              {authTab === 'login' ? (
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-black text-slate-900">
                      Masuk ke Akun Member
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Gunakan nomor WhatsApp dan kata sandi yang Anda buat saat mendaftar member.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Nomor WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-sky-500 focus:bg-white transition"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Kata Sandi
                    </label>
                    <div className="relative">
                      <input
                        type={showLoginPassword ? 'text' : 'password'}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Masukkan kata sandi member"
                        className="w-full px-4 py-3 pr-16 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-sky-500 focus:bg-white transition"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500 hover:text-slate-800"
                      >
                        {showLoginPassword ? 'Sembunyi' : 'Lihat'}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-gradient-to-r from-[#026aa7] to-[#0294a5] hover:opacity-95 disabled:opacity-60 text-white py-3.5 rounded-xl text-sm font-extrabold shadow-md transition"
                  >
                    {isSubmitting ? 'Memeriksa Akun...' : 'Masuk Member →'}
                  </button>

                  <p className="text-center text-xs text-slate-500 pt-2">
                    Belum punya akun member?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setAuthTab('register');
                        setErrorMessage('');
                      }}
                      className="font-extrabold text-amber-600 hover:underline"
                    >
                      Daftar & Bayar Paket 60 Kg di sini
                    </button>
                  </p>
                </form>
              ) : (
                <form onSubmit={handleRegisterSubmit} className="space-y-4">
                  <div>
                    <h2 className="text-xl font-black text-slate-900">
                      Daftar Member & Pembayaran
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Buat akun member dengan kata sandi dan pilih metode pembayaran paket <strong>Rp 150.000 (Kuota 60 Kg)</strong>.
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Nama Lengkap
                      </label>
                      <input
                        type="text"
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Nama Anda"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-amber-500 focus:bg-white transition"
                        required
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Nomor WhatsApp
                      </label>
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="0812xxxxxxxx"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-amber-500 focus:bg-white transition"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Buat Kata Sandi
                      </label>
                      <input
                        type="password"
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Minimal 4 karakter"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-amber-500 focus:bg-white transition"
                        required
                        minLength={4}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Ulangi Kata Sandi
                      </label>
                      <input
                        type="password"
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="Konfirmasi sandi"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:border-amber-500 focus:bg-white transition"
                        required
                        minLength={4}
                      />
                    </div>
                  </div>

                  {/* Metode Pembayaran */}
                  <div className="space-y-2 pt-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Metode Pembayaran (Rp 150.000)
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      {['Cash (Tunai)', 'Transfer Bank'].map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setRegPaymentMethod(method)}
                          className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                            regPaymentMethod === method
                              ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {method === 'Cash (Tunai)'
                            ? '💵 Cash di Outlet'
                            : '🏦 Transfer Bank'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {regPaymentMethod === 'Transfer Bank' && (
                    <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 space-y-3">
                      <div className="space-y-1">
                        <p className="text-xs font-extrabold text-sky-900">
                          Rekening Tujuan Transfer (Rp 150.000):
                        </p>
                        {OUTLET_CONFIG.bankAccounts.map((acc) => (
                          <p
                            key={acc}
                            className="text-xs font-semibold text-sky-800"
                          >
                            • {acc}
                          </p>
                        ))}
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-slate-700">
                          Unggah Bukti Transfer (JPG/PNG/PDF, max 2MB)
                        </label>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.pdf"
                          onChange={handleRegisterProofChange}
                          className="w-full text-xs bg-white border border-sky-200 rounded-xl p-2"
                          required
                        />
                        {regProofName && (
                          <p className="text-[11px] font-semibold text-emerald-700">
                            ✓ File terpilih: {regProofName}
                          </p>
                        )}
                        {regUploadError && (
                          <p className="text-[11px] font-semibold text-red-600">
                            {regUploadError}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 hover:opacity-95 disabled:opacity-60 text-white py-3.5 rounded-xl text-sm font-extrabold shadow-md transition"
                  >
                    {isSubmitting
                      ? 'Mengirim Pendaftaran...'
                      : '👑 Daftar & Kirim Pembayaran (Rp 150.000)'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== LOGGED-IN MEMBER DASHBOARD ====================

  const member = profileData.member;
  const quotaKg = Number(member.quota_kg || 60);
  const usedKg = Number(member.used_kg || 0);
  const remainingKg = Math.max(0, Number(member.remaining_kg ?? quotaKg - usedKg));
  const usedPercent = Math.min(100, Math.round((usedKg / quotaKg) * 100));
  const isMemberActive = Boolean(profileData.isActive);
  const isPending = member.status === 'pending';
  const canResubscribe = Boolean(profileData.canResubscribe);
  const history = profileData.history || [];
  const orders = profileData.orders || [];

  return (
    <div className="min-h-[calc(100vh-76px)] bg-[#eef2f6] py-8 px-4 sm:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* HERO MEMBER BANNER */}
        <div className="bg-gradient-to-r from-[#0f2942] via-[#026aa7] to-[#0294a5] rounded-3xl p-6 sm:p-8 text-white shadow-lg flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-white/15 border border-white/25">
                {member.member_code}
              </span>
              {isMemberActive ? (
                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-400/25 text-emerald-100 border border-emerald-300/40">
                  👑 MEMBER AKTIF
                </span>
              ) : isPending ? (
                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-400/25 text-amber-100 border border-amber-300/40">
                  ⏳ MENUNGGU VERIFIKASI KASIR
                </span>
              ) : (
                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-rose-400/25 text-rose-100 border border-rose-300/40">
                  ⚠️ KUOTA 60 KG HABIS
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black">
              Halo, {member.name}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100">
              WhatsApp: <strong>{member.phone}</strong> · Pembayaran:{' '}
              <strong>{member.payment_status}</strong> ({member.payment_method})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onOrderNow && (
              <button
                type="button"
                onClick={onOrderNow}
                className="bg-white text-[#026aa7] hover:bg-sky-50 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold shadow transition"
              >
                🧺 Pesan Laundry Sekarang
              </button>
            )}
            <button
              type="button"
              onClick={loadMemberProfile}
              disabled={isLoadingProfile}
              className="bg-white/15 hover:bg-white/25 border border-white/25 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition disabled:opacity-60"
            >
              {isLoadingProfile ? 'Memuat...' : '↻ Refresh'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="bg-rose-500/25 hover:bg-rose-500/40 border border-rose-300/30 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition"
            >
              🚪 Keluar
            </button>
          </div>
        </div>

        {/* ALERTS */}
        {successMessage && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-2xl text-xs sm:text-sm font-semibold">
            ✅ {successMessage}
          </div>
        )}
        {errorMessage && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-2xl text-xs sm:text-sm font-semibold">
            ⚠️ {errorMessage}
          </div>
        )}

        {/* QUOTA CARD + RESUBSCRIBE PANEL */}
        <div className="grid lg:grid-cols-12 gap-6">
          {/* LEFT: QUOTA STATUS */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Kuota Cuci Member 60 Kg
                </h2>
                <p className="text-xs text-slate-500">
                  Gratis Cuci Kiloan Reguler selama kuota tersedia + Diskon 20% layanan lain
                </p>
              </div>
              <span className="text-2xl">⚖️</span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="bg-sky-50 border border-sky-100 rounded-2xl p-3.5 text-center">
                <p className="text-[11px] font-bold text-sky-700">Total Kuota</p>
                <p className="text-xl sm:text-2xl font-black text-sky-900 mt-1">
                  {quotaKg} Kg
                </p>
              </div>
              <div className="bg-amber-50 border border-amber-100 rounded-2xl p-3.5 text-center">
                <p className="text-[11px] font-bold text-amber-700">Terpakai</p>
                <p className="text-xl sm:text-2xl font-black text-amber-900 mt-1">
                  {usedKg} Kg
                </p>
              </div>
              <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-3.5 text-center">
                <p className="text-[11px] font-bold text-emerald-700">Sisa Kuota</p>
                <p className="text-xl sm:text-2xl font-black text-emerald-900 mt-1">
                  {remainingKg} Kg
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-bold text-slate-600">
                <span>Pemakaian Kuota</span>
                <span>{usedPercent}% terpakai</span>
              </div>
              <div className="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    usedPercent >= 100
                      ? 'bg-rose-500'
                      : usedPercent >= 75
                        ? 'bg-amber-500'
                        : 'bg-gradient-to-r from-[#028090] to-[#3cd3ad]'
                  }`}
                  style={{ width: `${usedPercent}%` }}
                />
              </div>
            </div>

            {isPending && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-extrabold text-amber-900">
                    Menunggu Verifikasi Pembayaran Kasir
                  </p>
                  <p className="text-[11px] text-amber-800">
                    Paket {member.member_code} akan langsung aktif setelah kasir mengonfirmasi pembayaran Anda.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openWhatsAppConfirm(member.member_code, member.name)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold shrink-0 transition"
                >
                  💬 Konfirmasi WA
                </button>
              </div>
            )}
          </div>

          {/* RIGHT: BERLANGGANAN ULANG PANEL */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                🔄 Berlangganan Ulang
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 pt-1">
                Isi Ulang Paket 60 Kg
              </h2>
              <p className="text-xs text-slate-500">
                Harga paket: <strong>Rp 150.000</strong> untuk kuota baru 60 Kg.
              </p>
            </div>

            {canResubscribe ? (
              <form onSubmit={handleResubscribeSubmit} className="space-y-3.5">
                <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-xl text-xs font-semibold">
                  Kuota 60 Kg sebelumnya sudah habis. Pilih metode bayar di bawah untuk berlangganan ulang sekarang!
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {['Cash (Tunai)', 'Transfer Bank'].map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setResubPaymentMethod(method)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                        resubPaymentMethod === method
                          ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {method === 'Cash (Tunai)' ? '💵 Cash' : '🏦 Transfer'}
                    </button>
                  ))}
                </div>

                {resubPaymentMethod === 'Transfer Bank' && (
                  <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 space-y-2">
                    <div className="text-[11px] text-sky-900 space-y-0.5">
                      <p className="font-bold">Transfer Rp 150.000 ke:</p>
                      {OUTLET_CONFIG.bankAccounts.map((acc) => (
                        <p key={acc}>• {acc}</p>
                      ))}
                    </div>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.pdf"
                      onChange={handleResubProofChange}
                      className="w-full text-xs bg-white border border-sky-200 rounded-lg p-1.5"
                      required
                    />
                    {resubProofName && (
                      <p className="text-[11px] font-semibold text-emerald-700">
                        ✓ {resubProofName}
                      </p>
                    )}
                    {resubUploadError && (
                      <p className="text-[11px] font-semibold text-red-600">
                        {resubUploadError}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isResubmitting}
                  className="w-full bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 hover:opacity-95 disabled:opacity-60 text-white py-3 rounded-xl text-xs sm:text-sm font-extrabold shadow transition"
                >
                  {isResubmitting
                    ? 'Mengirim Pengajuan...'
                    : '🔄 Berlangganan Ulang (Rp 150.000)'}
                </button>
              </form>
            ) : isPending ? (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-600 space-y-2">
                <p className="font-bold text-slate-800">
                  Pengajuan paket sedang diproses kasir.
                </p>
                <p>
                  Anda tidak perlu mendaftar ulang. Setelah kasir memverifikasi pembayaran, kuota 60 Kg langsung aktif di akun ini.
                </p>
              </div>
            ) : (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-xs text-emerald-900 space-y-3">
                <p className="font-bold">
                  Paket Member Anda masih aktif ({remainingKg} Kg tersisa).
                </p>
                <p className="text-emerald-800">
                  Tombol berlangganan ulang akan otomatis terbuka begitu kuota 60 Kg Anda habis.
                </p>
                {onOrderNow && (
                  <button
                    type="button"
                    onClick={onOrderNow}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-xl font-bold transition"
                  >
                    🧺 Pesan Laundry Pakai Kuota →
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM: RIWAYAT PESANAN & RIWAYAT PAKET */}
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Riwayat Pesanan Member */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              📋 Riwayat Pesanan Cucian Anda
            </h3>

            {orders.length > 0 ? (
              <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
                {orders.map((order) => (
                  <div
                    key={order.receipt_code}
                    className="p-3.5 hover:bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-extrabold text-slate-800">
                        {order.receipt_code} · {order.service_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {order.order_date} · Qty: {order.qty}
                        {Number(order.member_used_kg) > 0
                          ? ` · Pakai Kuota: ${order.member_used_kg} Kg`
                          : ''}
                      </p>
                    </div>
                    <div className="text-right space-y-1">
                      <p className="font-extrabold text-slate-900">
                        {order.is_member_free
                          ? 'GRATIS (Member)'
                          : formatRupiah(order.total_nominal)}
                      </p>
                      <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-100">
                        {order.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-slate-50 border border-slate-100 rounded-2xl p-6 text-center text-xs text-slate-500">
                Belum ada riwayat pesanan cucian untuk nomor WhatsApp ini.
              </div>
            )}
          </div>

          {/* Riwayat Paket Langganan */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              👑 Riwayat Paket Langganan
            </h3>

            <div className="space-y-2.5">
              {history.map((pkg) => (
                <div
                  key={pkg.id}
                  className="p-3.5 rounded-2xl border border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-extrabold text-slate-800">
                      {pkg.member_code}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {pkg.started_at || '-'} · {pkg.used_kg}/{pkg.quota_kg} Kg
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {pkg.payment_method} ({pkg.payment_status})
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                      pkg.status === 'active'
                        ? 'bg-emerald-100 text-emerald-700'
                        : pkg.status === 'pending'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {pkg.status === 'active'
                      ? 'Aktif'
                      : pkg.status === 'pending'
                        ? 'Pending'
                        : 'Habis'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
