import { useCallback, useEffect, useRef, useState } from 'react';
import ReceiptModal from './ReceiptModal';
import { cashierApi, publicApi } from '../services/api';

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

export default function CashierPOS() {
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
    if (!window.confirm(`Verifikasi pembayaran member ${member.name}?`)) {
      return;
    }

    try {
      await cashierApi.updateMember(member.id, {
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
  }, [isLoggedIn, activeTab, staffProfile?.role, loadMembers, loadStaff]);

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
    setActiveTab('antrian');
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
            Area Terproteksi Kasir & Owner
          </h2>
          <p className="text-xs text-slate-500">
            Masuk dengan username (owner / kasir / admin) untuk mengelola pesanan dan laporan.
          </p>
        </div>

        <form onSubmit={handleLogin} className="space-y-3">
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username (owner / kasir / admin)"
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

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          isAdminOrOwner ? 'lg:grid-cols-4' : ''
        } gap-3.5`}
      >

        {/* Pendapatan (Hanya Owner & Admin) */}

        {isAdminOrOwner && (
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
              {Number(summary.memberRevenue || 0) > 0 && (
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Order: {formatRupiah(summary.ordersRevenue || 0)} + Member:{' '}
                  {formatRupiah(summary.memberRevenue || 0)} (
                  {summary.paidMembersCount || 0}x)
                </p>
              )}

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
        )}

        {/* Pelanggan (Hanya Owner & Admin) */}

        {isAdminOrOwner && (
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
                {customerSummary.periodOrdersCount} Pesanan
              </h3>

              <div className="max-h-20 overflow-y-auto text-[10px] text-slate-600 space-y-1.5 pr-1 border-t pt-1.5 mt-1">
                {customerSummary.recentCustomers.length > 0 ? (
                  customerSummary.recentCustomers.map((customer) => (
                    <div
                      key={customer.receipt_code}
                      className="bg-slate-50 p-1.5 rounded-lg flex justify-between items-center border border-slate-100"
                    >
                      <span className="font-semibold truncate max-w-[100px] text-slate-800">
                        {customer.customer_name}
                      </span>

                      <span className="text-[9px] text-slate-400">
                        {customer.order_date}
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
        )}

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

          {isAdminOrOwner && (
            <button
              onClick={() => setActiveTab('services')}
              className={`flex-1 sm:flex-none px-4 py-2 rounded-2xl text-xs font-bold transition ${
                activeTab === 'services'
                  ? 'bg-purple-600 text-white shadow-md'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              🧺 Kelola Layanan
            </button>
          )}

          {isOwner && (
            <button
              onClick={() => setActiveTab('staff')}
              className={`flex-1 sm:flex-none px-4 py-2 rounded-2xl text-xs font-bold transition ${
                activeTab === 'staff'
                  ? 'bg-amber-500 text-white shadow-md'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              🛡️ Kelola Staff
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto justify-end">
          {staffProfile && (
            <span
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                staffProfile.role === 'owner'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : staffProfile.role === 'admin'
                    ? 'bg-purple-50 text-purple-800 border-purple-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
              }`}
            >
              {staffProfile.role === 'owner'
                ? '👑 Owner'
                : staffProfile.role === 'admin'
                  ? '🛡️ Admin'
                  : '🧑‍💻 Kasir'}
              : {staffProfile.name}
            </span>
          )}

          {isAdminOrOwner && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3.5 py-1.5 rounded-xl text-xs font-bold"
            >
              📥 Export CSV
            </button>
          )}

          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
              autoRefresh
                ? 'bg-sky-50 text-sky-700 border-sky-200'
                : 'bg-slate-100 text-slate-500 border-slate-200'
            }`}
            title="Otomatis muat ulang pesanan tiap 20 detik"
          >
            {autoRefresh ? '🟢 Auto 20s' : '⚪ Auto Off'}
          </button>

          <button
            onClick={
              activeTab === 'member'
                ? loadMembers
                : activeTab === 'staff'
                  ? loadStaff
                  : loadDashboard
            }
            disabled={isLoading || membersLoading || staffLoading}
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
                            className="block w-full bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-2 rounded-lg font-bold"
                          >
                            Verifikasi Pembayaran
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

      <ReceiptModal
        receiptData={receiptData}
        onClose={() => setReceiptData(null)}
      />

    </div>
  );
}