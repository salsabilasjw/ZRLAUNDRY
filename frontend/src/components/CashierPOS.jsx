import React, { useEffect, useState } from 'react';
import ReceiptModal from './ReceiptModal';
import { cashierApi } from '../services/api';

const PAYMENT_METHODS = ['Cash (Tunai)', 'Transfer Bank'];

const ORDER_STATUSES = [
  'Menjemput',
  'Pending',
  'Sedang Proses',
  'Selesai',
  'Diantar',
];

const getToday = () => {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
  }).format(new Date());
};

const formatRupiah = (value) => {
  return `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
};

const getOrderDate = (value) => {
  if (!value) return '';

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value));
};

const getOrderTime = (value) => {
  if (!value) return '';

  return new Date(value).toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatOrder = (item) => {
  const rawDate = getOrderDate(item.order_date || item.created_at);
  const time = getOrderTime(item.created_at);

  return {
    id: item.receipt_code,
    date: `${rawDate} ${time} (${item.source || 'Online'})`,
    rawDate,
    name: item.customer_name,
    phone: item.customer_phone || '-',
    service: item.service_name,
    qty: `Qty: ${item.qty}`,
    totalNominal: Number(item.total_nominal || 0),
    total: formatRupiah(item.total_nominal),
    status: item.status,
    paymentStatus: item.payment_status,
    paymentMethod: item.payment_method,
    paymentProof: item.payment_proof_url,
  };
};

const getPeriodDates = (dateString, period) => {
  const [year, month, day] = dateString.split('-').map(Number);

  if (period === 'harian') {
    return {
      start: dateString,
      end: dateString,
    };
  }

  if (period === 'bulanan') {
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();

    return {
      start: `${year}-${String(month).padStart(2, '0')}-01`,
      end: `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    };
  }

  const target = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = target.getUTCDay();
  const difference = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  target.setUTCDate(target.getUTCDate() + difference);

  const start = target.toISOString().slice(0, 10);

  target.setUTCDate(target.getUTCDate() + 6);

  const end = target.toISOString().slice(0, 10);

  return { start, end };
};

const isDateInPeriod = (date, referenceDate, period) => {
  if (!date || !referenceDate) return false;

  const { start, end } = getPeriodDates(referenceDate, period);

  return date >= start && date <= end;
};

export default function CashierPOS() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [activeTab, setActiveTab] = useState('antrian');
  const [receiptData, setReceiptData] = useState(null);

  const [selectedDate, setSelectedDate] = useState(getToday());
  const [periodePendapatan, setPeriodePendapatan] = useState('harian');
  const [periodePelanggan, setPeriodePelanggan] = useState('harian');

  const [summary, setSummary] = useState({
    dailyRevenue: 0,
    totalCash: 0,
    totalTransfer: 0,
    activeOrdersCount: 0,
    completedOrdersCount: 0,
  });

  const [orders, setOrders] = useState([]);
  const [services, setServices] = useState([]);
  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(false);

  const [walkinName, setWalkinName] = useState('');
  const [walkinPhone, setWalkinPhone] = useState('');
  const [walkinService, setWalkinService] = useState('');
  const [walkinQty, setWalkinQty] = useState('');
  const [walkinPaymentMethod, setWalkinPaymentMethod] = useState('Cash (Tunai)');
  const [walkinPaymentProof, setWalkinPaymentProof] = useState(null);

  const [searchOrder, setSearchOrder] = useState('');

  // ==================== DASHBOARD ====================

  const loadDashboard = async () => {
    setIsLoading(true);
    setErrorMessage('');

    try {
      const [ordersResult, servicesResult, summaryResult] = await Promise.all([
        cashierApi.getOrders({ page: 1, limit: 100 }),
        cashierApi.getServices(),
        cashierApi.getSummary({
          period: periodePendapatan,
          date: selectedDate,
        }),
      ]);

      const formattedOrders = (ordersResult.data || []).map(formatOrder);

      setOrders(formattedOrders);
      setServices(servicesResult.data || []);
      setSummary(summaryResult.data || {});
    } catch (error) {
      setErrorMessage(error.message || 'Gagal mengambil data dashboard.');
    } finally {
      setIsLoading(false);
    }
  };

  // ==================== MEMBER ====================

  const loadMembers = async () => {
    setMembersLoading(true);

    try {
      const result = await cashierApi.getMembers();
      setMembers(result.data || []);
    } catch (error) {
      alert(error.message || 'Gagal mengambil data member.');
    } finally {
      setMembersLoading(false);
    }
  };

  const handleMemberProof = async (id) => {
    try {
      const result = await cashierApi.getMemberPaymentProof(id);

      if (result.data?.proofUrl) {
        window.open(
          result.data.proofUrl,
          '_blank',
          'noopener,noreferrer'
        );
      } else {
        alert('Bukti transfer tidak tersedia.');
      }
    } catch (error) {
      alert(error.message || 'Gagal membuka bukti transfer member.');
    }
  };

  const handleVerifyMemberPayment = async (member) => {
    if (!window.confirm(`Verifikasi pembayaran member ${member.name}?`)) {
      return;
    }

    try {
      await cashierApi.updateMember(member.id, {
        paymentStatus: 'Lunas',
      });

      await loadMembers();
      alert('Pembayaran member berhasil diverifikasi.');
    } catch (error) {
      alert(error.message || 'Gagal memverifikasi pembayaran member.');
    }
  };

  const handleActivateMember = async (member) => {
    if (member.payment_status !== 'Lunas') {
      alert('Member belum melunasi pembayaran.');
      return;
    }

    if (member.status === 'active') {
      alert('Member ini sudah aktif.');
      return;
    }

    if (!window.confirm(`Aktifkan member ${member.name}?`)) return;

    try {
      await cashierApi.updateMember(member.id, {
        status: 'active',
        paymentStatus: 'Lunas',
      });

      await loadMembers();
      alert('Member berhasil diaktifkan selama 30 hari.');
    } catch (error) {
      alert(error.message || 'Gagal mengaktifkan member.');
    }
  };

  const handleDeleteMember = async (member) => {
    if (!window.confirm(`Hapus member ${member.name}?`)) return;

    try {
      await cashierApi.deleteMember(member.id);
      await loadMembers();
      alert('Member berhasil dihapus.');
    } catch (error) {
      alert(error.message || 'Gagal menghapus member.');
    }
  };

  // ==================== SESSION ====================

  useEffect(() => {
    let isMounted = true;

    const checkSession = async () => {
      try {
        if (!localStorage.getItem('zrl_cashier_token')) {
          return;
        }

        await cashierApi.getProfile();

        if (isMounted) {
          setIsLoggedIn(true);
        }
      } catch {
        cashierApi.logout();
      } finally {
        if (isMounted) {
          setIsCheckingSession(false);
        }
      }
    };

    checkSession();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (isLoggedIn) {
      loadDashboard();
    }
  }, [isLoggedIn, periodePendapatan, selectedDate]);

  useEffect(() => {
    if (isLoggedIn && activeTab === 'member') {
      loadMembers();
    }
  }, [isLoggedIn, activeTab]);

  // ==================== LOGIN ====================

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setIsLoading(true);

    try {
      await cashierApi.login(email, password);
      await cashierApi.getProfile();

      setIsLoggedIn(true);
      setPassword('');
    } catch (error) {
      setErrorMessage(error.message || 'Login gagal. Periksa email dan password.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = () => {
    cashierApi.logout();

    setIsLoggedIn(false);
    setEmail('');
    setPassword('');
    setOrders([]);
    setServices([]);
    setMembers([]);
    setActiveTab('antrian');
    setReceiptData(null);
  };

  // ==================== PESANAN ====================

  const refreshOrders = async () => {
    try {
      const result = await cashierApi.getOrders({
        page: 1,
        limit: 100,
      });

      setOrders((result.data || []).map(formatOrder));
    } catch (error) {
      setErrorMessage(error.message);
    }
  };

  const updateOrder = async (id, data) => {
    try {
      await cashierApi.updateOrder(id, data);
      await refreshOrders();

      const summaryResult = await cashierApi.getSummary({
        period: periodePendapatan,
        date: selectedDate,
      });

      setSummary(summaryResult.data || {});
    } catch (error) {
      alert(error.message || 'Gagal memperbarui pesanan.');
    }
  };

  const handleStatusChange = (id, newStatus) => {
    updateOrder(id, { status: newStatus });
  };

  const handlePaymentStatusChange = (id, newPaymentStatus) => {
    updateOrder(id, { paymentStatus: newPaymentStatus });
  };

  const handlePaymentMethodChange = (id, newMethod) => {
    updateOrder(id, { paymentMethod: newMethod });
  };

  const handleShowProof = async (id) => {
    try {
      const result = await cashierApi.getPaymentProof(id);

      if (result.signedUrl) {
        window.open(result.signedUrl, '_blank', 'noopener,noreferrer');
      } else {
        alert('Bukti pembayaran tidak tersedia.');
      }
    } catch (error) {
      alert(error.message || 'Gagal membuka bukti pembayaran.');
    }
  };

  // ==================== WALK-IN ====================

  const selectedService = services.find(
    (service) => service.id === walkinService
  );

  const getServiceLabel = (service) => {
    if (!service) return '';

    const price = Number(service.price || 0).toLocaleString('id-ID');

    return `${service.title} - Rp ${price}/${service.unit}`;
  };

  const handleWalkinSubmit = async (e) => {
    e.preventDefault();

    if (!walkinName.trim() || !walkinQty || !selectedService) {
      alert('Mohon lengkapi nama, layanan, dan jumlah pesanan.');
      return;
    }

    const numericQty = Number(walkinQty);

    if (!Number.isFinite(numericQty) || numericQty <= 0) {
      alert('Jumlah pesanan harus lebih dari 0.');
      return;
    }

    if (
      walkinPaymentMethod === 'Transfer Bank' &&
      !walkinPaymentProof
    ) {
      alert('Bukti transfer wajib diunggah.');
      return;
    }

    try {
      setIsLoading(true);

      let orderData;

      if (walkinPaymentMethod === 'Transfer Bank') {
        const formData = new FormData();

        formData.append('customerName', walkinName);
        formData.append('customerPhone', walkinPhone || '-');
        formData.append('service', getServiceLabel(selectedService));
        formData.append('qty', numericQty);
        formData.append('paymentMethod', walkinPaymentMethod);
        formData.append('orderDate', selectedDate);
        formData.append('paymentProof', walkinPaymentProof);

        orderData = formData;
      } else {
        orderData = {
          customerName: walkinName,
          customerPhone: walkinPhone || '-',
          service: getServiceLabel(selectedService),
          qty: numericQty,
          paymentMethod: walkinPaymentMethod,
          orderDate: selectedDate,
        };
      }

      const result = await cashierApi.createWalkinOrder(orderData);

      const createdOrder = formatOrder(result.data);

      setOrders((previous) => [createdOrder, ...previous]);

      setReceiptData({
        orderId: createdOrder.id,
        tanggal: createdOrder.date,
        nama: createdOrder.name,
        noHp: createdOrder.phone,
        layanan: createdOrder.service,
        berat: numericQty,
        metode: createdOrder.paymentMethod,
        total: createdOrder.totalNominal,
      });

      setWalkinName('');
      setWalkinPhone('');
      setWalkinQty('');
      setWalkinPaymentProof(null);

      const fileInput = document.getElementById('walkinPaymentProof');

      if (fileInput) {
        fileInput.value = '';
      }

      const summaryResult = await cashierApi.getSummary({
        period: periodePendapatan,
        date: selectedDate,
      });

      setSummary(summaryResult.data || {});

      if (walkinPaymentMethod === 'Transfer Bank') {
        alert(
          'Pesanan berhasil disimpan. Pembayaran berstatus Belum Lunas sampai diverifikasi kasir.'
        );
      } else {
        alert('Pesanan walk-in berhasil disimpan.');
      }
    } catch (error) {
      alert(error.message || 'Gagal menyimpan pesanan.');
    } finally {
      setIsLoading(false);
    }
  };

  // ==================== FILTER DASHBOARD ====================

  const filteredPelanggan = orders.filter((order) =>
    isDateInPeriod(order.rawDate, selectedDate, periodePelanggan)
  );

  const filteredOrders = orders.filter((order) =>
    order.id.toLowerCase().includes(searchOrder.trim().toLowerCase())
  );

  const nominalPendapatanAktif = Number(summary.dailyRevenue || 0);
  const totalCash = Number(summary.totalCash || 0);
  const totalTransfer = Number(summary.totalTransfer || 0);

  const pesananAktifCount = Number(summary.activeOrdersCount || 0);
  const pesananSelesaiCount = Number(summary.completedOrdersCount || 0);

  // ==================== LOGIN SCREEN ====================

  if (isCheckingSession) {
    return (
      <div className="bg-white p-6 rounded-3xl shadow-sm border max-w-sm mx-auto text-center my-8">
        <p className="text-sm font-semibold text-slate-600">
          Memeriksa sesi kasir...
        </p>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="bg-white p-6 rounded-3xl shadow-sm border max-w-sm mx-auto text-center space-y-5 my-8">
        <div className="bg-blue-50 w-14 h-14 rounded-2xl mx-auto flex items-center justify-center text-xl">
          🔒
        </div>

        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">
            Area Terproteksi Kasir
          </h2>
          <p className="text-xs text-slate-500">
            Login menggunakan akun kasir untuk mengelola pesanan dan laporan keuangan.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-3">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email kasir"
            className="w-full p-2.5 bg-slate-50 border rounded-xl text-xs focus:outline-none focus:border-blue-500"
            required
          />

          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full p-2.5 bg-slate-50 border rounded-xl text-xs focus:outline-none focus:border-blue-500"
            required
          />

          {errorMessage && (
            <p className="text-xs text-red-600">{errorMessage}</p>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white p-2.5 rounded-xl font-bold text-xs shadow-md transition"
          >
            {isLoading ? 'Memproses...' : 'Login Dashboard Kasir'}
          </button>
        </form>
      </div>
    );
  }

  // ==================== DASHBOARD ====================

  return (
    <div className="space-y-4 pb-6">

      {errorMessage && (
        <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs">
          {errorMessage}
        </div>
      )}

      {/* STATISTIK UTAMA */}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">

        {/* Pendapatan */}

        <div className="bg-white p-4 rounded-3xl shadow-sm border border-slate-200 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <p className="text-xs font-bold text-slate-600">
                📊 Pendapatan
              </p>

              <select
                value={periodePendapatan}
                onChange={(e) => setPeriodePendapatan(e.target.value)}
                className="bg-slate-100 text-slate-700 text-xs font-semibold px-3 py-1 rounded-xl border border-slate-200"
              >
                <option value="harian">Harian</option>
                <option value="mingguan">Mingguan</option>
                <option value="bulanan">Bulanan</option>
              </select>
            </div>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full bg-slate-100 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <h3 className="text-2xl font-extrabold text-slate-900">
              {formatRupiah(nominalPendapatanAktif)}
            </h3>

            <div className="mt-2 pt-2 border-t border-slate-100 grid grid-cols-2 gap-1.5 text-[10px]">
              <div className="bg-emerald-50 p-1.5 rounded-xl border border-emerald-100">
                <span className="text-emerald-700 font-semibold block">
                  💵 Cash
                </span>
                <span className="font-extrabold text-emerald-800 text-xs">
                  {formatRupiah(totalCash)}
                </span>
              </div>

              <div className="bg-blue-50 p-1.5 rounded-xl border border-blue-100">
                <span className="text-blue-700 font-semibold block">
                  🏦 Transfer
                </span>
                <span className="font-extrabold text-blue-800 text-xs">
                  {formatRupiah(totalTransfer)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Pelanggan */}

        <div className="bg-white p-4 rounded-3xl shadow-sm border border-slate-200 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <p className="text-xs font-bold text-slate-600">
                👥 Total Pelanggan
              </p>

              <select
                value={periodePelanggan}
                onChange={(e) => setPeriodePelanggan(e.target.value)}
                className="bg-slate-100 text-slate-700 text-xs font-semibold px-3 py-1 rounded-xl border border-slate-200"
              >
                <option value="harian">Harian</option>
                <option value="mingguan">Mingguan</option>
                <option value="bulanan">Bulanan</option>
              </select>
            </div>

            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full bg-slate-100 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <h3 className="text-2xl font-extrabold text-slate-900 mb-1">
              {filteredPelanggan.length} Pesanan
            </h3>

            <div className="max-h-20 overflow-y-auto text-[10px] text-slate-600 space-y-1.5 pr-1 border-t pt-1.5 mt-1">
              {filteredPelanggan.length > 0 ? (
                filteredPelanggan.map((customer) => (
                  <div
                    key={customer.id}
                    className="bg-slate-50 p-1.5 rounded-lg flex justify-between items-center border border-slate-100"
                  >
                    <span className="font-semibold truncate max-w-[100px] text-slate-800">
                      {customer.name}
                    </span>

                    <span className="text-[9px] text-slate-400">
                      {customer.rawDate}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-slate-400 italic text-[10px]">
                  Kosong di periode ini.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Pesanan Aktif */}

        <div className="bg-white p-4 rounded-3xl shadow-sm border border-slate-200 flex flex-col justify-between h-full min-h-[160px]">
          <div className="flex justify-between items-center">
            <p className="text-xs font-bold text-slate-600">
              Pesanan Aktif
            </p>

            <div className="bg-blue-50 p-2 rounded-2xl text-blue-600 text-base">
              🔄
            </div>
          </div>

          <div className="my-auto py-2">
            <h3 className="text-3xl font-extrabold text-blue-600">
              {pesananAktifCount}
            </h3>
            <p className="text-[11px] font-medium text-slate-500 mt-1">
              Sedang dalam proses pencucian
            </p>
          </div>
        </div>

        {/* Pesanan Selesai */}

        <div className="bg-white p-4 rounded-3xl shadow-sm border border-slate-200 flex flex-col justify-between h-full min-h-[160px]">
          <div className="flex justify-between items-center">
            <p className="text-xs font-bold text-slate-600">
              Pesanan Selesai
            </p>

            <div className="bg-emerald-50 p-2 rounded-2xl text-emerald-600 text-base">
              ✅
            </div>
          </div>

          <div className="my-auto py-2">
            <h3 className="text-3xl font-extrabold text-emerald-600">
              {pesananSelesaiCount}
            </h3>
            <p className="text-[11px] font-medium text-slate-500 mt-1">
              Siap diambil / diantar ke pelanggan
            </p>
          </div>
        </div>
      </div>

      {/* TAB NAVIGASI */}

      <div className="bg-white p-3.5 rounded-3xl shadow-sm border border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => setActiveTab('antrian')}
            className={`flex-1 sm:flex-none px-4 py-2 rounded-2xl text-xs font-bold transition ${
              activeTab === 'antrian'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            📋 Antrian Pesanan
          </button>

          <button
            onClick={() => setActiveTab('walkin')}
            className={`flex-1 sm:flex-none px-4 py-2 rounded-2xl text-xs font-bold transition ${
              activeTab === 'walkin'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            ➕ Kasir Langsung
          </button>

          <button
            onClick={() => setActiveTab('member')}
            className={`flex-1 sm:flex-none px-4 py-2 rounded-2xl text-xs font-bold transition ${
              activeTab === 'member'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            👥 Verifikasi Member
          </button>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
          <button
            onClick={activeTab === 'member' ? loadMembers : loadDashboard}
            disabled={isLoading || membersLoading}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-1.5 rounded-xl text-xs font-bold"
          >
            ↻ Refresh
          </button>

          <button
            onClick={handleLogout}
            className="w-full sm:w-auto bg-red-50 hover:bg-red-100 text-red-600 px-3.5 py-1.5 rounded-xl text-xs font-bold border border-red-100"
          >
            Lock 🔒
          </button>
        </div>
      </div>

      {/* TAB ANTRIAN PESANAN */}

      {activeTab === 'antrian' && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                Daftar Antrian Pesanan
              </h3>

              <p className="text-xs text-slate-500 mt-1">
                {filteredOrders.length} dari {orders.length} pesanan
              </p>
            </div>

            <input
              type="text"
              value={searchOrder}
              onChange={(e) => setSearchOrder(e.target.value)}
              placeholder="Cari nomor resi, contoh: ZRL-3990"
              className="w-full sm:w-80 px-4 py-2.5 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {isLoading ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Mengambil data pesanan...
            </p>
          ) : orders.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Belum ada pesanan.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[750px]">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                    <th className="p-3.5">Resi & Waktu</th>
                    <th className="p-3.5">Pelanggan</th>
                    <th className="p-3.5">Layanan & Qty</th>
                    <th className="p-3.5">Total Biaya</th>
                    <th className="p-3.5">Status Cucian</th>
                    <th className="p-3.5">Pembayaran</th>
                    <th className="p-3.5 text-center">Aksi Kasir</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.map((order) => (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-50/50 transition"
                    >
                      <td className="p-3.5 align-top">
                        <p className="font-bold text-blue-600">
                          {order.id}
                        </p>
                        <p className="text-[10px] text-slate-400">
                          {order.date}
                        </p>
                      </td>

                      <td className="p-3.5 align-top">
                        <p className="font-bold text-slate-900">
                          {order.name}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {order.phone}
                        </p>
                      </td>

                      <td className="p-3.5 align-top">
                        <p className="font-semibold text-slate-800">
                          {order.service}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {order.qty}
                        </p>
                      </td>

                      <td className="p-3.5 align-top font-bold text-slate-900">
                        {order.total}
                      </td>

                      <td className="p-3.5 align-top">
                        <select
                          value={order.status}
                          onChange={(e) =>
                            handleStatusChange(order.id, e.target.value)
                          }
                          className={`font-bold px-2.5 py-1 rounded-xl text-xs border focus:outline-none ${
                            order.status === 'Selesai'
                              ? 'bg-green-50 text-green-700 border-green-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {ORDER_STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {status === 'Pending' ? 'Menunggu' : status}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="p-3.5 align-top space-y-1">
                        <select
                          value={order.paymentStatus}
                          onChange={(e) =>
                            handlePaymentStatusChange(order.id, e.target.value)
                          }
                          className={`w-full font-bold px-2.5 py-1 rounded-xl text-xs border focus:outline-none ${
                            order.paymentStatus === 'Lunas'
                              ? 'bg-green-50 text-green-700 border-green-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                          }`}
                        >
                          <option value="Lunas">Lunas</option>
                          <option value="Belum Lunas">Belum Lunas</option>
                        </select>

                        <select
                          value={order.paymentMethod}
                          onChange={(e) =>
                            handlePaymentMethodChange(order.id, e.target.value)
                          }
                          className="w-full bg-slate-50 border border-slate-200 text-slate-700 font-semibold px-2 py-0.5 rounded-lg text-[10px]"
                        >
                          {PAYMENT_METHODS.map((method) => (
                            <option key={method} value={method}>
                              {method}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="p-3.5 align-top text-center space-y-1">
                        <button
                          onClick={() => {
                            setReceiptData({
                              orderId: order.id,
                              tanggal: order.date,
                              nama: order.name,
                              noHp: order.phone,
                              layanan: order.service,
                              berat: order.qty.replace('Qty: ', ''),
                              metode: order.paymentMethod,
                              total: order.totalNominal,
                            });
                          }}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1 rounded-xl font-bold text-xs transition inline-flex items-center gap-1 shadow-sm"
                        >
                          🖨️ Struk
                        </button>

                        {order.paymentProof && (
                          <button
                            onClick={() => handleShowProof(order.id)}
                            className="block mx-auto bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-1 rounded-xl font-bold text-[10px]"
                          >
                            📄 Bukti Transfer
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}

                  {filteredOrders.length === 0 && (
                    <tr>
                      <td
                        colSpan="7"
                        className="p-6 text-center text-xs text-slate-500"
                      >
                        Pesanan dengan nomor resi tersebut tidak ditemukan.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB KASIR LANGSUNG */}

      {activeTab === 'walkin' && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-800">
              ➕ Buat Pesanan Langsung
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Input pesanan pelanggan yang datang langsung ke laundry.
            </p>
          </div>

          <form
            onSubmit={handleWalkinSubmit}
            className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4"
          >
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Nama Pelanggan
              </label>
              <input
                type="text"
                value={walkinName}
                onChange={(e) => setWalkinName(e.target.value)}
                placeholder="Masukkan nama pelanggan"
                className="w-full border border-slate-200 rounded-xl p-3 text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Nomor HP
              </label>
              <input
                type="tel"
                value={walkinPhone}
                onChange={(e) => setWalkinPhone(e.target.value)}
                placeholder="Masukkan nomor HP"
                className="w-full border border-slate-200 rounded-xl p-3 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Pilih Layanan
              </label>
              <select
                value={walkinService}
                onChange={(e) => setWalkinService(e.target.value)}
                className="w-full border border-slate-200 rounded-xl p-3 text-xs"
                required
              >
                <option value="">Pilih layanan laundry</option>
                {services.map((service) => (
                  <option key={service.id} value={service.id}>
                    {getServiceLabel(service)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Jumlah / Berat
              </label>
              <input
                type="number"
                min="0.1"
                step="0.1"
                value={walkinQty}
                onChange={(e) => setWalkinQty(e.target.value)}
                placeholder="Contoh: 2"
                className="w-full border border-slate-200 rounded-xl p-3 text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Metode Pembayaran
              </label>
              <select
                value={walkinPaymentMethod}
                onChange={(e) => {
                  setWalkinPaymentMethod(e.target.value);
                  setWalkinPaymentProof(null);

                  const fileInput = document.getElementById('walkinPaymentProof');

                  if (fileInput) {
                    fileInput.value = '';
                  }
                }}
                className="w-full border border-slate-200 rounded-xl p-3 text-xs"
              >
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>

            {walkinPaymentMethod === 'Transfer Bank' && (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Bukti Transfer
                </label>

                <input
                  id="walkinPaymentProof"
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;

                    if (file && file.size > 2 * 1024 * 1024) {
                      alert('Ukuran file maksimal 2 MB.');
                      e.target.value = '';
                      setWalkinPaymentProof(null);
                      return;
                    }

                    setWalkinPaymentProof(file);
                  }}
                  className="w-full border border-slate-200 rounded-xl p-3 text-xs"
                  required
                />

                <p className="text-[10px] text-slate-500 mt-1">
                  Format JPG, JPEG, PNG, atau PDF. Maksimal 2 MB.
                </p>

                {walkinPaymentProof && (
                  <p className="text-xs text-green-700 mt-2">
                    File dipilih: {walkinPaymentProof.name}
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Tanggal Pesanan
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full border border-slate-200 rounded-xl p-3 text-xs"
                required
              />
            </div>

            {selectedService && walkinQty && Number(walkinQty) > 0 && (
              <div className="sm:col-span-2 bg-blue-50 border border-blue-100 rounded-xl p-3">
                <p className="text-xs text-blue-700 font-semibold">
                  Layanan: {selectedService.title}
                </p>
                <p className="text-xs text-blue-700 mt-1">
                  Harga satuan: {formatRupiah(selectedService.price)}
                </p>
                <p className="text-sm font-extrabold text-blue-800 mt-2">
                  Estimasi total:{' '}
                  {formatRupiah(
                    Number(selectedService.price) * Number(walkinQty)
                  )}
                </p>
              </div>
            )}

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={isLoading}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white px-5 py-3 rounded-xl text-xs font-bold"
              >
                {isLoading ? 'Menyimpan...' : 'Simpan Pesanan & Cetak Struk'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB VERIFIKASI MEMBER */}

      {activeTab === 'member' && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-800">
              👥 Verifikasi Member
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Periksa pembayaran dan kelola status keanggotaan pelanggan.
            </p>
          </div>

          {membersLoading ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Mengambil data member...
            </p>
          ) : members.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Belum ada data member.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[850px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold">
                    <th className="p-3">Kode Member</th>
                    <th className="p-3">Pelanggan</th>
                    <th className="p-3">Biaya</th>
                    <th className="p-3">Pembayaran</th>
                    <th className="p-3">Status Member</th>
                    <th className="p-3">Masa Aktif</th>
                    <th className="p-3 text-center">Aksi</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {members.map((member) => (
                    <tr key={member.id} className="hover:bg-slate-50">
                      <td className="p-3 align-top font-bold text-blue-600">
                        {member.member_code}
                      </td>

                      <td className="p-3 align-top">
                        <p className="font-bold text-slate-800">
                          {member.name}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {member.phone}
                        </p>
                      </td>

                      <td className="p-3 align-top font-bold">
                        {formatRupiah(member.price_nominal)}
                      </td>

                      <td className="p-3 align-top">
                        <p className={`font-bold ${
                          member.payment_status === 'Lunas'
                            ? 'text-green-600'
                            : 'text-red-600'
                        }`}>
                          {member.payment_status}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {member.payment_method}
                        </p>
                        {member.payment_proof_url && (
                          <button
                            onClick={() => handleMemberProof(member.id)}
                            className="mt-1 text-blue-600 hover:underline font-semibold"
                          >
                            Lihat bukti transfer
                          </button>
                        )}
                      </td>

                      <td className="p-3 align-top">
                        <span className={`inline-block px-2 py-1 rounded-lg font-bold ${
                          member.status === 'active'
                            ? 'bg-green-50 text-green-700'
                            : member.status === 'expired'
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-yellow-50 text-yellow-700'
                        }`}>
                          {member.status}
                        </span>
                      </td>

                      <td className="p-3 align-top text-slate-600">
                        <p>
                          Mulai:{' '}
                          {member.started_at
                            ? new Date(member.started_at).toLocaleDateString(
                                'id-ID',
                                { timeZone: 'Asia/Jakarta' }
                              )
                            : '-'}
                        </p>
                        <p className="mt-1">
                          Berakhir:{' '}
                          {member.expires_at
                            ? new Date(member.expires_at).toLocaleDateString(
                                'id-ID',
                                { timeZone: 'Asia/Jakarta' }
                              )
                            : '-'}
                        </p>
                      </td>

                      <td className="p-3 align-top text-center space-y-2">
                        {member.payment_status !== 'Lunas' && (
                          <button
                            onClick={() => handleVerifyMemberPayment(member)}
                            className="block w-full bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-2 rounded-lg font-bold"
                          >
                            Verifikasi Pembayaran
                          </button>
                        )}

                        {member.payment_status === 'Lunas' &&
                          member.status !== 'active' && (
                            <button
                              onClick={() => handleActivateMember(member)}
                              className="block w-full bg-green-50 hover:bg-green-100 text-green-700 px-3 py-2 rounded-lg font-bold"
                            >
                              Aktifkan Member
                            </button>
                          )}

                        <button
                          onClick={() => handleDeleteMember(member)}
                          className="block w-full bg-red-50 hover:bg-red-100 text-red-600 px-3 py-2 rounded-lg font-bold"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ReceiptModal
        receiptData={receiptData}
        onClose={() => setReceiptData(null)}
      />

    </div>
  );
}