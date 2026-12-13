import { useCallback, useEffect, useRef, useState } from 'react';
import ReceiptModal from './ReceiptModal';
import { cashierApi, publicApi } from '../services/api';
import zrLogo from '../assets/zr-logo.png';

const getWibGreeting = () => {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hour12: false,
    }).format(new Date())
  );
  if (hour >= 4 && hour < 11) return 'Pagi';
  if (hour >= 11 && hour < 15) return 'Siang';
  if (hour >= 15 && hour < 18) return 'Sore';
  return 'Malam';
};

const buildOrdersParams = (page, search, status) => {
  const params = { page, limit: 25 };
  if (search?.trim()) params.search = search.trim();
  if (status && status !== 'Semua') params.status = status;
  return params;
};

const PAYMENT_METHODS = ['Cash (Tunai)', 'Transfer Bank'];

const ORDER_STATUSES = [
  'Menjemput',
  'Pending',
  'Sedang Proses',
  'Selesai',
  'Diantar',
  'Dibatalkan',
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
    rawQty: Number(item.qty || 1),
    unitPrice: Number(item.unit_price || 0),
    isMemberFree: Boolean(item.is_member_free),
    totalNominal: Number(item.total_nominal || 0),
    total: formatRupiah(item.total_nominal),
    status: item.status,
    paymentStatus: item.payment_status,
    paymentMethod: item.payment_method,
    paymentProof: item.payment_proof_url,
    notes: item.notes || '',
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

export default function CashierPOS({ onBackToHome }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [staffProfile, setStaffProfile] = useState(null);

  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [newStaffUsername, setNewStaffUsername] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [newStaffPhone, setNewStaffPhone] = useState('');
  const [newStaffRole, setNewStaffRole] = useState('cashier');
  const [editingPasswordStaffId, setEditingPasswordStaffId] = useState(null);
  const [editingStaffNewPassword, setEditingStaffNewPassword] = useState('');

  const [feedbacks, setFeedbacks] = useState([]);
  const [feedbacksLoading, setFeedbacksLoading] = useState(false);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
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
  const [customerSummary, setCustomerSummary] = useState({
    periodOrdersCount: 0,
    recentCustomers: [],
  });
  const searchInitializedRef = useRef(false);
  const searchOrderRef = useRef('');

  const [orders, setOrders] = useState([]);
  const [services, setServices] = useState([]);
  const [members, setMembers] = useState([]);
  const [membersLoading, setMembersLoading] = useState(false);

  const [walkinName, setWalkinName] = useState('');
  const [walkinPhone, setWalkinPhone] = useState('');
  const [walkinMemberInfo, setWalkinMemberInfo] = useState(null);
  const [walkinService, setWalkinService] = useState('');
  const [walkinQty, setWalkinQty] = useState('');
  const [walkinNotes, setWalkinNotes] = useState('');
  const [walkinPaymentMethod, setWalkinPaymentMethod] = useState('Cash (Tunai)');
  const [walkinPaymentProof, setWalkinPaymentProof] = useState(null);

  const [searchOrder, setSearchOrder] = useState('');
  const [statusFilter, setStatusFilter] = useState('Semua');
  const [orderPage, setOrderPage] = useState(1);
  const [orderPagination, setOrderPagination] = useState({
    currentPage: 1,
    limit: 25,
    totalData: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  });
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [editingWeightId, setEditingWeightId] = useState(null);
  const [editingWeightValue, setEditingWeightValue] = useState('');

  const [servicesLoading, setServicesLoading] = useState(false);
  const [newServiceTitle, setNewServiceTitle] = useState('');
  const [newServiceCategory, setNewServiceCategory] = useState('Reguler');
  const [newServiceUnit, setNewServiceUnit] = useState('/ kg');
  const [newServicePrice, setNewServicePrice] = useState('');
  const [newServiceDesc, setNewServiceDesc] = useState('');
  const [newServiceMemberIncluded, setNewServiceMemberIncluded] = useState(true);
  const [editingServiceId, setEditingServiceId] = useState(null);
  const [editingServicePrice, setEditingServicePrice] = useState('');

  const userRole = staffProfile?.role || 'cashier';
  const isOwner = userRole === 'owner';
  const isAdminOrOwner = userRole === 'owner' || userRole === 'admin';
  const isCashierOnly = userRole === 'cashier';

  // ==================== DASHBOARD ====================

  const loadDashboard = useCallback(
    async (page = orderPage, search = searchOrderRef.current, status = statusFilter) => {
      await Promise.resolve();
      setIsLoading(true);
      setErrorMessage('');

      try {
        const requests = [
          cashierApi.getOrders(buildOrdersParams(page, search, status)),
          cashierApi.getServices(),
        ];

        if (isAdminOrOwner) {
          requests.push(
            cashierApi.getSummary({
              period: periodePendapatan,
              date: selectedDate,
            })
          );
        }

        const [ordersResult, servicesResult, summaryResult] = await Promise.all(
          requests
        );

        const formattedOrders = (ordersResult.data || []).map(formatOrder);

        setOrders(formattedOrders);
        if (ordersResult.pagination) {
          setOrderPagination(ordersResult.pagination);
        }
        setServices(servicesResult.data || []);

        if (summaryResult?.data) {
          setSummary(summaryResult.data);
        } else {
          setSummary({
            dailyRevenue: 0,
            totalCash: 0,
            totalTransfer: 0,
            activeOrdersCount:
              ordersResult.stats?.activeOrdersCount ??
              formattedOrders.filter(
                (o) => o.status !== 'Selesai' && o.status !== 'Dibatalkan'
              ).length,
            completedOrdersCount:
              ordersResult.stats?.completedOrdersCount ??
              formattedOrders.filter((o) => o.status === 'Selesai').length,
          });
        }
      } catch (error) {
        setErrorMessage(error.message || 'Gagal mengambil data dashboard.');
      } finally {
        setIsLoading(false);
      }
    },
    [isAdminOrOwner, orderPage, periodePendapatan, selectedDate, statusFilter]
  );

  // ==================== MEMBER ====================

  const loadMembers = useCallback(async () => {
    await Promise.resolve();
    setMembersLoading(true);

    try {
      const result = await cashierApi.getMembers();
      setMembers(result.data || []);
    } catch (error) {
      alert(error.message || 'Gagal mengambil data member.');
    } finally {
      setMembersLoading(false);
    }
  }, []);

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
    if (
      !window.confirm(
        `Verifikasi pembayaran & aktifkan kuota 60 kg untuk member ${member.name}?`
      )
    ) {
      return;
    }

    try {
      await cashierApi.updateMember(member.id, {
        paymentStatus: 'Lunas',
        ...(member.status === 'pending' ? { status: 'active' } : {}),
      });

      await loadMembers();
      if (isAdminOrOwner) {
        const sumRes = await cashierApi.getSummary({
          period: periodePendapatan,
          date: selectedDate,
        });
        if (sumRes.data) setSummary(sumRes.data);
      }
      alert('Pembayaran diverifikasi & member langsung AKTIF (Kuota 60 Kg).');
    } catch (error) {
      alert(error.message || 'Gagal memverifikasi pembayaran member.');
    }
  };

  const handleActivateMember = async (member) => {
    if (member.payment_status !== 'Lunas') {
      alert('Member belum melunasi pembayaran.');
      return;
    }

    if (member.status === 'expired') {
      alert(
        'Member ini sudah habis kuotanya dan tidak bisa dihidupkan ulang. Pelanggan harus isi ulang / daftar paket baru.'
      );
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
      if (isAdminOrOwner) {
        const sumRes = await cashierApi.getSummary({
          period: periodePendapatan,
          date: selectedDate,
        });
        if (sumRes.data) setSummary(sumRes.data);
      }
      alert('Member berhasil diaktifkan dengan kuota 60 kg.');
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

  // ==================== STAFF (OWNER) ====================

  const loadFeedbacks = useCallback(async () => {
    await Promise.resolve();
    setFeedbacksLoading(true);
    try {
      const result = await cashierApi.getFeedbacks();
      setFeedbacks(result.data || []);
    } catch (error) {
      alert(error.message || 'Gagal mengambil daftar kritik & saran.');
    } finally {
      setFeedbacksLoading(false);
    }
  }, []);

  const handleToggleFeedbackRead = async (fb) => {
    try {
      await cashierApi.markFeedbackRead(fb.id, !fb.is_read);
      setFeedbacks((prev) =>
        prev.map((item) =>
          item.id === fb.id ? { ...item, is_read: !fb.is_read } : item
        )
      );
    } catch (error) {
      alert(error.message || 'Gagal memperbarui status masukan.');
    }
  };

  const handleDeleteFeedback = async (fb) => {
    if (!window.confirm('Hapus kritik/saran ini?')) return;
    try {
      await cashierApi.deleteFeedback(fb.id);
      setFeedbacks((prev) => prev.filter((item) => item.id !== fb.id));
    } catch (error) {
      alert(error.message || 'Gagal menghapus kritik/saran.');
    }
  };

  const loadStaff = useCallback(async () => {
    await Promise.resolve();
    setStaffLoading(true);
    try {
      const result = await cashierApi.getStaff();
      setStaffList(result.data || []);
    } catch (error) {
      alert(error.message || 'Gagal mengambil daftar staff.');
    } finally {
      setStaffLoading(false);
    }
  }, []);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    try {
      setStaffLoading(true);
      await cashierApi.createStaff({
        username: newStaffUsername,
        name: newStaffName,
        password: newStaffPassword,
        phone: newStaffPhone || '-',
        role: newStaffRole,
      });
      setNewStaffUsername('');
      setNewStaffName('');
      setNewStaffPassword('');
      setNewStaffPhone('');
      setNewStaffRole('cashier');
      await loadStaff();
      alert('Akun staff berhasil dibuat.');
    } catch (error) {
      alert(error.message || 'Gagal membuat akun staff.');
    } finally {
      setStaffLoading(false);
    }
  };

  const handleToggleStaffActive = async (staff) => {
    try {
      await cashierApi.updateStaff(staff.id, {
        isActive: !staff.is_active,
      });
      await loadStaff();
    } catch (error) {
      alert(error.message || 'Gagal mengubah status akun.');
    }
  };

  const handleChangeStaffRole = async (staff, nextRole) => {
    try {
      await cashierApi.updateStaff(staff.id, { role: nextRole });
      await loadStaff();
    } catch (error) {
      alert(error.message || 'Gagal mengubah role.');
    }
  };

  const handleResetStaffPassword = async (staff) => {
    if (!editingStaffNewPassword || editingStaffNewPassword.length < 6) {
      alert('Password baru minimal 6 karakter.');
      return;
    }

    try {
      setStaffLoading(true);
      await cashierApi.updateStaff(staff.id, {
        password: editingStaffNewPassword,
      });
      setEditingPasswordStaffId(null);
      setEditingStaffNewPassword('');
      alert(`Password akun @${staff.username} berhasil direset.`);
    } catch (error) {
      alert(error.message || 'Gagal mereset password staff.');
    } finally {
      setStaffLoading(false);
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

        const profileResult = await cashierApi.getProfile();

        if (isMounted) {
          setStaffProfile(profileResult.data || null);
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

  const refreshOrders = useCallback(
    async (
      page = orderPage,
      search = searchOrderRef.current,
      status = statusFilter
    ) => {
      try {
        const result = await cashierApi.getOrders(
          buildOrdersParams(page, search, status)
        );

        const formatted = (result.data || []).map(formatOrder);
        setOrders(formatted);
        if (result.pagination) {
          setOrderPagination(result.pagination);
        }
        if (!isAdminOrOwner && result.stats) {
          setSummary((prev) => ({
            ...prev,
            activeOrdersCount: Number(result.stats.activeOrdersCount || 0),
            completedOrdersCount: Number(result.stats.completedOrdersCount || 0),
          }));
        }
      } catch (error) {
        setErrorMessage(error.message);
      }
    },
    [isAdminOrOwner, orderPage, statusFilter]
  );

  useEffect(() => {
    if (!isLoggedIn) return;
    Promise.resolve().then(() => {
      loadDashboard();
    });
  }, [isLoggedIn, loadDashboard]);

  useEffect(() => {
    if (!isLoggedIn) return undefined;
    if (!searchInitializedRef.current) {
      searchInitializedRef.current = true;
      return undefined;
    }
    const timer = setTimeout(() => {
      refreshOrders(1, searchOrder, statusFilter);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchOrder, isLoggedIn, refreshOrders, statusFilter]);

  useEffect(() => {
    if (!isLoggedIn || !isAdminOrOwner) return;
    cashierApi
      .getSummary({ period: periodePelanggan, date: selectedDate })
      .then((res) => {
        if (res.data) {
          setCustomerSummary({
            periodOrdersCount: Number(res.data.periodOrdersCount || 0),
            recentCustomers: Array.isArray(res.data.recentCustomers)
              ? res.data.recentCustomers
              : [],
          });
        }
      })
      .catch(() => {});
  }, [isLoggedIn, isAdminOrOwner, periodePelanggan, selectedDate, orders]);

  useEffect(() => {
    if (!isLoggedIn || !autoRefresh || editingWeightId || editingServiceId) {
      return undefined;
    }

    const intervalId = setInterval(() => {
      refreshOrders();
      if (isAdminOrOwner) {
        cashierApi
          .getSummary({ period: periodePendapatan, date: selectedDate })
          .then((res) => setSummary(res.data || {}))
          .catch(() => {});
      }
    }, 20000);

    return () => clearInterval(intervalId);
  }, [
    isLoggedIn,
    autoRefresh,
    editingWeightId,
    editingServiceId,
    isAdminOrOwner,
    periodePendapatan,
    selectedDate,
    refreshOrders,
  ]);

  useEffect(() => {
    if (isLoggedIn && activeTab === 'member') {
      Promise.resolve().then(() => {
        loadMembers();
      });
    }
    if (
      isLoggedIn &&
      activeTab === 'staff' &&
      staffProfile?.role === 'owner'
    ) {
      Promise.resolve().then(() => {
        loadStaff();
      });
    }
    if (
      isLoggedIn &&
      staffProfile?.role === 'owner' &&
      (activeTab === 'feedbacks' || activeTab === 'dashboard')
    ) {
      Promise.resolve().then(() => {
        loadFeedbacks();
      });
    }
  }, [isLoggedIn, activeTab, staffProfile?.role, loadMembers, loadStaff, loadFeedbacks]);

  // ==================== LOGIN ====================

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setIsLoading(true);

    try {
      await cashierApi.login(username, password);
      const profileResult = await cashierApi.getProfile();

      setStaffProfile(profileResult.data || null);
      setOrderPage(1);
      setSearchOrder('');
      searchOrderRef.current = '';
      setStatusFilter('Semua');
      searchInitializedRef.current = false;
      setIsLoggedIn(true);
      setPassword('');
    } catch (error) {
      setErrorMessage(error.message || 'Login gagal. Periksa username dan password.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = () => {
    cashierApi.logout();

    setIsLoggedIn(false);
    setStaffProfile(null);
    setStaffList([]);
    setFeedbacks([]);
    setUsername('');
    setPassword('');
    setOrders([]);
    setServices([]);
    setMembers([]);
    setOrderPage(1);
    setSearchOrder('');
    searchOrderRef.current = '';
    setStatusFilter('Semua');
    setCustomerSummary({ periodOrdersCount: 0, recentCustomers: [] });
    searchInitializedRef.current = false;
    setActiveTab('dashboard');
    setIsSidebarOpen(false);
    setReceiptData(null);
  };

  // ==================== PESANAN ====================

  const updateOrder = async (id, data) => {
    try {
      const result = await cashierApi.updateOrder(id, data);
      await refreshOrders();

      if (isAdminOrOwner) {
        const summaryResult = await cashierApi.getSummary({
          period: periodePendapatan,
          date: selectedDate,
        });

        setSummary(summaryResult.data || {});
      }

      if (result?.priceAdjusted && result?.priceDifference > 0) {
        alert(result.message);
      }
    } catch (error) {
      alert(error.message || 'Gagal memperbarui pesanan.');
    }
  };

  const handleSaveWeight = async (id) => {
    const parsed = Number(editingWeightValue);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      alert('Masukkan berat timbangan yang valid (lebih dari 0).');
      return;
    }

    await updateOrder(id, { qty: parsed });
    setEditingWeightId(null);
    setEditingWeightValue('');
  };

  // ==================== KELOLA LAYANAN (OWNER & ADMIN) ====================

  const handleCreateService = async (e) => {
    e.preventDefault();
    if (!newServiceTitle.trim() || !newServicePrice) return;

    try {
      setServicesLoading(true);
      const slug =
        newServiceTitle
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') +
        '-' +
        Math.floor(100 + Math.random() * 900);

      await cashierApi.createService({
        id: slug,
        title: newServiceTitle.trim(),
        description: newServiceDesc.trim(),
        category: newServiceCategory,
        unit: newServiceUnit,
        price: Number(newServicePrice),
        isMemberIncluded: newServiceMemberIncluded,
      });

      setNewServiceTitle('');
      setNewServiceDesc('');
      setNewServicePrice('');
      await loadDashboard();
      alert('Layanan baru berhasil ditambahkan.');
    } catch (error) {
      alert(error.message || 'Gagal menambah layanan.');
    } finally {
      setServicesLoading(false);
    }
  };

  const handleSaveServicePrice = async (serviceId) => {
    const nextPrice = Number(editingServicePrice);
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      alert('Harga layanan tidak valid.');
      return;
    }

    try {
      setServicesLoading(true);
      await cashierApi.updateService(serviceId, { price: nextPrice });
      setEditingServiceId(null);
      setEditingServicePrice('');
      await loadDashboard();
    } catch (error) {
      alert(error.message || 'Gagal memperbarui harga layanan.');
    } finally {
      setServicesLoading(false);
    }
  };

  const handleDeleteService = async (service) => {
    if (!window.confirm(`Hapus layanan "${service.title}"?`)) return;

    try {
      setServicesLoading(true);
      await cashierApi.deleteService(service.id);
      await loadDashboard();
    } catch (error) {
      alert(error.message || 'Gagal menghapus layanan.');
    } finally {
      setServicesLoading(false);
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

  const isWalkinMemberActive = Boolean(walkinMemberInfo);
  const walkinAvailKg = Math.max(0, Number(walkinMemberInfo?.remaining_kg ?? 0));
  const isWalkinReguler = Boolean(
    selectedService?.title?.toLowerCase().includes('reguler')
  );
  const walkinNumericQty = Number(walkinQty) > 0 ? Number(walkinQty) : 0;
  const walkinCoveredKg =
    isWalkinMemberActive && isWalkinReguler
      ? Number(Math.min(walkinNumericQty, walkinAvailKg).toFixed(2))
      : 0;
  const walkinBillableQty = Math.max(
    0,
    Number((walkinNumericQty - walkinCoveredKg).toFixed(2))
  );
  const isWalkinMemberFree =
    isWalkinMemberActive && isWalkinReguler && walkinBillableQty === 0 && walkinNumericQty > 0;
  const isWalkinMemberPartial =
    isWalkinMemberActive && isWalkinReguler && walkinCoveredKg > 0 && walkinBillableQty > 0;
  const isWalkinMemberDiscount =
    isWalkinMemberActive && Boolean(selectedService) && !isWalkinReguler;
  const walkinBaseUnitPrice = Number(selectedService?.price || 0);
  const walkinEffectiveUnitPrice = isWalkinMemberFree
    ? 0
    : isWalkinMemberDiscount
      ? Math.round(walkinBaseUnitPrice * 0.8)
      : walkinBaseUnitPrice;
  const walkinEstimatedTotal = isWalkinMemberPartial
    ? Math.round(walkinBillableQty * walkinBaseUnitPrice)
    : Math.round(walkinEffectiveUnitPrice * walkinNumericQty);

  const handleWalkinPhoneBlur = async () => {
    const cleanPhone = walkinPhone.trim();
    if (!cleanPhone || cleanPhone === '-') {
      setWalkinMemberInfo(null);
      return;
    }
    try {
      const res = await publicApi.checkMember(cleanPhone);
      setWalkinMemberInfo(res.isActive && res.data ? res.data : null);
    } catch {
      setWalkinMemberInfo(null);
    }
  };

  const getServiceLabel = (service) => {
    if (!service) return '';

    const price = Number(service.price || 0).toLocaleString('id-ID');
    const unit = service.unit?.startsWith('/') ? service.unit : `/${service.unit}`;

    return `${service.title} - Rp ${price}${unit}`;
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

    const effectivePaymentMethod = isWalkinMemberFree
      ? 'Cash (Tunai)'
      : walkinPaymentMethod;

    if (
      !isWalkinMemberFree &&
      effectivePaymentMethod === 'Transfer Bank' &&
      !walkinPaymentProof
    ) {
      alert('Bukti transfer wajib diunggah.');
      return;
    }

    try {
      setIsLoading(true);

      let orderData;

      if (!isWalkinMemberFree && effectivePaymentMethod === 'Transfer Bank') {
        const formData = new FormData();

        formData.append('customerName', walkinName);
        formData.append('customerPhone', walkinPhone || '-');
        formData.append('service', getServiceLabel(selectedService));
        formData.append('qty', numericQty);
        formData.append('paymentMethod', effectivePaymentMethod);
        formData.append('orderDate', selectedDate);
        if (walkinNotes.trim()) {
          formData.append('notes', walkinNotes.trim());
        }
        formData.append('paymentProof', walkinPaymentProof);

        orderData = formData;
      } else {
        orderData = {
          customerName: walkinName,
          customerPhone: walkinPhone || '-',
          service: getServiceLabel(selectedService),
          qty: numericQty,
          paymentMethod: effectivePaymentMethod,
          orderDate: selectedDate,
          notes: walkinNotes.trim() || null,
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
        isMemberFree: createdOrder.isMemberFree,
        catatan: createdOrder.notes,
      });

      setWalkinName('');
      setWalkinPhone('');
      setWalkinMemberInfo(null);
      setWalkinQty('');
      setWalkinNotes('');
      setWalkinPaymentProof(null);

      const fileInput = document.getElementById('walkinPaymentProof');

      if (fileInput) {
        fileInput.value = '';
      }

      if (isAdminOrOwner) {
        const summaryResult = await cashierApi.getSummary({
          period: periodePendapatan,
          date: selectedDate,
        });

        setSummary(summaryResult.data || {});
      }

      if (!isWalkinMemberFree && effectivePaymentMethod === 'Transfer Bank') {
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

  // ==================== FILTER DASHBOARD & EXPORT ====================

  const filteredOrders = orders.filter((order) => {
    const keyword = searchOrder.trim().toLowerCase();
    const matchesSearch =
      !keyword ||
      order.id.toLowerCase().includes(keyword) ||
      order.name.toLowerCase().includes(keyword) ||
      order.phone.toLowerCase().includes(keyword) ||
      order.service.toLowerCase().includes(keyword);
    const matchesStatus =
      statusFilter === 'Semua' || order.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const buildWhatsAppNotifyUrl = (order) => {
    let digits = String(order.phone || '').replace(/[^0-9]/g, '');
    if (!digits) return null;
    if (digits.startsWith('0')) {
      digits = `62${digits.slice(1)}`;
    } else if (!digits.startsWith('62')) {
      digits = `62${digits}`;
    }

    const statusText =
      order.status === 'Selesai'
        ? 'sudah SELESAI dan siap diambil / diantar'
        : `saat ini berstatus "${order.status}"`;

    const msg = `Halo Kak ${order.name}, info dari ZR Laundry:\n• Resi: ${order.id}\n• Layanan: ${order.service} (${order.qty})\n• Total: ${order.total} (${order.paymentStatus})\nCucian Anda ${statusText}. Terima kasih!`;

    return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
  };

  const handleExportCsv = async () => {
    try {
      let allOrders = [];
      let page = 1;
      let hasMore = true;

      while (hasMore) {
        const res = await cashierApi.getOrders({ page, limit: 100 });
        const batch = (res.data || []).map(formatOrder);
        allOrders = allOrders.concat(batch);
        hasMore = Boolean(res.pagination?.hasNextPage);
        page += 1;
      }

      const membersRes = await cashierApi.getMembers().catch(() => ({ data: [] }));
      const periodMembers = (membersRes.data || []).filter((m) => {
        if (m.payment_status !== 'Lunas') return false;
        const memberDate = getOrderDate(m.started_at || m.created_at);
        return isDateInPeriod(memberDate, selectedDate, periodePendapatan);
      });

      const periodOrders = allOrders.filter((order) =>
        isDateInPeriod(order.rawDate, selectedDate, periodePendapatan)
      );

      if (periodOrders.length === 0 && periodMembers.length === 0) {
        alert('Tidak ada data transaksi pada periode yang dipilih untuk diexport.');
        return;
      }

      const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      const headers = [
        'Jenis',
        'Kode / Resi',
        'Tanggal',
        'Pelanggan',
        'No HP',
        'Layanan / Paket',
        'Berat/Qty',
        'Total Tagihan',
        'Omzet Dihitung',
        'Status',
        'Status Pembayaran',
        'Metode Pembayaran',
        'Catatan',
      ];

      const orderRows = periodOrders.map((o) =>
        [
          'Order Laundry',
          o.id,
          o.rawDate,
          o.name,
          o.phone,
          o.service,
          o.rawQty,
          o.totalNominal,
          o.paymentStatus === 'Lunas' && o.status !== 'Dibatalkan'
            ? o.totalNominal
            : 0,
          o.status,
          o.paymentStatus,
          o.paymentMethod,
          o.notes,
        ]
          .map(escapeCsv)
          .join(',')
      );

      const memberRows = periodMembers.map((m) => {
        const quotaKg = Number(m.quota_kg ?? 60);
        const usedKg = Number(m.used_kg ?? 0);
        const remKg = Number(m.remaining_kg ?? Math.max(0, quotaKg - usedKg));
        return [
          'Pendaftaran Member',
          m.member_code,
          getOrderDate(m.started_at || m.created_at),
          m.name,
          m.phone,
          'Paket Member Kuota 60 Kg',
          1,
          Number(m.price_nominal || 150000),
          Number(m.price_nominal || 150000),
          m.status,
          m.payment_status,
          m.payment_method,
          `Kuota ${usedKg}/${quotaKg} Kg (Sisa ${remKg} Kg)`,
        ]
          .map(escapeCsv)
          .join(',');
      });

      const csvContent =
        '\uFEFF' + [headers.join(','), ...orderRows, ...memberRows].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Laporan-ZRLaundry-${periodePendapatan}-${selectedDate}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      alert(error.message || 'Gagal mengexport CSV laporan.');
    }
  };

  const nominalPendapatanAktif = Number(summary.dailyRevenue || 0);
  const totalCash = Number(summary.totalCash || 0);
  const totalTransfer = Number(summary.totalTransfer || 0);

  const pesananAktifCount = Number(summary.activeOrdersCount || 0);
  const pesananSelesaiCount = Number(summary.completedOrdersCount || 0);

  const serviceBreakdownMap = orders.reduce((acc, item) => {
    if (item.status === 'Dibatalkan') return acc;
    const key = item.service || 'Layanan Lainnya';
    if (!acc[key]) {
      acc[key] = { name: key, count: 0, revenue: 0 };
    }
    acc[key].count += 1;
    acc[key].revenue += Number(item.totalNominal || 0);
    return acc;
  }, {});

  const serviceBreakdown = Object.values(serviceBreakdownMap)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const maxServiceCount = serviceBreakdown[0]?.count || 1;

  const menuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: '🏠' },
    { id: 'antrian', label: 'Antrian Pesanan', icon: '📋' },
    { id: 'walkin', label: 'Kasir Langsung', icon: '➕' },
    { id: 'member', label: 'Verifikasi Member', icon: '👥' },
    ...(isAdminOrOwner
      ? [{ id: 'services', label: 'Kelola Layanan', icon: '🧺' }]
      : []),
    ...(isOwner
      ? [
          { id: 'staff', label: 'Kelola Staff', icon: '🛡️' },
          { id: 'feedbacks', label: 'Kritik & Saran', icon: '💬' },
        ]
      : []),
  ];

  const unreadFeedbackCount = feedbacks.filter((f) => !f.is_read).length;

  const activeMenuLabel =
    menuItems.find((m) => m.id === activeTab)?.label || 'Dashboard';

  const handleNavSelect = (tabId) => {
    setActiveTab(tabId);
    setIsSidebarOpen(false);
  };

  const handleRefreshActive = () => {
    if (activeTab === 'member') {
      loadMembers();
    } else if (activeTab === 'staff') {
      loadStaff();
    } else if (activeTab === 'feedbacks') {
      loadFeedbacks();
    } else {
      loadDashboard();
    }
  };

  const handleDashboardSearchSubmit = (e) => {
    e.preventDefault();
    setActiveTab('antrian');
  };

  const quickActions = [
    {
      label: 'Transaksi',
      icon: '🧺',
      bg: 'bg-sky-50 text-sky-600',
      actionType: 'tab',
      target: 'antrian',
    },
    {
      label: 'POS Walk-in',
      icon: '🧾',
      bg: 'bg-rose-50 text-rose-600',
      actionType: 'tab',
      target: 'walkin',
    },
    {
      label: 'Member 60Kg',
      icon: '👑',
      bg: 'bg-amber-50 text-amber-600',
      actionType: 'tab',
      target: 'member',
    },
    ...(isAdminOrOwner
      ? [
          {
            label: 'Layanan',
            icon: '🏷️',
            bg: 'bg-purple-50 text-purple-600',
            actionType: 'tab',
            target: 'services',
          },
          {
            label: 'Export CSV',
            icon: '📊',
            bg: 'bg-emerald-50 text-emerald-600',
            actionType: 'export',
          },
        ]
      : []),
    ...(isOwner
      ? [
          {
            label: 'Kelola Staff',
            icon: '🛡️',
            bg: 'bg-indigo-50 text-indigo-600',
            actionType: 'tab',
            target: 'staff',
          },
          {
            label: 'Kritik & Saran',
            icon: '💬',
            bg: 'bg-orange-50 text-orange-600',
            actionType: 'tab',
            target: 'feedbacks',
          },
        ]
      : []),
    {
      label: 'Refresh Data',
      icon: '🔄',
      bg: 'bg-teal-50 text-teal-600',
      actionType: 'refresh',
    },
  ];

  const handleQuickAction = (action) => {
    if (action.actionType === 'tab') {
      setActiveTab(action.target);
    } else if (action.actionType === 'export') {
      handleExportCsv();
    } else if (action.actionType === 'refresh') {
      handleRefreshActive();
    }
  };

  const roleBadgeLabel =
    userRole === 'owner'
      ? 'OWNER'
      : userRole === 'admin'
        ? 'ADMIN'
        : 'KASIR';

  const staffInitial = (staffProfile?.name || staffProfile?.username || 'Z')
    .trim()
    .charAt(0)
    .toUpperCase();

  // ==================== LOGIN SCREEN ====================

  if (isCheckingSession) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#18212a] via-[#0f2942] to-[#028090] flex items-center justify-center p-4">
        <div className="bg-white/95 backdrop-blur p-6 rounded-3xl shadow-xl border border-white/20 max-w-sm w-full text-center">
          <img
            src={zrLogo}
            alt="ZR Laundry"
            className="h-12 w-auto mx-auto mb-3 object-contain"
          />
          <p className="text-sm font-semibold text-slate-600">
            Memeriksa sesi kasir...
          </p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#18212a] via-[#0f2942] to-[#028090] flex items-center justify-center p-4">
        <div className="bg-white p-7 rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full text-center space-y-5">
          <div className="flex flex-col items-center gap-2">
            <img
              src={zrLogo}
              alt="ZR Laundry"
              className="h-14 w-auto object-contain"
            />
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-cyan-50 text-cyan-700 border border-cyan-100">
              🔒 Portal Internal Staff
            </span>
          </div>

          <div className="space-y-1">
            <h2 className="text-lg font-extrabold text-slate-900">
              Login Kasir & Owner
            </h2>
            <p className="text-xs text-slate-500">
              Masuk dengan username (owner / kasir / admin) untuk mengelola pesanan dan laporan.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-3 text-left">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="owner / kasir / admin"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-cyan-600 focus:bg-white transition"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password"
                className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-cyan-600 focus:bg-white transition"
                required
              />
            </div>

            {errorMessage && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-gradient-to-r from-[#026aa7] to-[#0294a5] hover:opacity-95 disabled:opacity-60 text-white p-2.5 rounded-xl font-bold text-xs shadow-md transition"
            >
              {isLoading ? 'Memproses...' : 'Masuk Dashboard'}
            </button>
          </form>

          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="text-xs font-semibold text-slate-500 hover:text-cyan-700 transition"
            >
              ← Kembali ke Halaman Pelanggan
            </button>
          )}
        </div>
      </div>
    );
  }

  // ==================== DASHBOARD ====================

  return (
    <div className="min-h-screen bg-[#eef2f6] flex relative text-slate-800">
      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px] z-30 lg:hidden"
        />
      )}

      {/* LEFT DARK SIDEBAR */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-[#1f2933] text-slate-200 flex flex-col shrink-0 transition-transform duration-200 ease-out ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Top */}
        <div className="h-14 px-4 bg-[#18212a] border-b border-white/5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleNavSelect('dashboard')}
            className="flex items-center gap-2.5 text-left"
          >
            <img
              src={zrLogo}
              alt="ZR Laundry"
              className="h-8 w-8 rounded-lg bg-white p-0.5 object-contain"
            />
            <div>
              <span className="block text-sm font-extrabold tracking-tight text-white leading-none">
                ZR Laundry
              </span>
              <span className="block text-[10px] text-cyan-300 font-semibold mt-0.5">
                Internal POS
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white text-lg px-1"
            aria-label="Tutup menu"
          >
            ✕
          </button>
        </div>

        {/* User Profile */}
        <div className="p-4 flex items-center gap-3 border-b border-white/5">
          <div className="w-11 h-11 rounded-full bg-gradient-to-br from-cyan-500 to-teal-500 text-white font-extrabold text-base flex items-center justify-center shrink-0 shadow">
            {staffInitial}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate uppercase">
              {staffProfile?.name || staffProfile?.username || 'Staff'}
            </p>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
              <span className="text-[11px] text-emerald-300 font-medium">
                Online
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-200 font-bold">
                {roleBadgeLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Menu Label */}
        <div className="px-4 py-2 bg-[#18212a]/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Menu
        </div>

        {/* Nav Items */}
        <nav className="flex-1 py-2 overflow-y-auto space-y-0.5">
          {menuItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavSelect(item.id)}
                className={`w-full flex items-center justify-between px-4 py-2.5 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-[#2a3744] text-white border-l-4 border-cyan-400'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white border-l-4 border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className="text-sm">{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                {item.id === 'antrian' && pesananAktifCount > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300">
                    {pesananAktifCount}
                  </span>
                )}
                {item.id === 'feedbacks' && unreadFeedbackCount > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/25 text-amber-300">
                    {unreadFeedbackCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Utility Actions */}
        <div className="p-3 border-t border-white/10 space-y-1.5 bg-[#18212a]/50">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white transition"
            >
              <span>🌐</span>
              <span>Lihat Web Pelanggan</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 transition"
          >
            <span>🚪</span>
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* RIGHT MAIN AREA */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* TOP CYAN-TEAL GRADIENT HEADER */}
        <header className="bg-gradient-to-r from-[#026aa7] via-[#0294a5] to-[#3cd3ad] text-white shadow-sm">
          {/* Top Utility Bar */}
          <div className="px-4 sm:px-6 h-14 flex items-center justify-between border-b border-white/15">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsSidebarOpen(true)}
                className="lg:hidden p-2 rounded-lg bg-white/15 hover:bg-white/25 text-white transition"
                aria-label="Buka menu sidebar"
              >
                ☰
              </button>
              <span className="text-xs sm:text-sm font-bold tracking-wide text-white/95">
                {activeMenuLabel}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAutoRefresh((prev) => !prev)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition ${
                  autoRefresh
                    ? 'bg-white/20 text-white border-white/30'
                    : 'bg-black/15 text-white/75 border-white/15'
                }`}
                title="Otomatis muat ulang pesanan tiap 20 detik"
              >
                {autoRefresh ? '🟢 Auto 20s' : '⚪ Auto Off'}
              </button>

              <button
                type="button"
                onClick={handleRefreshActive}
                disabled={isLoading || membersLoading || staffLoading}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-white/20 hover:bg-white/30 border border-white/25 text-white transition disabled:opacity-60"
              >
                ↻ Refresh
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-black/20 hover:bg-black/30 border border-white/15 text-white transition"
                title="Keluar dari dashboard"
              >
                🔒 Lock
              </button>
            </div>
          </div>

          {/* Hero Greeting Banner (Full on Dashboard, Compact on sub-pages) */}
          {activeTab === 'dashboard' ? (
            <div className="px-5 sm:px-7 pt-5 pb-6 space-y-5">
              <div>
                <p className="text-xs sm:text-sm font-medium text-white/90">
                  Selamat {getWibGreeting()},{' '}
                  <span className="font-bold uppercase">
                    {staffProfile?.name || staffProfile?.username || 'Staff'}
                  </span>
                </p>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white mt-0.5">
                  ZR Laundry
                </h1>
              </div>

              {/* Translucent Status Strip (like PRO card in reference) */}
              <div className="bg-white/15 backdrop-blur-sm border border-white/25 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-extrabold tracking-wide uppercase">
                      {roleBadgeLabel}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-400/25 text-emerald-100 border border-emerald-200/30">
                      ✓ Sistem Aktif
                    </span>
                  </div>
                  <p className="text-[11px] text-white/90">
                    Tanggal Laporan:{' '}
                    <span className="font-bold">{selectedDate}</span> ·{' '}
                    <span className="font-bold">{pesananAktifCount}</span> cucian
                    aktif ·{' '}
                    <span className="font-bold">{pesananSelesaiCount}</span>{' '}
                    selesai
                  </p>
                </div>

                <div className="flex items-center gap-3 sm:text-right">
                  <div className="px-3 py-1.5 rounded-lg bg-white/15 border border-white/20 text-center">
                    <span className="block text-sm font-extrabold leading-none">
                      60 Kg
                    </span>
                    <span className="block text-[10px] text-white/85 mt-0.5">
                      Kuota Member
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="px-5 sm:px-7 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-white/90">
              <span>
                Halo,{' '}
                <strong className="uppercase">
                  {staffProfile?.name || 'Staff'}
                </strong>{' '}
                ({roleBadgeLabel})
              </span>
              <span>
                Aktif: <strong>{pesananAktifCount}</strong> · Selesai:{' '}
                <strong>{pesananSelesaiCount}</strong>
              </span>
            </div>
          )}
        </header>

        {/* ERROR BANNER */}
        {errorMessage && (
          <div className="mx-4 sm:mx-6 mt-4 bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs font-medium">
            {errorMessage}
          </div>
        )}

        {/* ==================== TAB DASHBOARD OVERVIEW ==================== */}
        {activeTab === 'dashboard' && (
          <div className="flex-1">
            {/* White Section: Selamat Datang Kembali + Search + Quick Services */}
            <section className="bg-white border-b border-slate-200 px-5 sm:px-7 py-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <h2 className="text-lg font-bold text-slate-800">
                  Selamat Datang Kembali
                </h2>

                <form
                  onSubmit={handleDashboardSearchSubmit}
                  className="flex items-center gap-2 w-full sm:w-80"
                >
                  <div className="relative flex-1">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
                      🔍
                    </span>
                    <input
                      type="text"
                      value={searchOrder}
                      onChange={(e) => setSearchOrder(e.target.value)}
                      placeholder="Cari resi, nama, atau No. HP..."
                      className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:border-cyan-500 focus:bg-white transition"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-[#028090] hover:bg-[#026aa7] text-white text-xs font-bold transition shrink-0"
                  >
                    Cari
                  </button>
                </form>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-bold text-slate-600">
                  Layanan & Menu Cepat
                </p>
                <div className="flex flex-wrap gap-3">
                  {quickActions.map((action) => (
                    <button
                      key={action.label}
                      type="button"
                      onClick={() => handleQuickAction(action)}
                      className="w-24 sm:w-28 h-24 rounded-xl border border-slate-200 bg-white hover:border-cyan-400 hover:shadow-md transition flex flex-col items-center justify-center gap-2 p-2 text-center group"
                    >
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl group-hover:scale-105 transition ${action.bg}`}
                      >
                        {action.icon}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-700 leading-tight">
                        {action.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Light Gray Strip: 3 Summary Cards with Dark Icon Boxes */}
            <section className="px-5 sm:px-7 py-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-600">
                  {isAdminOrOwner
                    ? `Ringkasan Kas & Pendapatan (${periodePendapatan})`
                    : 'Ringkasan Operasional Hari Ini'}
                </p>

                {isAdminOrOwner && (
                  <div className="flex items-center gap-2">
                    <select
                      value={periodePendapatan}
                      onChange={(e) => setPeriodePendapatan(e.target.value)}
                      className="bg-white text-slate-700 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200"
                    >
                      <option value="harian">Harian</option>
                      <option value="mingguan">Mingguan</option>
                      <option value="bulanan">Bulanan</option>
                    </select>

                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="bg-white text-slate-700 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {isAdminOrOwner ? (
                  <>
                    {/* Card 1: Total Omzet */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-[#0f2942] text-white flex items-center justify-center text-2xl shrink-0">
                        🏛️
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Total Omzet ({periodePendapatan})
                        </p>
                        <p className="text-lg font-extrabold text-slate-900 truncate">
                          {formatRupiah(nominalPendapatanAktif)}
                        </p>
                        <p className="text-[10px] text-slate-500 truncate mt-0.5">
                          Order: {formatRupiah(summary.ordersRevenue || 0)} ·
                          Member: {formatRupiah(summary.memberRevenue || 0)}
                        </p>
                      </div>
                    </div>

                    {/* Card 2: Kas Tunai */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-[#0f2942] text-white flex items-center justify-center text-2xl shrink-0">
                        💵
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Kas Masuk (Tunai)
                        </p>
                        <p className="text-lg font-extrabold text-slate-900 truncate">
                          {formatRupiah(totalCash)}
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('antrian')}
                          className="text-[10px] font-bold text-cyan-700 hover:underline mt-0.5"
                        >
                          Ke Antrian Pesanan ›
                        </button>
                      </div>
                    </div>

                    {/* Card 3: Transfer Bank */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-[#0f2942] text-white flex items-center justify-center text-2xl shrink-0">
                        🏦
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Transfer Bank
                        </p>
                        <p className="text-lg font-extrabold text-slate-900 truncate">
                          {formatRupiah(totalTransfer)}
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('member')}
                          className="text-[10px] font-bold text-cyan-700 hover:underline mt-0.5"
                        >
                          Cek Verifikasi Member ›
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Kasir Card 1: Pesanan Aktif */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-[#0f2942] text-white flex items-center justify-center text-2xl shrink-0">
                        🔄
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Pesanan Aktif
                        </p>
                        <p className="text-lg font-extrabold text-slate-900">
                          {pesananAktifCount} Pesanan
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('antrian')}
                          className="text-[10px] font-bold text-cyan-700 hover:underline mt-0.5"
                        >
                          Kelola Antrian ›
                        </button>
                      </div>
                    </div>

                    {/* Kasir Card 2: Pesanan Selesai */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-[#0f2942] text-white flex items-center justify-center text-2xl shrink-0">
                        ✅
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Pesanan Selesai
                        </p>
                        <p className="text-lg font-extrabold text-slate-900">
                          {pesananSelesaiCount} Pesanan
                        </p>
                        <span className="text-[10px] text-slate-500">
                          Siap diambil / diantar
                        </span>
                      </div>
                    </div>

                    {/* Kasir Card 3: Kasir Langsung */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 flex items-center gap-4">
                      <div className="w-14 h-14 rounded-xl bg-[#0f2942] text-white flex items-center justify-center text-2xl shrink-0">
                        🧾
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Total Data Pesanan
                        </p>
                        <p className="text-lg font-extrabold text-slate-900">
                          {orderPagination.totalData || orders.length} Pesanan
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('walkin')}
                          className="text-[10px] font-bold text-cyan-700 hover:underline mt-0.5"
                        >
                          Input Kasir Langsung ›
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* Bottom White Panel: Rekapitulasi & Komposisi Layanan */}
            <section className="px-5 sm:px-7 pb-8">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800">
                      Rekapitulasi Operasional & Komposisi Layanan
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Ringkasan transaksi aktif & distribusi layanan ZR Laundry
                    </p>
                  </div>

                  {isAdminOrOwner && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={periodePelanggan}
                        onChange={(e) => setPeriodePelanggan(e.target.value)}
                        className="bg-slate-100 text-slate-700 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200"
                      >
                        <option value="harian">Pelanggan: Harian</option>
                        <option value="mingguan">Pelanggan: Mingguan</option>
                        <option value="bulanan">Pelanggan: Bulanan</option>
                      </select>

                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-lg text-xs font-bold transition"
                      >
                        📥 Export CSV
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left: Operasional Stats & Recent Orders/Customers */}
                  <div className="lg:col-span-7 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div className="bg-sky-50/70 border border-sky-100 rounded-xl p-3">
                        <p className="text-[11px] font-semibold text-sky-700">
                          Cucian Aktif
                        </p>
                        <p className="text-2xl font-extrabold text-sky-900 mt-0.5">
                          {pesananAktifCount}
                        </p>
                      </div>

                      <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-3">
                        <p className="text-[11px] font-semibold text-emerald-700">
                          Cucian Selesai
                        </p>
                        <p className="text-2xl font-extrabold text-emerald-900 mt-0.5">
                          {pesananSelesaiCount}
                        </p>
                      </div>

                      {isAdminOrOwner ? (
                        <div className="bg-indigo-50/70 border border-indigo-100 rounded-xl p-3 col-span-2 sm:col-span-1">
                          <p className="text-[11px] font-semibold text-indigo-700">
                            Pelanggan ({periodePelanggan})
                          </p>
                          <p className="text-2xl font-extrabold text-indigo-900 mt-0.5">
                            {customerSummary.periodOrdersCount}
                          </p>
                        </div>
                      ) : (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 col-span-2 sm:col-span-1">
                          <p className="text-[11px] font-semibold text-slate-600">
                            Member Aktif
                          </p>
                          <button
                            type="button"
                            onClick={() => setActiveTab('member')}
                            className="text-xs font-bold text-cyan-700 hover:underline mt-2 inline-block"
                          >
                            Buka Daftar ›
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Recent Customers / Orders List */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-slate-700">
                          {isAdminOrOwner
                            ? `Pelanggan Terbaru (${periodePelanggan})`
                            : 'Pesanan Masuk Terbaru'}
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('antrian')}
                          className="text-[11px] font-bold text-cyan-700 hover:underline"
                        >
                          Lihat Semua ›
                        </button>
                      </div>

                      <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                        {isAdminOrOwner ? (
                          customerSummary.recentCustomers.length > 0 ? (
                            customerSummary.recentCustomers
                              .slice(0, 5)
                              .map((customer) => (
                                <div
                                  key={customer.receipt_code}
                                  className="px-3.5 py-2.5 bg-slate-50/50 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <p className="font-bold text-slate-800 truncate">
                                      {customer.customer_name}
                                    </p>
                                    <p className="text-[10px] text-slate-500">
                                      Resi: {customer.receipt_code}
                                    </p>
                                  </div>
                                  <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                                    {customer.order_date}
                                  </span>
                                </div>
                              ))
                          ) : (
                            <p className="p-4 text-xs text-slate-400 italic text-center">
                              Belum ada transaksi pada periode ini.
                            </p>
                          )
                        ) : orders.length > 0 ? (
                          orders.slice(0, 5).map((item) => (
                            <div
                              key={item.id}
                              className="px-3.5 py-2.5 bg-slate-50/50 hover:bg-slate-50 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-slate-800 truncate">
                                  {item.name} · {item.service}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  {item.id} ({item.qty})
                                </p>
                              </div>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-700 shrink-0">
                                {item.status}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="p-4 text-xs text-slate-400 italic text-center">
                            Belum ada pesanan masuk.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Komposisi Layanan (Goal Completion style) */}
                  <div className="lg:col-span-5 space-y-3.5">
                    <h4 className="text-xs font-bold text-slate-700 text-center lg:text-left">
                      Komposisi Layanan
                    </h4>

                    {serviceBreakdown.length > 0 ? (
                      <div className="space-y-3.5">
                        {serviceBreakdown.map((item) => {
                          const percent = Math.max(
                            8,
                            Math.round((item.count / maxServiceCount) * 100)
                          );
                          return (
                            <div key={item.name} className="space-y-1">
                              <div className="flex items-center justify-between text-xs gap-2">
                                <span className="font-semibold text-slate-700 truncate">
                                  {item.name}
                                </span>
                                <span className="text-[11px] font-bold text-slate-600 shrink-0">
                                  {item.count} order
                                  {isAdminOrOwner && (
                                    <span className="text-slate-400 font-medium">
                                      {' '}
                                      · {formatRupiah(item.revenue)}
                                    </span>
                                  )}
                                </span>
                              </div>
                              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-gradient-to-r from-[#028090] to-[#3cd3ad] rounded-full transition-all duration-300"
                                  style={{ width: `${percent}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="bg-slate-50 border border-slate-100 rounded-xl p-5 text-center text-xs text-slate-400 italic">
                        Belum ada data layanan pada daftar pesanan saat ini.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* ==================== SUB-PAGES CONTAINER ==================== */}
        {activeTab !== 'dashboard' && (
          <div className="p-4 sm:p-6 space-y-4 flex-1">

      {/* TAB ANTRIAN PESANAN */}

      {activeTab === 'antrian' && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  Daftar Antrian Pesanan
                </h3>

                <p className="text-xs text-slate-500 mt-1">
                  Halaman {orderPagination.currentPage} dari {Math.max(1, orderPagination.totalPages)} ({orderPagination.totalData || orders.length} total pesanan)
                </p>
              </div>

              <input
                type="text"
                value={searchOrder}
                onChange={(e) => {
                  const val = e.target.value;
                  searchOrderRef.current = val;
                  setSearchOrder(val);
                  setOrderPage(1);
                }}
                placeholder="Cari resi, nama, atau No. HP..."
                className="w-full sm:w-80 px-4 py-2.5 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['Semua', ...ORDER_STATUSES].map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => {
                    setStatusFilter(status);
                    setOrderPage(1);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border transition ${
                    statusFilter === status
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {status === 'Pending' ? 'Menunggu' : status}
                </button>
              ))}
            </div>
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
                        {order.notes && (
                          <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1 mt-1 max-w-[220px]">
                            {order.notes}
                          </p>
                        )}
                      </td>

                      <td className="p-3.5 align-top space-y-1.5">
                        <p className="font-semibold text-slate-800">
                          {order.service}
                        </p>
                        {editingWeightId === order.id ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0.1"
                              step="0.1"
                              value={editingWeightValue}
                              onChange={(e) =>
                                setEditingWeightValue(e.target.value)
                              }
                              className="w-16 px-2 py-1 border border-blue-300 rounded-lg text-[11px] bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveWeight(order.id)}
                              className="bg-blue-600 text-white px-2 py-1 rounded-lg text-[10px] font-bold"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingWeightId(null);
                                setEditingWeightValue('');
                              }}
                              className="bg-slate-200 text-slate-700 px-2 py-1 rounded-lg text-[10px] font-bold"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <p className="text-[10px] text-slate-500">
                              {order.qty}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingWeightId(order.id);
                                setEditingWeightValue(String(order.rawQty));
                              }}
                              className="bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-lg text-[10px] font-bold"
                            >
                              ⚖️ Timbang
                            </button>
                          </div>
                        )}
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
                              : order.status === 'Dibatalkan'
                                ? 'bg-red-50 text-red-700 border-red-200'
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
                              isMemberFree: order.isMemberFree,
                              catatan: order.notes,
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

                        {buildWhatsAppNotifyUrl(order) && (
                          <a
                            href={buildWhatsAppNotifyUrl(order)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block mx-auto w-fit bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 px-3 py-1 rounded-xl font-bold text-[10px]"
                          >
                            💬 Kabari WA
                          </a>
                        )}

                        {order.status !== 'Selesai' &&
                          order.status !== 'Dibatalkan' && (
                            <button
                              type="button"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Batalkan pesanan ${order.id} (${order.name})?`
                                  )
                                ) {
                                  handleStatusChange(order.id, 'Dibatalkan');
                                }
                              }}
                              className="block mx-auto bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 px-3 py-1 rounded-xl font-bold text-[10px]"
                            >
                              ❌ Batalkan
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

              {orderPagination.totalPages > 1 && (
                <div className="p-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500">
                    Menampilkan halaman {orderPagination.currentPage} dari {orderPagination.totalPages} ({orderPagination.totalData} pesanan)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!orderPagination.hasPreviousPage || isLoading}
                      onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-700 disabled:opacity-40"
                    >
                      ← Sebelumnya
                    </button>
                    <button
                      type="button"
                      disabled={!orderPagination.hasNextPage || isLoading}
                      onClick={() => setOrderPage((p) => p + 1)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-slate-700 disabled:opacity-40"
                    >
                      Berikutnya →
                    </button>
                  </div>
                </div>
              )}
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
                onChange={(e) => {
                  setWalkinPhone(e.target.value);
                  setWalkinMemberInfo(null);
                }}
                onBlur={handleWalkinPhoneBlur}
                placeholder="Masukkan nomor HP (cek member otomatis)"
                className="w-full border border-slate-200 rounded-xl p-3 text-xs"
              />
              {walkinMemberInfo && (
                <p className="text-[11px] font-bold text-green-700 mt-1">
                  👑 Member Aktif ({walkinMemberInfo.member_code} - Sisa Kuota:{' '}
                  {walkinMemberInfo.remaining_kg} / {walkinMemberInfo.quota_kg} Kg): Gratis Reguler s/d kuota habis / Diskon 20% layanan lain
                </p>
              )}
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
              {isWalkinMemberFree ? (
                <div className="p-3 bg-green-50 border border-green-200 rounded-xl text-xs font-bold text-green-700">
                  🆓 Bebas Biaya Member (Rp 0)
                </div>
              ) : (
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
              )}
            </div>

            {!isWalkinMemberFree && walkinPaymentMethod === 'Transfer Bank' && (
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

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Catatan / Alamat (Opsional)
              </label>
              <input
                type="text"
                value={walkinNotes}
                onChange={(e) => setWalkinNotes(e.target.value)}
                placeholder="Contoh: antar ke alamat, pisahkan pakaian..."
                className="w-full border border-slate-200 rounded-xl p-3 text-xs"
              />
            </div>

            {selectedService && walkinQty && Number(walkinQty) > 0 && (
              <div className="sm:col-span-2 bg-blue-50 border border-blue-100 rounded-xl p-3">
                <p className="text-xs text-blue-700 font-semibold">
                  Layanan: {selectedService.title}
                </p>
                <p className="text-xs text-blue-700 mt-1">
                  Harga satuan: {formatRupiah(walkinEffectiveUnitPrice)}
                  {isWalkinMemberFree
                    ? ' (Gratis Member Reguler - Potong Kuota)'
                    : isWalkinMemberPartial
                      ? ` (Gratis ${walkinCoveredKg} Kg sisa kuota, sisa ${walkinBillableQty} Kg bayar normal)`
                      : isWalkinMemberDiscount
                        ? ' (Sudah termasuk Diskon Member 20%)'
                        : ''}
                </p>
                <p className="text-sm font-extrabold text-blue-800 mt-2">
                  Estimasi total: {formatRupiah(walkinEstimatedTotal)}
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
                    <th className="p-3">Kuota (Maks. 60 Kg)</th>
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
                        {(() => {
                          const quotaKg = Number(member.quota_kg ?? 60);
                          const usedKg = Number(member.used_kg ?? 0);
                          const remKg = Number(
                            member.remaining_kg ?? Math.max(0, quotaKg - usedKg)
                          );
                          return (
                            <>
                              <p>
                                Terpakai:{' '}
                                <strong>
                                  {usedKg} / {quotaKg} Kg
                                </strong>
                              </p>
                              <p
                                className={`mt-1 font-bold ${
                                  remKg <= 0 ? 'text-red-600' : 'text-green-700'
                                }`}
                              >
                                {remKg <= 0
                                  ? 'Kuota Habis (Mati Otomatis)'
                                  : `Sisa Kuota: ${remKg} Kg`}
                              </p>
                            </>
                          );
                        })()}
                      </td>

                      <td className="p-3 align-top text-center space-y-2">
                        {member.payment_status !== 'Lunas' && (
                          <button
                            onClick={() => handleVerifyMemberPayment(member)}
                            className="block w-full bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg font-bold shadow-xs transition"
                          >
                            ✓ Verifikasi &amp; Aktifkan
                          </button>
                        )}

                        {member.payment_status === 'Lunas' &&
                          member.status === 'pending' && (
                            <button
                              onClick={() => handleActivateMember(member)}
                              className="block w-full bg-green-50 hover:bg-green-100 text-green-700 px-3 py-2 rounded-lg font-bold"
                            >
                              Aktifkan Member
                            </button>
                          )}

                        {member.status === 'expired' && (
                          <span className="block w-full bg-slate-100 text-slate-600 px-3 py-2 rounded-lg font-bold text-[11px]">
                            Wajib Daftar / Isi Ulang Baru
                          </span>
                        )}

                        {!isCashierOnly && (
                          <button
                            onClick={() => handleDeleteMember(member)}
                            className="block w-full bg-red-50 hover:bg-red-100 text-red-600 px-3 py-2 rounded-lg font-bold"
                          >
                            Hapus
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB KELOLA LAYANAN (KHUSUS OWNER & ADMIN) */}

      {activeTab === 'services' && isAdminOrOwner && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateService}
            className="bg-white p-5 rounded-3xl shadow-sm border border-slate-200 space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                🧺 Tambah Layanan Baru
              </h3>
              <p className="text-xs text-slate-500">
                Owner & Admin dapat menambah atau memperbaiki harga layanan laundry.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                value={newServiceTitle}
                onChange={(e) => setNewServiceTitle(e.target.value)}
                placeholder="Nama Layanan (mis. Cuci Selimut)"
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none"
                required
              />
              <select
                value={newServiceCategory}
                onChange={(e) => setNewServiceCategory(e.target.value)}
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none"
              >
                <option value="Reguler">Reguler</option>
                <option value="Express">Express</option>
                <option value="Satuan / Kiloan">Satuan / Kiloan</option>
                <option value="Satuan">Satuan</option>
              </select>
              <select
                value={newServiceUnit}
                onChange={(e) => setNewServiceUnit(e.target.value)}
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none"
              >
                <option value="/ kg">/ kg</option>
                <option value="/ pcs">/ pcs</option>
                <option value="/ pasang">/ pasang</option>
              </select>
              <input
                type="number"
                min="0"
                value={newServicePrice}
                onChange={(e) => setNewServicePrice(e.target.value)}
                placeholder="Harga (Rp)"
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <input
                type="text"
                value={newServiceDesc}
                onChange={(e) => setNewServiceDesc(e.target.value)}
                placeholder="Deskripsi singkat layanan"
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none"
              />
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newServiceMemberIncluded}
                  onChange={(e) => setNewServiceMemberIncluded(e.target.checked)}
                  className="rounded"
                />
                Termasuk paket gratis Member (kiloan)
              </label>
            </div>

            <button
              type="submit"
              disabled={servicesLoading}
              className="bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white px-5 py-2.5 rounded-xl text-xs font-bold shadow-sm transition"
            >
              {servicesLoading ? 'Menyimpan...' : '+ Tambah Layanan'}
            </button>
          </form>

          <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-800">
                Daftar Layanan Aktif ({services.length})
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs min-w-[650px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                    <th className="p-3">Layanan</th>
                    <th className="p-3">Kategori</th>
                    <th className="p-3">Harga</th>
                    <th className="p-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {services.map((service) => (
                    <tr key={service.id}>
                      <td className="p-3">
                        <p className="font-bold text-slate-900">
                          {service.icon} {service.title}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {service.description}
                        </p>
                      </td>
                      <td className="p-3 text-slate-600">{service.category}</td>
                      <td className="p-3 font-bold text-slate-900">
                        {editingServiceId === service.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              value={editingServicePrice}
                              onChange={(e) =>
                                setEditingServicePrice(e.target.value)
                              }
                              className="w-24 px-2 py-1 border border-purple-300 rounded-lg text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveServicePrice(service.id)}
                              className="bg-purple-600 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold"
                            >
                              Simpan
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingServiceId(null);
                                setEditingServicePrice('');
                              }}
                              className="bg-slate-200 text-slate-700 px-2 py-1 rounded-lg text-[11px] font-bold"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <span>
                            {formatRupiah(service.price)} {service.unit}
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-center space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingServiceId(service.id);
                            setEditingServicePrice(String(service.price));
                          }}
                          className="bg-purple-50 hover:bg-purple-100 text-purple-700 px-3 py-1.5 rounded-lg font-bold text-xs"
                        >
                          Edit Harga
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteService(service)}
                          className="bg-red-50 hover:bg-red-100 text-red-600 px-3 py-1.5 rounded-lg font-bold text-xs"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB KELOLA STAFF (KHUSUS OWNER) */}

      {activeTab === 'staff' && isOwner && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateStaff}
            className="bg-white p-5 rounded-3xl shadow-sm border border-slate-200 space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                Tambah Akun Owner / Admin / Kasir
              </h3>
              <p className="text-xs text-slate-500">
                Membuat akun baru menggunakan username dan password di tabel staff_profiles.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                value={newStaffUsername}
                onChange={(e) => setNewStaffUsername(e.target.value)}
                placeholder="Username (tanpa spasi)"
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none"
                required
              />
              <input
                type="text"
                value={newStaffName}
                onChange={(e) => setNewStaffName(e.target.value)}
                placeholder="Nama Lengkap"
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none"
                required
              />
              <input
                type="password"
                value={newStaffPassword}
                onChange={(e) => setNewStaffPassword(e.target.value)}
                placeholder="Password (min 6 char)"
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none"
                required
                minLength={6}
              />
              <input
                type="text"
                value={newStaffPhone}
                onChange={(e) => setNewStaffPhone(e.target.value)}
                placeholder="No. HP / WA"
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none"
              />
              <select
                value={newStaffRole}
                onChange={(e) => setNewStaffRole(e.target.value)}
                className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none"
              >
                <option value="cashier">Kasir (cashier)</option>
                <option value="admin">Admin (admin)</option>
                <option value="owner">Owner (owner)</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={staffLoading}
              className="bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white px-5 py-2.5 rounded-xl text-xs font-bold shadow-sm transition"
            >
              {staffLoading ? 'Menyimpan...' : '+ Tambah Staff'}
            </button>
          </form>

          <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-800">
                Daftar Owner, Admin & Kasir ({staffList.length})
              </h3>
            </div>

            {staffLoading ? (
              <p className="p-6 text-center text-xs text-slate-500">
                Memuat data staff...
              </p>
            ) : staffList.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                Belum ada data di tabel staff_profiles.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs min-w-[650px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                      <th className="p-3">Username & Nama</th>
                      <th className="p-3">No. HP</th>
                      <th className="p-3">Jabatan (Role)</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staffList.map((staff) => {
                      const isSelf = staff.id === staffProfile?.id;
                      return (
                        <tr key={staff.id}>
                          <td className="p-3">
                            <p className="font-bold text-slate-900">
                              @{staff.username}{' '}
                              {isSelf && (
                                <span className="text-[10px] text-amber-600">
                                  (Akun Anda)
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {staff.name}
                            </p>
                          </td>
                          <td className="p-3 text-slate-600">
                            {staff.phone || '-'}
                          </td>
                          <td className="p-3">
                            <select
                              value={staff.role}
                              disabled={isSelf}
                              onChange={(e) =>
                                handleChangeStaffRole(staff, e.target.value)
                              }
                              className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold disabled:opacity-60"
                            >
                              <option value="cashier">cashier</option>
                              <option value="admin">admin</option>
                              <option value="owner">owner</option>
                            </select>
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-1 rounded-lg font-bold ${
                                staff.is_active
                                  ? 'bg-green-50 text-green-700'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {staff.is_active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="p-3 text-center space-y-1.5">
                            {editingPasswordStaffId === staff.id ? (
                              <div className="flex flex-wrap items-center justify-center gap-1.5">
                                <input
                                  type="password"
                                  minLength={6}
                                  value={editingStaffNewPassword}
                                  onChange={(e) =>
                                    setEditingStaffNewPassword(e.target.value)
                                  }
                                  placeholder="Sandi baru (min 6)"
                                  className="w-32 px-2 py-1 border border-amber-300 rounded-lg text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleResetStaffPassword(staff)
                                  }
                                  className="bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold"
                                >
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPasswordStaffId(null);
                                    setEditingStaffNewPassword('');
                                  }}
                                  className="bg-slate-200 text-slate-700 px-2 py-1 rounded-lg text-[11px] font-bold"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPasswordStaffId(staff.id);
                                    setEditingStaffNewPassword('');
                                  }}
                                  className="bg-amber-50 hover:bg-amber-100 text-amber-700 px-3 py-1.5 rounded-lg font-bold text-xs"
                                >
                                  🔑 Reset Sandi
                                </button>
                                {!isSelf && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleStaffActive(staff)
                                    }
                                    className={`px-3 py-1.5 rounded-lg font-bold text-xs ${
                                      staff.is_active
                                        ? 'bg-red-50 hover:bg-red-100 text-red-600'
                                        : 'bg-green-50 hover:bg-green-100 text-green-700'
                                    }`}
                                  >
                                    {staff.is_active
                                      ? 'Nonaktifkan'
                                      : 'Aktifkan'}
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB KRITIK & SARAN (KHUSUS OWNER) */}

      {activeTab === 'feedbacks' && isOwner && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                💬 Kritik, Saran &amp; Ulasan Pelanggan ({feedbacks.length})
              </h3>
              <p className="text-xs text-slate-500">
                Masukan dari halaman depan (termasuk pengirim anonim) hanya dapat dilihat oleh Owner.
              </p>
            </div>
            <button
              type="button"
              onClick={loadFeedbacks}
              disabled={feedbacksLoading}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-1.5 rounded-xl text-xs font-bold"
            >
              {feedbacksLoading ? 'Memuat...' : '↻ Muat Ulang'}
            </button>
          </div>

          {feedbacksLoading ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Mengambil kritik &amp; saran...
            </p>
          ) : feedbacks.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              Belum ada kritik atau saran dari pelanggan.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {feedbacks.map((fb) => (
                <div
                  key={fb.id}
                  className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 ${
                    fb.is_read ? 'bg-white' : 'bg-amber-50/40'
                  }`}
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900">
                        {fb.sender_name || 'Anonim'}
                      </span>
                      <span className="text-xs text-amber-500 font-bold">
                        {'★'.repeat(Number(fb.rating || 5))}
                        <span className="text-slate-300">
                          {'★'.repeat(Math.max(0, 5 - Number(fb.rating || 5)))}
                        </span>
                      </span>
                      {!fb.is_read && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          Baru
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400">
                        {new Date(fb.created_at).toLocaleString('id-ID', {
                          timeZone: 'Asia/Jakarta',
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {fb.message}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleFeedbackRead(fb)}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs transition ${
                        fb.is_read
                          ? 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {fb.is_read ? 'Sudah Dibaca' : '✓ Tandai Dibaca'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFeedback(fb)}
                      className="bg-red-50 hover:bg-red-100 text-red-600 px-3 py-1.5 rounded-lg font-bold text-xs transition"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
          </div>
        )}
      </div>

      <ReceiptModal
        receiptData={receiptData}
        onClose={() => setReceiptData(null)}
      />
    </div>
  );
}