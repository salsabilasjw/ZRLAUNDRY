const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'zrl_cashier_token';
const MEMBER_TOKEN_KEY = 'zrl_member_token';

// ==================== TOKEN ====================

export const getAuthToken = () => {
  return localStorage.getItem(TOKEN_KEY);
};

export const setAuthToken = (token) => {
  localStorage.setItem(TOKEN_KEY, token);
};

export const removeAuthToken = () => {
  localStorage.removeItem(TOKEN_KEY);
};

export const getMemberToken = () => {
  return localStorage.getItem(MEMBER_TOKEN_KEY);
};

export const setMemberToken = (token) => {
  localStorage.setItem(MEMBER_TOKEN_KEY, token);
};

export const removeMemberToken = () => {
  localStorage.removeItem(MEMBER_TOKEN_KEY);
};

// ==================== REQUEST ====================

async function apiRequest(path, options = {}) {
  const token = getAuthToken();
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.message || 'Terjadi kesalahan saat menghubungi server.'
    );
  }

  return result;
}

// ==================== HTTP METHODS ====================

const get = (path) => apiRequest(path);

const post = (path, data) =>
  apiRequest(path, {
    method: 'POST',
    body: data instanceof FormData ? data : JSON.stringify(data),
  });

const patch = (path, data) =>
  apiRequest(path, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });

const del = (path) =>
  apiRequest(path, {
    method: 'DELETE',
  });

// ==================== API PUBLIK ====================

export const publicApi = {
  getServices: () => get('/services'),

  createOrder: (data) => post('/orders', data),

  createQuickOrder: (data) => post('/orders/quick', data),

  trackOrder: (receiptCode) =>
    get(`/orders/track/${encodeURIComponent(receiptCode.trim())}`),

  uploadOrderPaymentProof: (receiptCode, formData) =>
    post(
      `/orders/track/${encodeURIComponent(receiptCode.trim())}/proof`,
      formData
    ),

  registerMember: (data) => post('/members', data),

  checkMember: (phone) =>
    get(`/members/check?phone=${encodeURIComponent(phone.trim())}`),

  sendChatMessage: (message) => post('/chat', { message }),

  submitFeedback: (data) => post('/feedback', data),
};

// ==================== API KASIR ====================

export const cashierApi = {
  // Auth
  login: async (username, password) => {
    const result = await post('/cashier/login', {
      username,
      password,
    });

    if (result.data?.accessToken) {
      setAuthToken(result.data.accessToken);
    }

    return result;
  },

  logout: () => {
    removeAuthToken();
  },

  getProfile: () => get('/cashier/profile'),

  // Services
  getServices: () => get('/services'),

  createService: (data) =>
    post('/cashier/services', data),

  updateService: (id, data) =>
    patch(`/cashier/services/${encodeURIComponent(id)}`, data),

  deleteService: (id) =>
    del(`/cashier/services/${encodeURIComponent(id)}`),

  // Dashboard
  getSummary: (params = {}) => {
    const query = new URLSearchParams(params).toString();

    return get(`/cashier/summary${query ? `?${query}` : ''}`);
  },

  // Orders
  getOrders: (params = {}) => {
    const query = new URLSearchParams(params).toString();

    return get(`/cashier/orders${query ? `?${query}` : ''}`);
  },

  createWalkinOrder: (data) =>
    post('/cashier/orders/walkin', data),

  updateOrder: (receiptCode, data) =>
    patch(`/cashier/orders/${encodeURIComponent(receiptCode)}`, data),

  getPaymentProof: (receiptCode) =>
    get(`/cashier/orders/${encodeURIComponent(receiptCode)}/proof`),

  // Members
  getMembers: () =>
    get('/cashier/members'),

  getMemberPaymentProof: (id) =>
    get(`/cashier/members/${encodeURIComponent(id)}/proof`),

  updateMember: (id, data) =>
    patch(`/cashier/members/${encodeURIComponent(id)}`, data),

  deleteMember: (id) =>
    del(`/cashier/members/${encodeURIComponent(id)}`),

  // Staff (Owner & Kasir)
  getStaff: () =>
    get('/cashier/staff'),

  createStaff: (data) =>
    post('/cashier/staff', data),

  updateStaff: (id, data) =>
    patch(`/cashier/staff/${encodeURIComponent(id)}`, data),

  // Feedback (Khusus Owner)
  getFeedbacks: () =>
    get('/cashier/feedbacks'),

  markFeedbackRead: (id, isRead = true) =>
    patch(`/cashier/feedbacks/${encodeURIComponent(id)}`, { isRead }),

  deleteFeedback: (id) =>
    del(`/cashier/feedbacks/${encodeURIComponent(id)}`),
};

// ==================== API MEMBER ====================

async function memberRequest(path, options = {}) {
  const token = getMemberToken();
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.message || 'Terjadi kesalahan saat menghubungi server.'
    );
  }

  return result;
}

export const memberApi = {
  register: async (formData) => {
    const result = await memberRequest('/members', {
      method: 'POST',
      body: formData,
    });

    if (result.accessToken) {
      setMemberToken(result.accessToken);
    }

    return result;
  },

  login: async (phone, password) => {
    const result = await memberRequest('/members/login', {
      method: 'POST',
      body: JSON.stringify({ phone, password }),
    });

    if (result.data?.accessToken) {
      setMemberToken(result.data.accessToken);
    }

    return result;
  },

  logout: () => {
    removeMemberToken();
  },

  getProfile: () => memberRequest('/members/me'),

  resubscribe: (formData) =>
    memberRequest('/members/resubscribe', {
      method: 'POST',
      body: formData,
    }),
};