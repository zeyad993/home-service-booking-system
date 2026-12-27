const API_BASE = '/api';

const api = {
  getToken() {
    return localStorage.getItem('homecare_token');
  },
  setToken(token) {
    if (token) localStorage.setItem('homecare_token', token);
    else localStorage.removeItem('homecare_token');
  },
  async request(path, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const token = this.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  },

  // Auth & Profile
  login: (payload) => api.request('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  register: (payload) => api.request('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => api.request('/auth/me'),
  updateProfile: (payload) => api.request('/auth/me', { method: 'PUT', body: JSON.stringify(payload) }),
  updatePassword: (payload) => api.request('/auth/password', { method: 'PUT', body: JSON.stringify(payload) }),

  // Services, Availability & Favorites
  getCategories: () => api.request('/services/categories'),
  getServices: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== false)
    ).toString();
    return api.request(`/services${qs ? `?${qs}` : ''}`);
  },
  getServiceById: (id) => api.request(`/services/${id}`),
  getServiceAvailability: (id, date) =>
    api.request(`/services/${id}/availability?date=${encodeURIComponent(date)}`),
  toggleFavorite: (id) => api.request(`/services/${id}/favorite`, { method: 'POST' }),
  createService: (payload) => api.request('/services', { method: 'POST', body: JSON.stringify(payload) }),
  updateService: (id, payload) => api.request(`/services/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteService: (id) => api.request(`/services/${id}`, { method: 'DELETE' }),

  // Promo Codes
  validatePromo: (code, subtotal) =>
    api.request('/promos/validate', { method: 'POST', body: JSON.stringify({ code, subtotal }) }),

  // Bookings & Messaging
  getBookings: (params = {}) => {
    const normalized = typeof params === 'string' ? { status: params } : params;
    const qs = new URLSearchParams(
      Object.entries(normalized).filter(([, v]) => v !== '' && v !== undefined && v !== null)
    ).toString();
    return api.request(`/bookings${qs ? `?${qs}` : ''}`);
  },
  getBookingById: (id) => api.request(`/bookings/${id}`),
  createBooking: (payload) => api.request('/bookings', { method: 'POST', body: JSON.stringify(payload) }),
  updateBookingStatus: (id, status) =>
    api.request(`/bookings/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  rescheduleBooking: (id, payload) =>
    api.request(`/bookings/${id}/reschedule`, { method: 'PATCH', body: JSON.stringify(payload) }),
  payBooking: (id, paymentMethod = 'card') =>
    api.request(`/bookings/${id}/pay`, {
      method: 'PATCH',
      body: JSON.stringify({ payment_method: paymentMethod })
    }),
  getBookingMessages: (id) => api.request(`/bookings/${id}/messages`),
  sendBookingMessage: (id, message) =>
    api.request(`/bookings/${id}/messages`, { method: 'POST', body: JSON.stringify({ message }) }),

  // Reviews
  createReview: (payload) => api.request('/reviews', { method: 'POST', body: JSON.stringify(payload) }),
  replyToReview: (id, reply) =>
    api.request(`/reviews/${id}/reply`, { method: 'PATCH', body: JSON.stringify({ reply }) }),

  // Notifications
  getNotifications: () => api.request('/notifications'),
  markNotificationRead: (id) => api.request(`/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () => api.request('/notifications/read-all', { method: 'PATCH' }),

  // Admin
  getAdminStats: () => api.request('/admin/stats'),
  getAdminUsers: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null)
    ).toString();
    return api.request(`/admin/users${qs ? `?${qs}` : ''}`);
  },
  toggleAdminUser: (id) => api.request(`/admin/users/${id}/toggle`, { method: 'PATCH' }),
  createAdminCategory: (payload) =>
    api.request('/admin/categories', { method: 'POST', body: JSON.stringify(payload) }),
  getAdminPromos: () => api.request('/admin/promos'),
  createAdminPromo: (payload) =>
    api.request('/admin/promos', { method: 'POST', body: JSON.stringify(payload) }),
  toggleAdminPromo: (id) => api.request(`/admin/promos/${id}/toggle`, { method: 'PATCH' }),

  // Open Job Requests & Worker Offers
  getJobRequests: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== false)
    ).toString();
    return api.request(`/requests${qs ? `?${qs}` : ''}`);
  },
  createJobRequest: (payload) => api.request('/requests', { method: 'POST', body: JSON.stringify(payload) }),
  sendJobOffer: (requestId, payload) =>
    api.request(`/requests/${requestId}/offers`, { method: 'POST', body: JSON.stringify(payload) }),
  acceptJobOffer: (requestId, offerId) =>
    api.request(`/requests/${requestId}/offers/${offerId}/accept`, { method: 'POST' }),
  cancelJobRequest: (requestId) =>
    api.request(`/requests/${requestId}/cancel`, { method: 'PATCH' })
};
