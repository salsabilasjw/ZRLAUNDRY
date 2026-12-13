import { useCallback, useEffect, useState } from 'react';
import { publicApi } from '../services/api';
import { OUTLET_CONFIG } from '../config/outlet';

const DEFAULT_SERVICE_OPTIONS = [
  'Cuci Kiloan Reguler (2 Hari) - Rp 8.000/Kg',
  'Cuci Express (1 Hari) - Rp 10.000/Kg',
  'Cuci Express (Pagi/Sore) - Rp 15.000/Kg',
  'Cuci Sprei - Rp 9.000/Kg',
  'Cuci Bed Cover - Rp 10.000/Kg',
  'Cuci Baju Gaun - Rp 30.000/Pcs',
  'Cuci Jas / Baju - Rp 15.000/Pcs',
  'Cuci Jas Setelan - Rp 30.000/Pcs',
  'Cuci Sepatu - Rp 25.000/Pasang',
  'Cuci Tas - Rp 15.000/Kg',
  'Cuci Gorden - Rp 10.000/Kg',
  'Cuci Boneka Kecil - Rp 20.000/Pcs',
  'Cuci Boneka Sedang - Rp 30.000/Pcs',
  'Cuci Boneka Besar - Rp 40.000/Pcs',
];

export default function PortalAndTrackSection({
  isMemberActive,
  memberQuotaInfo,
  setIsMemberActive,
  setMemberQuotaInfo,
  selectedServiceRequest,
  trackRequest,
  onOpenMemberPage,
  loggedInMember,
}) {
  const [nama, setNama] = useState(loggedInMember?.name || '');
  const [whatsapp, setWhatsapp] = useState(loggedInMember?.phone || '');
  const [serviceOptions, setServiceOptions] = useState(DEFAULT_SERVICE_OPTIONS);
  const [layanan, setLayanan] = useState(DEFAULT_SERVICE_OPTIONS[0]);
  const [qty, setQty] = useState('1');
  const [deliveryType, setDeliveryType] = useState('Antar Sendiri ke Outlet');
  const [alamat, setAlamat] = useState('');
  const [catatan, setCatatan] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash (Tunai)');

  // State file dan validasi bukti transfer
  const [buktiTransferFile, setBuktiTransferFile] = useState(null);
  const [buktiTransferName, setBuktiTransferName] = useState('');
  const [uploadError, setUploadError] = useState('');

  const [pesananBerhasil, setPesananBerhasil] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Tracking & Upload Bukti Susulan
  const [resiInput, setResiInput] = useState('');
  const [statusResi, setStatusResi] = useState(null);
  const [isTracking, setIsTracking] = useState(false);
  const [lateProofFile, setLateProofFile] = useState(null);
  const [isUploadingLateProof, setIsUploadingLateProof] = useState(false);
  const [lateProofMessage, setLateProofMessage] = useState('');

  // Jaminan Layanan & Kritik / Saran Anonim (masuk ke Owner)
  const [feedbackName, setFeedbackName] = useState('');
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [isSendingFeedback, setIsSendingFeedback] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);

  const parseUnitPrice = (label = '') => {
    const match = String(label).match(/Rp\s?([\d.]+)/i);
    return match ? parseInt(match[1].replace(/\./g, ''), 10) : 8000;
  };

  const numericQty = Number(qty) > 0 ? Number(qty) : 0;
  const baseUnitPrice = parseUnitPrice(layanan);
  const availMemberKg = Math.max(0, Number(memberQuotaInfo?.remainingKg ?? 0));
  const isRegulerService = layanan.toLowerCase().includes('reguler');
  const coveredMemberKg =
    isMemberActive && isRegulerService
      ? Number(Math.min(numericQty, availMemberKg).toFixed(2))
      : 0;
  const billableQty = Math.max(
    0,
    Number((numericQty - coveredMemberKg).toFixed(2))
  );
  const isFreeMemberOrder =
    isMemberActive && isRegulerService && billableQty === 0 && numericQty > 0;
  const isPartialMemberOrder =
    isMemberActive && isRegulerService && coveredMemberKg > 0 && billableQty > 0;
  const isDiscountMemberOrder = isMemberActive && !isRegulerService;
  const effectiveUnitPrice = isFreeMemberOrder
    ? 0
    : isDiscountMemberOrder
      ? Math.round(baseUnitPrice * 0.8)
      : baseUnitPrice;
  const estimatedTotal = isPartialMemberOrder
    ? Math.round(billableQty * baseUnitPrice)
    : Math.round(numericQty * effectiveUnitPrice);

  // Muat daftar layanan aktif dari backend
  useEffect(() => {
    publicApi
      .getServices()
      .then((res) => {
        if (Array.isArray(res.data) && res.data.length > 0) {
          const labels = res.data.map(
            (s) =>
              `${s.title} - Rp ${Number(s.price).toLocaleString('id-ID')}${s.unit?.replace('/ ', '/') || ''}`
          );
          setServiceOptions(labels);
          setLayanan(labels[0]);
        }
      })
      .catch(() => {
        // Gunakan daftar default jika backend belum dijalankan
      });
  }, []);

  // Sinkronkan nama & WA otomatis jika pelanggan sedang login sebagai Member
  useEffect(() => {
    if (!loggedInMember?.name && !loggedInMember?.phone) return;
    Promise.resolve().then(() => {
      if (loggedInMember.name) setNama((prev) => prev || loggedInMember.name);
      if (loggedInMember.phone) setWhatsapp((prev) => prev || loggedInMember.phone);
    });
  }, [loggedInMember]);

  // Otomatis pilih layanan saat user klik "Pesan Layanan" dari kartu layanan
  useEffect(() => {
    if (!selectedServiceRequest?.title) return;
    const keyword = selectedServiceRequest.title.toLowerCase();
    const matched = serviceOptions.find((opt) =>
      opt.toLowerCase().includes(keyword)
    );
    if (!matched) return;

    Promise.resolve().then(() => {
      setLayanan(matched);
      setPesananBerhasil(null);
    });
  }, [selectedServiceRequest, serviceOptions]);

  // Jalankan pelacakan resi bersama untuk form & quick track dari HeroSection
  const runTrackOrder = useCallback(async (code) => {
    const cleanCode = String(code || '').trim();
    if (!cleanCode) return;

    await Promise.resolve();
    setIsTracking(true);
    setLateProofMessage('');
    setLateProofFile(null);

    try {
      const result = await publicApi.trackOrder(cleanCode);
      setStatusResi({
        found: true,
        order: result.data,
      });
    } catch (error) {
      setStatusResi({
        found: false,
        message: error.message || 'Nomor resi tidak ditemukan.',
      });
    } finally {
      setIsTracking(false);
    }
  }, []);

  // Terima request lacak cepat dari HeroSection
  useEffect(() => {
    if (!trackRequest?.receiptCode) return;
    Promise.resolve().then(() => {
      setResiInput(trackRequest.receiptCode);
      runTrackOrder(trackRequest.receiptCode);
    });
  }, [trackRequest, runTrackOrder]);

  // Upload bukti transfer susulan dari hasil lacak resi
  const handleLateProofUpload = async (e) => {
    e.preventDefault();
    const receiptCode = statusResi?.order?.receipt_code;
    if (!receiptCode || !lateProofFile) {
      alert('Pilih file bukti transfer (JPG/PNG/PDF, max 2MB) terlebih dahulu.');
      return;
    }

    const formData = new FormData();
    formData.append('paymentProof', lateProofFile);

    try {
      setIsUploadingLateProof(true);
      setLateProofMessage('');
      const res = await publicApi.uploadOrderPaymentProof(receiptCode, formData);
      setLateProofMessage(
        res.message || 'Bukti transfer berhasil dikirim. Menunggu verifikasi kasir.'
      );
      setLateProofFile(null);
      await runTrackOrder(receiptCode);
    } catch (error) {
      alert(error.message || 'Gagal mengunggah bukti transfer.');
    } finally {
      setIsUploadingLateProof(false);
    }
  };

  // Cek otomatis status member aktif berdasarkan nomor WhatsApp
  const handleWhatsappBlur = async () => {
    if (!whatsapp.trim()) {
      setIsMemberActive(false);
      setMemberQuotaInfo(null);
      return;
    }
    try {
      const res = await publicApi.checkMember(whatsapp);
      if (res.isActive && res.data) {
        setIsMemberActive(true);
        setMemberQuotaInfo({
          memberCode: res.data.member_code,
          quotaKg: Number(res.data.quota_kg ?? 60),
          usedKg: Number(res.data.used_kg ?? 0),
          remainingKg: Number(res.data.remaining_kg ?? 0),
        });
      } else {
        setIsMemberActive(false);
        setMemberQuotaInfo(null);
      }
    } catch {
      // Abaikan jika backend belum aktif
    }
  };

  // Handler unggah dan validasi bukti transfer
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    setUploadError('');

    if (!file) {
      setBuktiTransferFile(null);
      setBuktiTransferName('');
      return;
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/jpg',
      'application/pdf',
    ];

    if (!allowedTypes.includes(file.type)) {
      setUploadError(
        'Format file tidak valid! Harap unggah foto (JPG/PNG) atau PDF.'
      );
      setBuktiTransferFile(null);
      setBuktiTransferName('');
      e.target.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setUploadError(
        'Ukuran file terlalu besar! Maksimal ukuran file adalah 2MB.'
      );
      setBuktiTransferFile(null);
      setBuktiTransferName('');
      e.target.value = '';
      return;
    }

    setBuktiTransferFile(file);
    setBuktiTransferName(file.name);
  };

  // Handler pemesanan utama
  const handleOrderSubmit = async (e) => {
    e.preventDefault();

    if (!nama.trim() || !whatsapp.trim()) {
      alert('Nama dan nomor WhatsApp wajib diisi!');
      return;
    }

    if (
      !isFreeMemberOrder &&
      paymentMethod === 'Transfer Bank' &&
      !buktiTransferFile
    ) {
      alert('Mohon unggah bukti transfer yang valid terlebih dahulu!');
      return;
    }

    if (!Number.isFinite(Number(qty)) || Number(qty) <= 0) {
      alert('Masukkan perkiraan berat / jumlah lebih dari 0!');
      return;
    }

    if (deliveryType === 'Jemput & Antar Kurir' && !alamat.trim()) {
      alert('Mohon isi alamat lengkap untuk penjemputan/pengantaran!');
      return;
    }

    const noteParts = [`Tipe: ${deliveryType}`];
    if (alamat.trim()) noteParts.push(`Alamat: ${alamat.trim()}`);
    if (catatan.trim()) noteParts.push(`Catatan: ${catatan.trim()}`);
    const combinedNotes = noteParts.join(' | ');

    const effectivePaymentMethod = isFreeMemberOrder
      ? 'Cash (Tunai)'
      : paymentMethod;

    const formData = new FormData();
    formData.append('customerName', nama.trim());
    formData.append('customerPhone', whatsapp.trim());
    formData.append('service', layanan);
    formData.append('qty', String(Number(qty)));
    formData.append('paymentMethod', effectivePaymentMethod);
    formData.append('notes', combinedNotes);

    if (!isFreeMemberOrder && buktiTransferFile) {
      formData.append('paymentProof', buktiTransferFile);
    }

    try {
      setIsSubmitting(true);
      const result = await publicApi.createOrder(formData);
      const created = result.data;
      const quotaAfter = result.memberQuota || null;

      if (quotaAfter) {
        const stillActive =
          quotaAfter.status === 'active' && Number(quotaAfter.remaining_kg) > 0;
        setIsMemberActive(stillActive);
        setMemberQuotaInfo(
          stillActive
            ? {
                memberCode: quotaAfter.member_code,
                quotaKg: Number(quotaAfter.quota_kg),
                usedKg: Number(quotaAfter.used_kg),
                remainingKg: Number(quotaAfter.remaining_kg),
              }
            : null
        );
      }

      setPesananBerhasil({
        nama: created.customer_name,
        layanan: created.service_name,
        qty: created.qty,
        totalNominal: created.total_nominal,
        resi: created.receipt_code,
        paymentMethod: created.payment_method,
        isFreeForMember: Boolean(created.is_member_free),
        isDiscountMember: isDiscountMemberOrder,
        memberQuota: quotaAfter,
      });
    } catch (error) {
      console.error('Pembuatan pesanan gagal:', error);
      alert(error.message || 'Terjadi kesalahan saat mengirim pesanan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handler kirim kritik & saran (bisa anonim) ke Owner
  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();

    if (feedbackMessage.trim().length < 3) {
      alert('Tuliskan kritik atau saran minimal 3 karakter.');
      return;
    }

    try {
      setIsSendingFeedback(true);
      await publicApi.submitFeedback({
        senderName: feedbackName.trim() || 'Anonim',
        rating: feedbackRating,
        message: feedbackMessage.trim(),
      });
      setFeedbackSubmitted(true);
      setFeedbackName('');
      setFeedbackRating(5);
      setFeedbackMessage('');
    } catch (error) {
      alert(error.message || 'Gagal mengirim kritik & saran.');
    } finally {
      setIsSendingFeedback(false);
    }
  };

  // Handler lacak cucian
  const handleTrack = async () => {
    if (!resiInput.trim()) {
      alert('Masukkan nomor resi terlebih dahulu!');
      return;
    }
    await runTrackOrder(resiInput);
  };

  // Bantuan WhatsApp
  const openWhatsAppHelp = () => {
    const message = encodeURIComponent(
      `Halo Admin ZR Laundry, saya ${
        nama || 'Pelanggan'
      } ingin bertanya seputar layanan / pembayaran.`
    );

    window.open(
      `https://wa.me/${OUTLET_CONFIG.whatsappNumber}?text=${message}`,
      '_blank'
    );
  };

  const inputStyle =
    'w-full px-4 py-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100 transition';

  const labelStyle =
    'block text-sm font-bold text-slate-700 mb-2';

  return (
    <section
      id="track"
      className="scroll-mt-24 px-4 sm:px-8 py-12 bg-slate-50"
    >
      <div className="max-w-7xl mx-auto grid lg:grid-cols-3 gap-6 items-stretch">

        {/* FORM PEMESANAN DAN PORTAL PEMBAYARAN */}
        <div
          id="portal"
          className="lg:col-span-2 bg-white rounded-3xl border border-sky-100 shadow-md overflow-hidden flex flex-col justify-between"
        >
          <div>
            <div className="bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 px-7 py-6 text-white flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center text-2xl">
                  💳
                </div>

                <div>
                  <h3 className="text-xl font-black">
                    Form Pemesanan & Pembayaran
                  </h3>
                  <p className="text-sky-100 text-xs mt-0.5">
                    Pesan layanan laundry online dengan mudah. Member aktif otomatis gratis/diskon.
                  </p>
                </div>
              </div>

              {/* Status Member */}
              {isMemberActive && memberQuotaInfo && (
                <div className="bg-amber-400 text-slate-900 px-3 py-1.5 rounded-xl text-xs font-black shadow flex items-center gap-1.5">
                  <span>👑 Member Aktif</span>
                  <span className="text-[10px] font-semibold text-slate-800">
                    (Sisa Kuota: {memberQuotaInfo.remainingKg} / {memberQuotaInfo.quotaKg} Kg)
                  </span>
                </div>
              )}
            </div>

            <div className="p-6 sm:p-8">
              {pesananBerhasil ? (
                <div className="bg-sky-50 border border-sky-200 p-6 rounded-2xl text-center space-y-3">
                  <div className="text-4xl">🎉</div>

                  <h4 className="font-black text-sky-800 text-xl">
                    {pesananBerhasil.isMemberOrder
                      ? 'Pendaftaran Member Berhasil!'
                      : 'Pesanan Berhasil Dibuat!'}
                  </h4>

                  <p className="text-sm text-slate-600">
                    Terima kasih, <strong>{pesananBerhasil.nama}</strong>.
                  </p>

                  <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-100">
                    <p className="text-xs text-slate-500">
                      Nomor Resi / ID Transaksi
                    </p>

                    <p className="text-2xl font-black text-pink-500">
                      {pesananBerhasil.resi}
                    </p>

                    {pesananBerhasil.isFreeForMember && (
                      <span className="inline-block mt-2 bg-green-100 text-green-700 text-xs font-extrabold px-3 py-1 rounded-full">
                        🆓 Gratis (Bebas Biaya Bayar Member)
                      </span>
                    )}

                    {pesananBerhasil.isDiscountMember && (
                      <span className="inline-block mt-2 bg-amber-100 text-amber-800 text-xs font-extrabold px-3 py-1 rounded-full">
                        👑 Diskon Member 20% Diterapkan
                      </span>
                    )}

                    {pesananBerhasil.memberQuota && (
                      <p className="text-[11px] font-bold mt-2 text-slate-700">
                        {Number(pesananBerhasil.memberQuota.remaining_kg) > 0
                          ? `Sisa kuota member Anda: ${pesananBerhasil.memberQuota.remaining_kg} / ${pesananBerhasil.memberQuota.quota_kg} kg`
                          : 'Kuota 60 kg Anda telah HABIS — status member otomatis nonaktif. Silakan berlangganan lagi.'}
                      </p>
                    )}
                  </div>

                  <p className="text-xs text-slate-600">
                    Layanan: <strong>{pesananBerhasil.layanan}</strong>
                    {pesananBerhasil.qty ? (
                      <>
                        {' | '}Berat/Qty: <strong>{pesananBerhasil.qty}</strong>
                      </>
                    ) : null}
                    {' | '}
                    Metode: <strong>{pesananBerhasil.paymentMethod}</strong>
                    {pesananBerhasil.totalNominal !== undefined && !pesananBerhasil.isMemberOrder && (
                      <>
                        {' | '}Estimasi:{' '}
                        <strong>
                          Rp {Number(pesananBerhasil.totalNominal).toLocaleString('id-ID')}
                        </strong>
                      </>
                    )}
                  </p>

                  {pesananBerhasil.isMemberOrder && (
                    <p className="text-xs text-amber-700 font-bold">
                      Status pendaftaran: Menunggu verifikasi pembayaran oleh kasir.
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setPesananBerhasil(null);
                      setNama('');
                      setWhatsapp('');
                      setAlamat('');
                      setCatatan('');
                      setDeliveryType('Antar Sendiri ke Outlet');
                      setBuktiTransferFile(null);
                      setBuktiTransferName('');
                      setUploadError('');
                      setPaymentMethod('Cash (Tunai)');
                    }}
                    className="bg-sky-600 hover:bg-sky-700 text-white px-5 py-3 rounded-xl text-sm font-bold transition"
                  >
                    Buat Transaksi Lain
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleOrderSubmit}
                  className="space-y-5"
                >
                  {/* Info Akses Halaman Member */}
                  {onOpenMemberPage && (
                    <div className="bg-amber-50/80 border border-amber-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-amber-900 font-semibold">
                        {loggedInMember
                          ? `👑 Login sebagai Member ${loggedInMember.name} (${loggedInMember.phone})`
                          : '👑 Ingin daftar Paket Member 60 Kg atau login akun member?'}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenMemberPage(loggedInMember ? 'login' : 'register')
                        }
                        className="text-xs font-extrabold text-amber-700 hover:text-amber-900 underline"
                      >
                        {loggedInMember
                          ? 'Kelola Akun Member →'
                          : 'Buka Halaman Member →'}
                      </button>
                    </div>
                  )}

                  {/* Nama */}
                  <div>
                    <label className={labelStyle}>
                      Nama Lengkap
                    </label>

                    <input
                      type="text"
                      value={nama}
                      onChange={(e) => setNama(e.target.value)}
                      placeholder="Masukkan nama lengkap"
                      className={inputStyle}
                      required
                    />
                  </div>

                  {/* WhatsApp */}
                  <div>
                    <label className={labelStyle}>
                      Nomor WhatsApp
                    </label>

                    <input
                      type="tel"
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      onBlur={handleWhatsappBlur}
                      placeholder="08xxxxxxxxxx"
                      className={inputStyle}
                      required
                    />
                  </div>

                  {/* Pilihan Layanan */}
                    <div>
                      <label className={labelStyle}>
                        Pilih Layanan
                      </label>

                      <select
                        value={layanan}
                        onChange={(e) => setLayanan(e.target.value)}
                        className={inputStyle}
                      >
                        {serviceOptions.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>

                      {isFreeMemberOrder && (
                        <div className="mt-2.5 p-3 bg-green-50 border border-green-200 rounded-xl text-xs text-green-800 font-bold flex items-center gap-2">
                          <span>✨</span>
                          Status Member Aktif: Biaya {numericQty} kg reguler DIBEBASKAN (Rp 0) & memotong sisa kuota {availMemberKg} kg!
                        </div>
                      )}

                      {isPartialMemberOrder && (
                        <div className="mt-2.5 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 font-bold flex items-center gap-2">
                          <span>⚠️</span>
                          Sisa kuota Anda {availMemberKg} kg (digratiskan). Kelebihan {billableQty} kg ditagihkan normal &amp; member otomatis mati setelah kuota 60 kg habis!
                        </div>
                      )}

                      {isDiscountMemberOrder && (
                        <div className="mt-2.5 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 font-bold flex items-center gap-2">
                          <span>👑</span>
                          Status Member Aktif: Diskon 20% otomatis diterapkan untuk layanan ini!
                        </div>
                      )}

                      {/* Perkiraan Berat / Timbangan Awal */}
                      <div className="mt-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-sm font-bold text-slate-700">
                            ⚖️ Perkiraan Berat / Jumlah (Kg / Pcs)
                          </label>
                          <div className="flex gap-1.5">
                            {['1', '2', '3', '5'].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setQty(preset)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                                  qty === preset
                                    ? 'bg-sky-600 text-white border-sky-600'
                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>

                        <input
                          type="number"
                          min="0.5"
                          step="0.5"
                          value={qty}
                          onChange={(e) => setQty(e.target.value)}
                          placeholder="Contoh: 3 (Kg / Pcs)"
                          className={inputStyle}
                          required
                        />

                        <div className="p-3 bg-sky-50 border border-sky-100 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-slate-600">
                            Estimasi Total Biaya:{' '}
                            <strong className="text-sky-700 text-sm">
                              Rp {estimatedTotal.toLocaleString('id-ID')}
                            </strong>
                          </span>
                          <span className="text-[11px] text-slate-500">
                            *Berat akhir akan ditimbang ulang di outlet
                          </span>
                        </div>
                      </div>

                      {/* Opsi Antar-Jemput & Alamat */}
                      <div className="mt-4 space-y-3">
                        <label className={labelStyle}>
                          Pengiriman & Catatan Pesanan
                        </label>

                        <div className="grid grid-cols-2 gap-3">
                          {[
                            'Antar Sendiri ke Outlet',
                            'Jemput & Antar Kurir',
                          ].map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setDeliveryType(opt)}
                              className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${
                                deliveryType === opt
                                  ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {opt === 'Jemput & Antar Kurir' ? '🛵 ' : '🏪 '}
                              {opt}
                            </button>
                          ))}
                        </div>

                        {deliveryType === 'Jemput & Antar Kurir' && (
                          <input
                            type="text"
                            value={alamat}
                            onChange={(e) => setAlamat(e.target.value)}
                            placeholder="Alamat lengkap penjemputan & pengantaran..."
                            className={inputStyle}
                            required
                          />
                        )}

                        <input
                          type="text"
                          value={catatan}
                          onChange={(e) => setCatatan(e.target.value)}
                          placeholder="Catatan opsional (misal: jangan pakai pelembut / pisahkan baju putih)"
                          className={inputStyle}
                        />
                      </div>
                    </div>

                  {/* Metode Pembayaran (disembunyikan bila gratis member Rp 0) */}
                  {isFreeMemberOrder ? (
                    <div className="bg-green-50 border border-green-200 rounded-2xl p-4 text-xs text-green-800 font-bold flex items-center gap-2">
                      <span>🆓</span>
                      <span>
                        Bebas Biaya Member (Rp 0) — Tidak perlu memilih metode atau mengunggah bukti transfer.
                      </span>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className={labelStyle}>
                          Metode Pembayaran
                        </label>

                        <select
                          value={paymentMethod}
                          onChange={(e) => {
                            setPaymentMethod(e.target.value);
                            setBuktiTransferFile(null);
                            setBuktiTransferName('');
                            setUploadError('');
                          }}
                          className={inputStyle}
                        >
                          <option value="Cash (Tunai)">
                            💵 Cash (Tunai)
                          </option>
                          <option value="Transfer Bank">
                            🏦 Transfer Bank
                          </option>
                        </select>
                      </div>

                      {/* Bukti Transfer */}
                      {paymentMethod === 'Transfer Bank' && (
                        <div className="bg-sky-50 border border-sky-100 rounded-2xl p-5 space-y-3">
                          <h4 className="font-bold text-sky-800 text-sm">
                            Informasi Rekening Pembayaran
                          </h4>

                          <div className="text-xs text-slate-600 space-y-1 bg-white p-3 rounded-xl border border-sky-100">
                            {OUTLET_CONFIG.bankAccounts.map((bankText) => (
                              <p key={bankText}>🔹 {bankText}</p>
                            ))}
                          </div>

                          <div>
                            <label className={labelStyle}>
                              Unggah Bukti Transfer (Max 2MB: JPG/PNG/PDF)
                            </label>

                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,.pdf"
                              onChange={handleFileChange}
                              className="w-full text-xs text-slate-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-sky-600 file:text-white file:font-bold cursor-pointer"
                            />

                            {uploadError && (
                              <p className="text-xs font-bold text-red-500 mt-1.5">
                                {uploadError}
                              </p>
                            )}

                            {buktiTransferName && !uploadError && (
                              <p className="text-xs font-bold text-green-700 mt-1.5">
                                ✓ Terunggah: {buktiTransferName}
                              </p>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {/* Tombol Submit */}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full bg-pink-500 hover:bg-pink-600 disabled:bg-slate-400 disabled:cursor-not-allowed text-white p-4 rounded-xl font-extrabold text-sm shadow-md transition hover:-translate-y-0.5"
                  >
                    {isSubmitting
                      ? 'Mengirim Pesanan...'
                      : 'Kirim Pesanan Sekarang →'}
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Bantuan WhatsApp */}
          <div className="bg-slate-100 p-4 border-t border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600">
              Mengalami kendala pembayaran?
            </span>

            <button
              type="button"
              onClick={openWhatsAppHelp}
              className="bg-green-500 hover:bg-green-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 shadow"
            >
              <span>💬</span> Bantuan WhatsApp
            </button>
          </div>
        </div>

        {/* KOLOM KANAN */}
        <div className="flex flex-col gap-6 h-full min-h-0">

          {/* CEK RESI */}
          <div className="bg-white p-6 rounded-3xl shadow-md border border-sky-100 space-y-4">
            <div className="w-12 h-12 bg-pink-50 rounded-2xl flex items-center justify-center text-2xl">
              🔍
            </div>

            <div>
              <h3 className="text-lg font-black text-slate-800">
                Lacak Cucian
              </h3>

              <p className="text-xs text-slate-500 mt-1">
                Masukkan nomor resi untuk mengecek status cucian.
              </p>
            </div>

            <input
              type="text"
              value={resiInput}
              onChange={(e) => setResiInput(e.target.value)}
              placeholder="Contoh: ZRL-8821"
              className={inputStyle}
            />

            <button
              type="button"
              onClick={handleTrack}
              disabled={isTracking}
              className="w-full bg-sky-600 hover:bg-sky-700 disabled:bg-slate-400 text-white py-3.5 rounded-xl font-bold text-sm transition"
            >
              {isTracking ? 'Mencari Resi...' : 'Cek Status Sekarang'}
            </button>

            {statusResi && (
              <div
                className={`p-4 border rounded-xl text-xs ${
                  statusResi.found
                    ? 'bg-sky-50 border-sky-100 text-slate-700 space-y-1'
                    : 'bg-red-50 border-red-100 text-red-700'
                }`}
              >
                <p
                  className={`font-bold mb-1 ${
                    statusResi.found ? 'text-sky-800' : 'text-red-800'
                  }`}
                >
                  Status Terkini:
                </p>
                {statusResi.found ? (
                  <>
                    <p>
                      Resi: <strong>{statusResi.order.receipt_code}</strong>
                    </p>
                    <p>
                      Layanan: <strong>{statusResi.order.service_name}</strong> (Qty:{' '}
                      {statusResi.order.qty})
                    </p>
                    <p>
                      Total Tagihan:{' '}
                      <strong>
                        {statusResi.order.is_member_free
                          ? 'Rp 0 (Gratis Member)'
                          : `Rp ${Number(statusResi.order.total_nominal || 0).toLocaleString('id-ID')}`}
                      </strong>
                    </p>
                    <p>
                      Status Cucian:{' '}
                      <strong
                        className={
                          statusResi.order.status === 'Dibatalkan'
                            ? 'text-red-600'
                            : 'text-sky-700'
                        }
                      >
                        {statusResi.order.status}
                      </strong>
                    </p>
                    <p>
                      Pembayaran: <strong>{statusResi.order.payment_status}</strong> (
                      {statusResi.order.payment_method || 'Cash (Tunai)'})
                    </p>
                    {statusResi.order.notes && (
                      <p className="text-[11px] text-slate-600 pt-1">
                        Catatan: {statusResi.order.notes}
                      </p>
                    )}

                    {statusResi.order.has_payment_proof && (
                      <p className="text-[11px] font-semibold text-green-700 pt-1">
                        ✓ Bukti transfer sudah terunggah (menunggu/dalam verifikasi kasir).
                      </p>
                    )}

                    {lateProofMessage && (
                      <p className="text-[11px] font-bold text-green-700 pt-1">
                        {lateProofMessage}
                      </p>
                    )}

                    {statusResi.order.payment_status === 'Belum Lunas' &&
                      !statusResi.order.is_member_free &&
                      statusResi.order.status !== 'Dibatalkan' && (
                        <form
                          onSubmit={handleLateProofUpload}
                          className="mt-3 pt-3 border-t border-sky-200 space-y-2"
                        >
                          <p className="font-bold text-sky-900 text-[11px]">
                            💳{' '}
                            {statusResi.order.has_payment_proof
                              ? 'Perbarui Bukti Transfer'
                              : 'Upload Bukti Transfer Susulan'}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {OUTLET_CONFIG.bankAccounts.join(' | ')}
                          </p>
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.pdf"
                            onChange={(e) => {
                              const file = e.target.files?.[0] || null;
                              if (file && file.size > 2 * 1024 * 1024) {
                                alert('Ukuran file maksimal 2MB.');
                                e.target.value = '';
                                setLateProofFile(null);
                                return;
                              }
                              setLateProofFile(file);
                            }}
                            className="w-full text-[11px] text-slate-600 file:mr-2 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:bg-sky-600 file:text-white file:font-bold"
                            required
                          />
                          <button
                            type="submit"
                            disabled={isUploadingLateProof || !lateProofFile}
                            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-400 text-white py-2 rounded-lg text-[11px] font-bold transition"
                          >
                            {isUploadingLateProof
                              ? 'Mengunggah...'
                              : 'Kirim Bukti Transfer'}
                          </button>
                        </form>
                      )}
                  </>
                ) : (
                  <p>{statusResi.message}</p>
                )}
              </div>
            )}
          </div>

          {/* JAMINAN LAYANAN & KRITIK / SARAN ANONIM */}
          <div className="bg-white p-6 rounded-3xl shadow-md border border-amber-100 space-y-4 flex-1 min-h-0 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 bg-amber-50 rounded-2xl flex items-center justify-center text-xl shrink-0">
                  ⭐
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-800">
                    Jaminan Layanan &amp; Masukan
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Kualitas terjaga &amp; kotak kritik/saran langsung ke Owner.
                  </p>
                </div>
              </div>

              <ul className="space-y-1.5 text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-2xl p-3.5">
                <li className="flex items-center gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span>Pakaian tidak dicampur dengan pelanggan lain</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span>Setrika uap rapi &amp; pewangi tahan lama</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span>Estimasi pengerjaan tepat waktu &amp; transparan</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-emerald-600 font-bold">✓</span>
                  <span>Lacak progres cucian real-time lewat resi</span>
                </li>
              </ul>
            </div>

            {feedbackSubmitted ? (
              <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl text-center space-y-2">
                <p className="text-sm font-extrabold text-emerald-800">
                  ✅ Masukan Terkirim ke Owner!
                </p>
                <p className="text-xs text-emerald-700">
                  Terima kasih sudah membantu ZR Laundry menjadi lebih baik.
                </p>
                <button
                  type="button"
                  onClick={() => setFeedbackSubmitted(false)}
                  className="text-xs font-bold text-sky-700 underline"
                >
                  Kirim Kritik / Saran Lain
                </button>
              </div>
            ) : (
              <form onSubmit={handleFeedbackSubmit} className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700">
                    💬 Kirim Kritik &amp; Saran
                  </label>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setFeedbackRating(star)}
                        className={`text-base leading-none transition ${
                          star <= feedbackRating
                            ? 'text-amber-400 scale-105'
                            : 'text-slate-300'
                        }`}
                        title={`Rating ${star} bintang`}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  value={feedbackName}
                  onChange={(e) => setFeedbackName(e.target.value)}
                  placeholder="Nama (kosongkan untuk Anonim)"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:border-amber-400 focus:bg-white transition"
                />

                <textarea
                  rows={3}
                  value={feedbackMessage}
                  onChange={(e) => setFeedbackMessage(e.target.value)}
                  placeholder="Tulis kritik, saran, atau ulasan layanan kami..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 outline-none focus:border-amber-400 focus:bg-white transition resize-none"
                  required
                />

                <button
                  type="submit"
                  disabled={isSendingFeedback}
                  className="w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:opacity-95 disabled:opacity-60 text-white py-3 rounded-xl font-extrabold text-xs shadow-sm transition"
                >
                  {isSendingFeedback
                    ? 'Mengirim...'
                    : '📩 Kirim Kritik & Saran (Anonim OK)'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}