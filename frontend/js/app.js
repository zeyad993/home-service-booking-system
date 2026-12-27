const state = {
  user: null,
  categories: [],
  services: [],
  selectedCategory: '',
  searchQuery: '',
  sortBy: 'rating',
  favoritesOnly: false,
  customerTab: 'active', // 'active' | 'requests' | 'past'
  providerTab: 'open',   // 'open' | 'jobs' | 'services'
  proRequestCategory: '',
  currentView: 'explore',
  pendingClientAction: null
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'HC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function showToast(message, type = 'info') {
  const container = $('#toastContainer');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

function openModal(id) {
  $(`#${id}`)?.classList.remove('hidden');
}

function closeModal(id) {
  $(`#${id}`)?.classList.add('hidden');
}

function formatStatus(status = '') {
  return status.replace('_', ' ');
}

function formatTimeLabel(hhmm = '') {
  const [hStr, mStr = '00'] = String(hhmm).split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${mStr} ${suffix}`;
}

function getTodayDateStr(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

// Theme
function initTheme() {
  applyTheme(localStorage.getItem('homecare_theme') || 'light');
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('homecare_theme', theme);
  $('#iconMoon')?.classList.toggle('hidden', theme === 'dark');
  $('#iconSun')?.classList.toggle('hidden', theme !== 'dark');
}

// Role-Scoped Standalone Navigation Bar
function renderStandaloneNav() {
  const nav = $('#navLinks');
  if (!nav) return;

  const user = state.user;
  let items = [];

  if (!user) {
    items = [
      { id: 'nav-explore', label: 'Services', view: 'explore', active: state.currentView === 'explore' },
      { id: 'nav-client-login', label: 'Client Login', view: 'client-login', active: state.currentView === 'client-login' },
      {
        id: 'nav-worker-login',
        label: 'Worker Login',
        view: 'worker-login',
        workerStyle: true,
        active: state.currentView === 'worker-login'
      }
    ];
  } else if (user.role === 'customer') {
    items = [
      { id: 'nav-explore', label: 'Services', view: 'explore', active: state.currentView === 'explore' },
      {
        id: 'nav-bookings-active',
        label: 'My Bookings',
        view: 'bookings',
        cTab: 'active',
        active: state.currentView === 'bookings' && state.customerTab !== 'requests'
      },
      {
        id: 'nav-bookings-reqs',
        label: 'My Requests',
        view: 'bookings',
        cTab: 'requests',
        active: state.currentView === 'bookings' && state.customerTab === 'requests'
      }
    ];
  } else if (user.role === 'provider') {
    items = [
      {
        id: 'nav-pro-open',
        label: 'Find Work',
        view: 'provider',
        pTab: 'open',
        workerStyle: true,
        active: state.currentView === 'provider' && state.providerTab === 'open'
      },
      {
        id: 'nav-pro-jobs',
        label: 'My Jobs',
        view: 'provider',
        pTab: 'jobs',
        workerStyle: true,
        active: state.currentView === 'provider' && state.providerTab === 'jobs'
      },
      {
        id: 'nav-pro-services',
        label: 'My Services',
        view: 'provider',
        pTab: 'services',
        workerStyle: true,
        active: state.currentView === 'provider' && state.providerTab === 'services'
      },
      {
        id: 'nav-explore',
        label: 'Catalog',
        view: 'explore',
        workerStyle: true,
        active: state.currentView === 'explore'
      }
    ];
  } else if (user.role === 'admin') {
    items = [
      { id: 'nav-admin', label: 'Admin Panel', view: 'admin', active: state.currentView === 'admin' },
      { id: 'nav-explore', label: 'Services', view: 'explore', active: state.currentView === 'explore' }
    ];
  }

  nav.innerHTML = items
    .map(
      (it) => `
      <button type="button" class="nav-btn ${it.workerStyle ? 'worker-tab' : ''} ${it.active ? 'active' : ''}"
        data-nav-view="${it.view}"
        data-nav-ctab="${it.cTab || ''}"
        data-nav-ptab="${it.pTab || ''}">
        ${escapeHtml(it.label)}
      </button>`
    )
    .join('');

  nav.querySelectorAll('[data-nav-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.navCtab) {
        state.customerTab = btn.dataset.navCtab;
        $$('#customerFilterTabs .seg-tab').forEach((t) =>
          t.classList.toggle('active', t.dataset.cfilter === state.customerTab)
        );
      }
      if (btn.dataset.navPtab) {
        state.providerTab = btn.dataset.navPtab;
      }
      switchView(btn.dataset.navView);
    });
  });
}

// Auth UI
function updateAuthUI() {
  const user = state.user;
  $('#navUser')?.classList.toggle('hidden', !user);
  $('#guestQuickBar')?.classList.toggle('hidden', Boolean(user));
  $('#notifWrapper')?.classList.toggle('hidden', !user);

  const roleBadge = $('#headerRoleBadge');
  if (roleBadge) {
    if (!user) {
      roleBadge.classList.add('hidden');
    } else {
      roleBadge.classList.remove('hidden', 'client', 'worker', 'admin');
      if (user.role === 'provider') {
        roleBadge.textContent = 'Worker';
        roleBadge.classList.add('worker');
      } else if (user.role === 'admin') {
        roleBadge.textContent = 'Admin';
        roleBadge.classList.add('admin');
      } else {
        roleBadge.textContent = 'Client';
        roleBadge.classList.add('client');
      }
    }
  }

  // Hide client-only catalog toolbar buttons when logged in as a Worker
  const isWorker = user && user.role === 'provider';
  $('#btnToolbarPostRequest')?.classList.toggle('hidden', Boolean(isWorker));
  $('#btnFavoritesFilter')?.classList.toggle('hidden', Boolean(isWorker));

  if (!user && state.favoritesOnly) {
    state.favoritesOnly = false;
    $('#btnFavoritesFilter')?.classList.remove('active-filter');
  }

  if (user) {
    $('#userName').textContent = user.name;
    const avatar = $('#userAvatar');
    avatar.textContent = getInitials(user.name);
    avatar.style.background = user.role === 'provider' ? 'var(--emerald)' : 'var(--primary)';
    loadNotifications();
  }

  renderStandaloneNav();
}

async function switchView(viewName) {
  // Enforce strict role separation on protected views
  if (viewName === 'bookings' && (!state.user || state.user.role !== 'customer')) {
    viewName = 'client-login';
  }
  if (viewName === 'provider' && (!state.user || state.user.role !== 'provider')) {
    viewName = 'worker-login';
  }
  if (viewName === 'admin' && (!state.user || state.user.role !== 'admin')) {
    viewName = 'explore';
  }

  state.currentView = viewName;
  if (window.location.hash !== `#${viewName}`) {
    history.replaceState(null, '', `#${viewName}`);
  }
  $$('.view').forEach((v) => v.classList.remove('active'));
  $(`#view-${viewName}`)?.classList.add('active');
  renderStandaloneNav();

  if (viewName === 'explore') await loadServices();
  if (viewName === 'bookings') await renderCustomerPortal();
  if (viewName === 'provider') await renderProviderPortal();
  if (viewName === 'admin') await loadAdminDashboard();
}

// Notifications
async function loadNotifications() {
  if (!state.user) return;
  try {
    const { notifications, unreadCount } = await api.getNotifications();
    const badge = $('#notifBadge');
    badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
    badge.classList.toggle('hidden', unreadCount === 0);

    const list = $('#notifList');
    if (!notifications.length) {
      list.innerHTML = '<div style="padding:14px;text-align:center" class="muted">No notifications</div>';
      return;
    }

    list.innerHTML = notifications
      .slice(0, 10)
      .map(
        (n) => `
        <div class="notif-item ${n.is_read ? '' : 'unread'}" data-notif-id="${n.id}" data-notif-view="${escapeHtml(
          n.link_view || ''
        )}" data-notif-booking="${n.booking_id || ''}">
          <strong>${escapeHtml(n.title)}</strong>
          <div class="muted" style="font-size:0.78rem">${escapeHtml(n.message)}</div>
        </div>`
      )
      .join('');

    list.querySelectorAll('[data-notif-id]').forEach((el) => {
      el.addEventListener('click', async () => {
        $('#notifDropdown').classList.add('hidden');
        await api.markNotificationRead(Number(el.dataset.notifId)).catch(() => {});
        loadNotifications();
        if (el.dataset.notifView) await switchView(el.dataset.notifView);
        if (Number(el.dataset.notifBooking)) openBookingChatModal(Number(el.dataset.notifBooking));
      });
    });
  } catch {
    // ignore
  }
}

// Categories & Services
async function loadCategories() {
  const { categories } = await api.getCategories();
  state.categories = categories;
  renderCategoryTabs();

  const optionsHtml = categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join('');

  if ($('#serviceCategorySelect')) $('#serviceCategorySelect').innerHTML = optionsHtml;
  if ($('#requestCategorySelect')) $('#requestCategorySelect').innerHTML = optionsHtml;
}

function renderCategoryTabs() {
  const wrap = $('#categoryPills');
  if (!wrap) return;
  const totalCount = state.categories.reduce((sum, c) => sum + Number(c.service_count || 0), 0);

  wrap.innerHTML =
    `<button class="cat-tab ${state.selectedCategory === '' ? 'active' : ''}" data-slug="">
      <span>All</span>
      <span class="cat-count tabular">${totalCount}</span>
    </button>` +
    state.categories
      .map(
        (c) =>
          `<button class="cat-tab ${state.selectedCategory === c.slug ? 'active' : ''}" data-slug="${escapeHtml(
            c.slug
          )}">
            <span>${escapeHtml(c.name)}</span>
            <span class="cat-count tabular">${Number(c.service_count || 0)}</span>
          </button>`
      )
      .join('');

  wrap.querySelectorAll('.cat-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedCategory = btn.dataset.slug;
      renderCategoryTabs();
      loadServices();
    });
  });
}

function requireClientLogin(pendingAction = null) {
  state.pendingClientAction = pendingAction;
  showToast('Please sign in with a Client account first.', 'info');
  switchView('client-login');
}

async function loadServices() {
  const grid = $('#servicesGrid');
  grid.innerHTML = '<div class="loading-state">Loading...</div>';

  try {
    const { services } = await api.getServices({
      search: state.searchQuery,
      category: state.selectedCategory,
      sort: state.sortBy,
      favoritesOnly: state.favoritesOnly ? 'true' : ''
    });
    state.services = services;

    if (!services.length) {
      grid.innerHTML = '<div class="empty-state">No services found.</div>';
      return;
    }

    grid.innerHTML = services.map((s) => renderServiceCard(s, false)).join('');

    grid.querySelectorAll('[data-open-service]').forEach((el) => {
      el.addEventListener('click', () => openServiceDetail(Number(el.dataset.openService)));
    });

    grid.querySelectorAll('[data-fav-service]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!state.user || state.user.role !== 'customer') {
          requireClientLogin();
          return;
        }
        try {
          const { favorited } = await api.toggleFavorite(Number(btn.dataset.favService));
          btn.classList.toggle('is-fav', favorited);
          btn.textContent = favorited ? 'Saved' : 'Save';
          if (state.favoritesOnly && !favorited) loadServices();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  } catch (err) {
    grid.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

function renderServiceCard(s, isOwner = false) {
  const fallbackImg =
    '/images/egyptian_cleaner_home.jpg';
  const hasRating = Number(s.rating_count) > 0;
  const ratingText = hasRating ? `<span class="rating-inline">${Number(s.rating_avg).toFixed(1)}/5</span>` : 'New';
  const isFav = Boolean(s.is_favorited);
  const isWorkerViewer = state.user && state.user.role === 'provider' && !isOwner;

  return `
    <article class="service-card">
      <div class="service-img-wrap" ${!isOwner ? `data-open-service="${s.id}"` : ''}>
        <img src="${escapeHtml(s.image_url || fallbackImg)}" alt="${escapeHtml(s.title)}" loading="lazy" />
        <span class="service-trade-tag">${escapeHtml(s.category_name)}</span>
        ${
          !isOwner && !isWorkerViewer
            ? `<button type="button" class="fav-btn ${isFav ? 'is-fav' : ''}" data-fav-service="${s.id}" aria-label="Save">${
                isFav ? 'Saved' : 'Save'
              }</button>`
            : ''
        }
      </div>
      <div class="service-body">
        <h3 class="service-title" ${!isOwner ? `data-open-service="${s.id}"` : ''}>${escapeHtml(s.title)}</h3>
        <div class="service-compact-meta">
          <span>${escapeHtml(s.provider_name)}</span>
          <span>·</span>
          <span>${ratingText}</span>
          <span>·</span>
          <span class="tabular">${s.duration_minutes || 60}m</span>
        </div>

        <div class="service-footer">
          <span class="price-tag">${s.price} EGP</span>
          ${
            isOwner
              ? `<div class="booking-actions">
                  <button class="btn btn-ghost btn-xs" data-toggle-service="${s.id}" data-avail="${s.is_available}">
                    ${s.is_available ? 'Pause' : 'Activate'}
                  </button>
                  <button class="btn btn-ghost btn-xs" data-edit-service="${s.id}">Edit</button>
                  <button class="btn btn-danger-soft btn-xs" data-delete-service="${s.id}">Delete</button>
                </div>`
              : isWorkerViewer
              ? `<span class="muted" style="font-size:0.76rem">Worker View</span>`
              : `<button class="btn btn-primary btn-sm" data-open-service="${s.id}">Book</button>`
          }
        </div>
      </div>
    </article>
  `;
}

// Live Slots
async function loadLiveSlots(serviceId, dateStr, gridEl, hiddenInput, preferredTime = '') {
  gridEl.innerHTML = '<span class="muted">Loading slots...</span>';
  hiddenInput.value = '';
  try {
    const { slots } = await api.getServiceAvailability(serviceId, dateStr);
    const preferred = slots.find((s) => s.available && s.time === preferredTime);
    const first = preferred || slots.find((s) => s.available);
    if (first) hiddenInput.value = first.time;

    gridEl.innerHTML = slots
      .map(
        (slot) => `
        <button type="button" class="slot-chip ${first && first.time === slot.time ? 'selected' : ''}" data-time="${escapeHtml(
          slot.time
        )}" ${slot.available ? '' : 'disabled'}>
          ${escapeHtml(formatTimeLabel(slot.time))}
        </button>`
      )
      .join('');

    gridEl.querySelectorAll('.slot-chip:not(:disabled)').forEach((chip) => {
      chip.addEventListener('click', () => {
        hiddenInput.value = chip.dataset.time;
        gridEl.querySelectorAll('.slot-chip').forEach((c) => c.classList.toggle('selected', c === chip));
      });
    });
  } catch (err) {
    gridEl.innerHTML = `<span class="muted">${escapeHtml(err.message)}</span>`;
  }
}

// Booking Modal (Strictly requires Client account to book)
async function openServiceDetail(serviceId) {
  if (!state.user) {
    requireClientLogin({ type: 'book', serviceId });
    return;
  }
  if (state.user.role === 'provider') {
    showToast('Workers cannot book services. Sign out and use Client Login to book.', 'info');
    return;
  }

  openModal('serviceModal');
  const container = $('#serviceModalContent');
  container.innerHTML = '<div class="loading-state">Loading...</div>';

  try {
    const { service } = await api.getServiceById(serviceId);
    const today = getTodayDateStr(0);
    const tomorrow = getTodayDateStr(1);
    const fallbackImg =
      '/images/egyptian_cleaner_home.jpg';

    container.innerHTML = `
      <div class="checkout-top">
        <img class="checkout-thumb" src="${escapeHtml(service.image_url || fallbackImg)}" alt="${escapeHtml(
          service.title
        )}" />
        <div>
          <h3 style="font-size:1.12rem">${escapeHtml(service.title)}</h3>
          <p class="muted">${escapeHtml(service.provider_name)} · ${service.duration_minutes}m · <strong class="tabular" style="color:var(--text)">${service.price} EGP</strong></p>
        </div>
      </div>

      <form id="bookingForm" class="form" style="margin-top:4px">
        <div class="form-row">
          <div class="form-group">
            <label>Date</label>
            <input type="date" name="scheduled_date" id="bookingDateInput" required min="${today}" value="${tomorrow}" />
          </div>
          <div class="form-group">
            <label>Address</label>
            <input type="text" name="address" required value="${escapeHtml(
              state.user.address || 'New Cairo'
            )}" placeholder="Address..." />
          </div>
        </div>

        <div class="form-group">
          <label>Time Slot</label>
          <input type="hidden" name="scheduled_time" id="bookingTimeInput" required />
          <div class="slot-grid" id="bookingSlotGrid"></div>
        </div>

        <div class="form-group">
          <label>1-Click Discount</label>
          <div class="promo-quick-row" id="promoQuickRow">
            <button type="button" class="promo-pill-btn" data-promo-code="WELCOME15">WELCOME15 (-15%)</button>
            <button type="button" class="promo-pill-btn" data-promo-code="HOMECARE50">HOMECARE50 (-50 EGP)</button>
            <button type="button" class="promo-pill-btn" data-promo-code="VIP20">VIP20 (-20%)</button>
          </div>
          <span id="promoStatusMsg" style="font-size:0.76rem;margin-top:2px"></span>
        </div>

        <div class="form-group">
          <input type="text" name="notes" placeholder="Optional note for technician..." />
        </div>

        <button type="submit" class="btn btn-primary btn-block tabular" id="btnConfirmBookingSubmit">
          Confirm Booking — ${service.price} EGP
        </button>
      </form>
    `;

    const form = $('#bookingForm');
    const dateInput = $('#bookingDateInput');
    const timeInput = $('#bookingTimeInput');
    const slotGrid = $('#bookingSlotGrid');
    const promoMsg = $('#promoStatusMsg');
    const submitBtn = $('#btnConfirmBookingSubmit');
    let activePromo = '';

    $$('#promoQuickRow [data-promo-code]').forEach((pill) => {
      pill.addEventListener('click', async () => {
        const code = pill.dataset.promoCode;
        if (activePromo === code) {
          activePromo = '';
          $$('#promoQuickRow [data-promo-code]').forEach((p) => p.classList.remove('active'));
          promoMsg.textContent = '';
          submitBtn.textContent = `Confirm Booking — ${service.price} EGP`;
          return;
        }
        try {
          const res = await api.validatePromo(code, service.price);
          activePromo = res.promo.code;
          $$('#promoQuickRow [data-promo-code]').forEach((p) => p.classList.toggle('active', p === pill));
          promoMsg.style.color = 'var(--emerald)';
          promoMsg.textContent = `Saved ${res.discountAmount} EGP!`;
          submitBtn.textContent = `Confirm Booking — ${res.totalPrice} EGP`;
        } catch (err) {
          promoMsg.style.color = 'var(--danger)';
          promoMsg.textContent = err.message;
        }
      });
    });

    await loadLiveSlots(service.id, dateInput.value, slotGrid, timeInput);

    dateInput.addEventListener('change', () => {
      if (dateInput.value) loadLiveSlots(service.id, dateInput.value, slotGrid, timeInput);
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      if (!fd.get('scheduled_time')) {
        showToast('Pick a time slot first.', 'error');
        return;
      }
      try {
        await api.createBooking({
          service_id: service.id,
          scheduled_date: fd.get('scheduled_date'),
          scheduled_time: fd.get('scheduled_time'),
          address: fd.get('address'),
          notes: fd.get('notes'),
          promo_code: activePromo
        });
        closeModal('serviceModal');
        showToast('Booked!', 'success');
        state.customerTab = 'active';
        switchView('bookings');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

// Fast Payment Modal
function openPaymentModal(bookingId, title, amount) {
  openModal('bookingDetailModal');
  const container = $('#bookingDetailContent');
  container.innerHTML = `
    <h3>Pay ${amount} EGP</h3>
    <p class="muted" style="margin:4px 0 14px">${escapeHtml(title)}</p>
    <div style="display:flex;flex-direction:column;gap:8px">
      <button type="button" class="btn btn-primary btn-block" data-confirm-pay="card">Debit / Credit Card</button>
      <button type="button" class="btn btn-ghost btn-block" data-confirm-pay="wallet">Mobile Wallet</button>
      <button type="button" class="btn btn-ghost btn-block" data-confirm-pay="cash">Cash</button>
    </div>
  `;

  container.querySelectorAll('[data-confirm-pay]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.payBooking(bookingId, btn.dataset.confirmPay);
        closeModal('bookingDetailModal');
        showToast('Paid!', 'success');
        renderCustomerPortal();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// Reschedule Modal
async function openRescheduleModal(booking) {
  openModal('bookingDetailModal');
  const container = $('#bookingDetailContent');
  const today = getTodayDateStr(0);

  container.innerHTML = `
    <h3>Reschedule</h3>
    <p class="muted" style="margin:4px 0 12px">${escapeHtml(booking.service_title)}</p>
    <form id="rescheduleForm" class="form">
      <div class="form-group">
        <label>New Date</label>
        <input type="date" id="reschedDate" required min="${today}" value="${escapeHtml(
          booking.scheduled_date >= today ? booking.scheduled_date : getTodayDateStr(1)
        )}" />
      </div>
      <div class="form-group">
        <label>New Time</label>
        <input type="hidden" id="reschedTime" required />
        <div class="slot-grid" id="reschedSlotGrid"></div>
      </div>
      <button type="submit" class="btn btn-primary btn-block">Save New Time</button>
    </form>
  `;

  const dateEl = $('#reschedDate');
  const timeEl = $('#reschedTime');
  const gridEl = $('#reschedSlotGrid');

  await loadLiveSlots(booking.service_id, dateEl.value, gridEl, timeEl, booking.scheduled_time);
  dateEl.addEventListener('change', () => {
    if (dateEl.value) loadLiveSlots(booking.service_id, dateEl.value, gridEl, timeEl);
  });

  $('#rescheduleForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!timeEl.value) {
      showToast('Pick a time slot.', 'error');
      return;
    }
    try {
      await api.rescheduleBooking(booking.id, {
        scheduled_date: dateEl.value,
        scheduled_time: timeEl.value
      });
      closeModal('bookingDetailModal');
      showToast('Rescheduled!', 'success');
      renderCustomerPortal();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// Chat Modal
async function openBookingChatModal(bookingId) {
  openModal('bookingDetailModal');
  const container = $('#bookingDetailContent');
  container.innerHTML = '<div class="loading-state">Loading...</div>';

  try {
    const [{ booking }, { messages }] = await Promise.all([
      api.getBookingById(bookingId),
      api.getBookingMessages(bookingId)
    ]);

    const drawMsgs = (list) =>
      list.length
        ? list
            .map(
              (m) => `
            <div class="chat-msg ${m.sender_id === state.user.id ? 'mine' : ''}">
              <div class="chat-meta">${escapeHtml(m.sender_name)}</div>
              <div>${escapeHtml(m.message)}</div>
            </div>`
            )
            .join('')
        : '<p class="muted" style="text-align:center;padding:12px">No messages yet.</p>';

    container.innerHTML = `
      <h3>${escapeHtml(booking.service_title)}</h3>
      <div class="chat-box" id="chatThread">${drawMsgs(messages)}</div>
      <form id="chatForm" style="display:flex;gap:8px">
        <input type="text" name="message" required placeholder="Message..." style="flex:1;padding:9px 11px;border:1px solid var(--border-strong);border-radius:8px;background:var(--surface);color:var(--text);font-family:inherit" />
        <button type="submit" class="btn btn-primary btn-sm">Send</button>
      </form>
    `;

    const thread = $('#chatThread');
    thread.scrollTop = thread.scrollHeight;

    $('#chatForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = e.target.elements.message;
      if (!input.value.trim()) return;
      try {
        await api.sendBookingMessage(bookingId, input.value.trim());
        input.value = '';
        const { messages: next } = await api.getBookingMessages(bookingId);
        thread.innerHTML = drawMsgs(next);
        thread.scrollTop = thread.scrollHeight;
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  } catch (err) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

// ==========================================
// OPEN JOB REQUESTS: CLIENT POST & WORKER "I CAN COME"
// ==========================================
function openPostRequestModal() {
  if (!state.user || state.user.role !== 'customer') {
    requireClientLogin({ type: 'postRequest' });
    return;
  }
  const form = $('#postRequestForm');
  form.reset();
  $('#requestDateInput').min = getTodayDateStr(0);
  $('#requestDateInput').value = getTodayDateStr(1);
  $('#requestAddressInput').value = state.user.address || 'Fifth Settlement, New Cairo';
  openModal('postRequestModal');
}

function openSendOfferModal(reqItem) {
  openModal('sendOfferModal');
  const existingPrice = reqItem.my_offer ? reqItem.my_offer.proposed_price : reqItem.budget;
  const existingMsg = reqItem.my_offer
    ? reqItem.my_offer.message
    : 'أنا متاح وأقدر آجي في الميعاد المحدد ومعايا كل العدد.';

  $('#sendOfferContent').innerHTML = `
    <h3>${escapeHtml(reqItem.title)}</h3>
    <p class="muted" style="margin:4px 0 12px">
      ${escapeHtml(reqItem.customer_name)} · ${escapeHtml(reqItem.address)} · ${escapeHtml(
        reqItem.preferred_date
      )} (${escapeHtml(formatTimeLabel(reqItem.preferred_time))})
    </p>

    <form id="sendOfferForm" class="form">
      <div class="form-group">
        <label>Quick Message (1-Click)</label>
        <div class="preset-msg-list" id="offerPresets">
          <button type="button" class="preset-chip" data-msg="أنا متاح وأقدر آجي في الميعاد المحدد ومعايا كل العدد.">أنا متاح وأقدر آجي في الميعاد</button>
          <button type="button" class="preset-chip" data-msg="أقدر آجي النهارده وأخلص الشغل بالكامل مع ضمان.">أقدر آجي النهارده مع ضمان</button>
          <button type="button" class="preset-chip" data-msg="I'm nearby and can come at the requested time with spare parts.">I can come on time</button>
        </div>
      </div>

      <div class="form-group">
        <label>Your Price (EGP) — Client budget: ${reqItem.budget} EGP</label>
        <input type="number" name="proposed_price" required min="0" step="10" value="${existingPrice}" />
      </div>

      <div class="form-group">
        <label>Message to Client</label>
        <textarea name="message" id="offerMsgInput" rows="2" required>${escapeHtml(existingMsg)}</textarea>
      </div>

      <button type="submit" class="btn btn-emerald btn-block">
        ${reqItem.my_offer ? 'Update My Offer' : 'Send Offer — I Can Come'}
      </button>
    </form>
  `;

  $$('#offerPresets .preset-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      $('#offerMsgInput').value = chip.dataset.msg;
    });
  });

  $('#sendOfferForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api.sendJobOffer(reqItem.id, {
        proposed_price: Number(fd.get('proposed_price')),
        message: fd.get('message')
      });
      closeModal('sendOfferModal');
      showToast('Offer sent to client!', 'success');
      renderProviderPortal();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ==========================================
// CLIENT PORTAL
// ==========================================
async function renderCustomerPortal() {
  if (!state.user || state.user.role !== 'customer') {
    switchView('client-login');
    return;
  }

  $('#customerWelcomeTitle').textContent = state.user.name;
  $$('#customerFilterTabs .seg-tab').forEach((t) =>
    t.classList.toggle('active', t.dataset.cfilter === state.customerTab)
  );
  renderStandaloneNav();

  const list = $('#customerBookingsList');
  list.innerHTML = '<div class="loading-state">Loading...</div>';

  try {
    const [{ bookings }, { requests }] = await Promise.all([
      api.getBookings({ status: 'all' }),
      api.getJobRequests({ mine: 'true' })
    ]);
    const activeList = bookings.filter((b) => ['pending', 'confirmed', 'in_progress'].includes(b.status));
    const pastList = bookings.filter((b) => ['completed', 'cancelled'].includes(b.status));
    const openReqs = requests.filter((r) => r.status === 'open');
    const pendingOffersCount = openReqs.reduce((sum, r) => sum + (r.offers?.length || 0), 0);
    const totalSpent = bookings
      .filter((b) => b.payment_status === 'paid' && b.status !== 'cancelled')
      .reduce((sum, b) => sum + Number(b.total_price), 0);

    const reqTabBtn = $('#tabCustomerRequests');
    if (reqTabBtn) {
      reqTabBtn.textContent = pendingOffersCount
        ? `My Requests (${pendingOffersCount} offers)`
        : `My Requests (${openReqs.length})`;
    }

    $('#customerKpis').innerHTML = `
      <div class="kpi-card"><div class="kpi-label">Active Bookings</div><div class="kpi-value">${activeList.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Open Requests</div><div class="kpi-value">${openReqs.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Completed</div><div class="kpi-value">${
        bookings.filter((b) => b.status === 'completed').length
      }</div></div>
      <div class="kpi-card"><div class="kpi-label">Paid</div><div class="kpi-value">${totalSpent} EGP</div></div>
    `;

    if (state.customerTab === 'requests') {
      if (!requests.length) {
        list.innerHTML = '<div class="empty-state">No posted requests yet. Click "+ Post Request" above!</div>';
        return;
      }
      list.innerHTML = requests
        .map((r) => {
          const offersHtml =
            r.offers && r.offers.length
              ? `<div class="offers-stack">
                  ${r.offers
                    .map(
                      (o) => `
                    <div class="offer-row">
                      <div>
                        <div>
                          <strong>${escapeHtml(o.provider_name)}</strong>
                          ${o.provider_specialty ? `<span class="muted"> · ${escapeHtml(o.provider_specialty)}</span>` : ''}
                          <span class="badge badge-paid tabular" style="margin-left:6px">${o.proposed_price} EGP</span>
                        </div>
                        <div class="offer-msg">"${escapeHtml(o.message)}"</div>
                      </div>
                      ${
                        r.status === 'open'
                          ? `<button class="btn btn-primary btn-xs" data-accept-req="${r.id}" data-accept-offer="${o.id}">Accept &amp; Book</button>`
                          : o.status === 'accepted'
                          ? `<span class="badge badge-completed">Accepted</span>`
                          : ''
                      }
                    </div>`
                    )
                    .join('')}
                </div>`
              : `<div class="muted" style="font-size:0.8rem">Waiting for workers to send offers...</div>`;

          return `
            <div class="request-card">
              <div class="request-card-top">
                <div>
                  <div class="booking-title-row">
                    <span class="badge badge-confirmed">${escapeHtml(r.category_name)}</span>
                    <h4>${escapeHtml(r.title)}</h4>
                    <span class="badge ${
                      r.status === 'open'
                        ? 'badge-pending'
                        : r.status === 'assigned'
                        ? 'badge-completed'
                        : 'badge-cancelled'
                    }">${escapeHtml(r.status)}</span>
                  </div>
                  <div class="booking-meta">
                    <span>${escapeHtml(r.preferred_date)} · ${escapeHtml(formatTimeLabel(r.preferred_time))}</span>
                    <span>${escapeHtml(r.address)}</span>
                    <span>Budget: <strong class="tabular">${r.budget} EGP</strong></span>
                  </div>
                </div>
                ${
                  r.status === 'open'
                    ? `<button class="btn btn-danger-soft btn-xs" data-cancel-req="${r.id}">Cancel</button>`
                    : ''
                }
              </div>
              ${offersHtml}
            </div>
          `;
        })
        .join('');

      list.querySelectorAll('[data-accept-offer]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await api.acceptJobOffer(Number(btn.dataset.acceptReq), Number(btn.dataset.acceptOffer));
            showToast('Worker booked!', 'success');
            state.customerTab = 'active';
            renderCustomerPortal();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      list.querySelectorAll('[data-cancel-req]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            await api.cancelJobRequest(Number(btn.dataset.cancelReq));
            showToast('Request cancelled.', 'info');
            renderCustomerPortal();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
      return;
    }

    const shown = state.customerTab === 'active' ? activeList : pastList;
    if (!shown.length) {
      list.innerHTML = '<div class="empty-state">No bookings here yet.</div>';
      return;
    }

    list.innerHTML = shown
      .map(
        (b) => `
      <div class="booking-card">
        <div class="booking-info">
          <div class="booking-title-row">
            <h4>${escapeHtml(b.service_title)}</h4>
            <span class="badge badge-${b.status}">${formatStatus(b.status)}</span>
            <span class="badge badge-${b.payment_status}">${b.payment_status}</span>
          </div>
          <div class="booking-meta">
            <span>${escapeHtml(b.scheduled_date)} · ${escapeHtml(formatTimeLabel(b.scheduled_time))}</span>
            <span>Worker: ${escapeHtml(b.provider_name)}</span>
            <strong class="tabular" style="color:var(--text)">${b.total_price} EGP</strong>
          </div>
        </div>
        <div class="booking-actions">
          ${
            b.payment_status === 'unpaid' && b.status !== 'cancelled'
              ? `<button class="btn btn-primary btn-xs" data-pay-id="${b.id}" data-pay-title="${escapeHtml(
                  b.service_title
                )}" data-pay-amount="${b.total_price}">Pay</button>`
              : ''
          }
          ${
            ['pending', 'confirmed'].includes(b.status)
              ? `<button class="btn btn-ghost btn-xs" data-reschedule-id="${b.id}">Reschedule</button>`
              : ''
          }
          <button class="btn btn-ghost btn-xs" data-chat-id="${b.id}">Chat${
            b.message_count ? ` (${b.message_count})` : ''
          }</button>
          ${
            ['pending', 'confirmed'].includes(b.status)
              ? `<button class="btn btn-danger-soft btn-xs" data-cancel-id="${b.id}">Cancel</button>`
              : ''
          }
          ${
            b.status === 'completed' && !b.review_id
              ? `<button class="btn btn-primary btn-xs" data-review-id="${b.id}" data-review-title="${escapeHtml(
                  b.service_title
                )}">Rate</button>`
              : ''
          }
        </div>
      </div>`
      )
      .join('');

    list.querySelectorAll('[data-chat-id]').forEach((btn) => {
      btn.addEventListener('click', () => openBookingChatModal(Number(btn.dataset.chatId)));
    });
    list.querySelectorAll('[data-pay-id]').forEach((btn) => {
      btn.addEventListener('click', () =>
        openPaymentModal(Number(btn.dataset.payId), btn.dataset.payTitle, btn.dataset.payAmount)
      );
    });
    list.querySelectorAll('[data-reschedule-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bk = bookings.find((x) => x.id === Number(btn.dataset.rescheduleId));
        if (bk) openRescheduleModal(bk);
      });
    });
    list.querySelectorAll('[data-cancel-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.updateBookingStatus(Number(btn.dataset.cancelId), 'cancelled');
          showToast('Cancelled.', 'info');
          renderCustomerPortal();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
    list.querySelectorAll('[data-review-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('#reviewForm').reset();
        $('#reviewForm [name="booking_id"]').value = btn.dataset.reviewId;
        $('#reviewRatingInput').value = '5';
        $$('#starPicker .star-btn').forEach((s) => s.classList.toggle('active', s.dataset.star === '5'));
        $('#reviewServiceLabel').textContent = btn.dataset.reviewTitle;
        openModal('reviewModal');
      });
    });
  } catch (err) {
    list.innerHTML = `<div class="empty-state">${escapeHtml(err.message)}</div>`;
  }
}

// ==========================================
// WORKER PORTAL
// ==========================================
async function renderProviderPortal() {
  if (!state.user || state.user.role !== 'provider') {
    switchView('worker-login');
    return;
  }

  $('#providerTradeBadge').textContent = state.user.specialty || 'Worker';
  $('#providerWelcomeTitle').textContent = state.user.name;
  renderStandaloneNav();

  $$('.pro-switcher-inline [data-pro-email]').forEach((b) => {
    b.classList.toggle('btn-emerald-soft', b.dataset.proEmail === state.user.email);
    b.classList.toggle('btn-ghost', b.dataset.proEmail !== state.user.email);
  });

  $('#providerOpenWorkPane').classList.toggle('hidden', state.providerTab !== 'open');
  $('#providerJobsPane').classList.toggle('hidden', state.providerTab !== 'jobs');
  $('#providerServicesPane').classList.toggle('hidden', state.providerTab !== 'services');

  const [{ bookings }, { services }, { requests: openRequests }] = await Promise.all([
    api.getBookings({ status: 'all' }),
    api.getServices({ providerId: state.user.id, includeUnavailable: 'true' }),
    api.getJobRequests({ category: state.proRequestCategory })
  ]);

  const openJobs = bookings.filter((b) => ['pending', 'confirmed', 'in_progress'].includes(b.status));
  const completedJobs = bookings.filter((b) => b.status === 'completed');
  const earnings = bookings
    .filter((b) => b.status !== 'cancelled' && b.payment_status === 'paid')
    .reduce((sum, b) => sum + Number(b.total_price), 0);

  $('#providerKpis').innerHTML = `
    <div class="kpi-card"><div class="kpi-label">Available Work</div><div class="kpi-value">${openRequests.length}</div></div>
    <div class="kpi-card"><div class="kpi-label">My Open Jobs</div><div class="kpi-value">${openJobs.length}</div></div>
    <div class="kpi-card"><div class="kpi-label">Completed</div><div class="kpi-value">${completedJobs.length}</div></div>
    <div class="kpi-card"><div class="kpi-label">Earnings</div><div class="kpi-value">${earnings} EGP</div></div>
  `;

  // Category Pills inside Find Work
  const reqPills = $('#proRequestCatPills');
  if (reqPills) {
    reqPills.innerHTML =
      `<button class="cat-tab ${state.proRequestCategory === '' ? 'active' : ''}" data-pro-cat="">All Requests</button>` +
      state.categories
        .map(
          (c) =>
            `<button class="cat-tab ${state.proRequestCategory === c.slug ? 'active' : ''}" data-pro-cat="${escapeHtml(
              c.slug
            )}">${escapeHtml(c.name)}</button>`
        )
        .join('');

    reqPills.querySelectorAll('[data-pro-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.proRequestCategory = btn.dataset.proCat;
        renderProviderPortal();
      });
    });
  }

  // Open Client Requests ("Find Work")
  const openListEl = $('#providerOpenRequestsList');
  if (!openRequests.length) {
    openListEl.innerHTML = '<div class="empty-state">No open client requests in this category right now.</div>';
  } else {
    openListEl.innerHTML = openRequests
      .map(
        (r) => `
      <div class="request-card">
        <div class="request-card-top">
          <div class="booking-info">
            <div class="booking-title-row">
              <span class="badge badge-confirmed">${escapeHtml(r.category_name)}</span>
              <h4>${escapeHtml(r.title)}</h4>
            </div>
            <div class="booking-meta">
              <span>Client: <strong>${escapeHtml(r.customer_name)}</strong></span>
              <span>${escapeHtml(r.address)}</span>
              <span>${escapeHtml(r.preferred_date)} · ${escapeHtml(formatTimeLabel(r.preferred_time))}</span>
            </div>
            ${r.description ? `<p class="request-desc" style="margin-top:6px">${escapeHtml(r.description)}</p>` : ''}
            ${
              r.my_offer
                ? `<div class="offer-msg" style="margin-top:6px;color:var(--emerald);font-weight:600">
                    Your offer (${r.my_offer.proposed_price} EGP): "${escapeHtml(r.my_offer.message)}"
                  </div>`
                : ''
            }
          </div>

          <div class="booking-actions" style="align-items:center">
            <span class="request-budget tabular">${r.budget} EGP</span>
            <button type="button" class="btn ${
              r.my_offer ? 'btn-emerald-soft' : 'btn-emerald'
            } btn-sm" data-offer-req="${r.id}">
              ${r.my_offer ? 'Offer Sent (Edit)' : 'I Can Come'}
            </button>
          </div>
        </div>
      </div>`
      )
      .join('');

    openListEl.querySelectorAll('[data-offer-req]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const reqItem = openRequests.find((x) => x.id === Number(btn.dataset.offerReq));
        if (reqItem) openSendOfferModal(reqItem);
      });
    });
  }

  // Worker's Assigned Jobs
  const jobsList = $('#providerBookingsList');
  if (!bookings.length) {
    jobsList.innerHTML = '<div class="empty-state">No assigned jobs yet.</div>';
  } else {
    jobsList.innerHTML = bookings
      .map((b) => {
        let primaryBtn = '';
        if (b.status === 'pending') {
          primaryBtn = `<button class="btn btn-emerald btn-xs" data-next-status="confirmed" data-job-id="${b.id}">Accept</button>`;
        } else if (b.status === 'confirmed') {
          primaryBtn = `<button class="btn btn-emerald btn-xs" data-next-status="in_progress" data-job-id="${b.id}">Start</button>`;
        } else if (b.status === 'in_progress') {
          primaryBtn = `<button class="btn btn-emerald btn-xs" data-next-status="completed" data-job-id="${b.id}">Complete</button>`;
        }

        return `
        <div class="booking-card">
          <div class="booking-info">
            <div class="booking-title-row">
              <h4>${escapeHtml(b.service_title)}</h4>
              <span class="badge badge-${b.status}">${formatStatus(b.status)}</span>
              <span class="badge badge-${b.payment_status}">${b.payment_status}</span>
            </div>
            <div class="booking-meta">
              <span>Client: ${escapeHtml(b.customer_name)}</span>
              <span>${escapeHtml(b.scheduled_date)} · ${escapeHtml(formatTimeLabel(b.scheduled_time))}</span>
              <strong class="tabular" style="color:var(--text)">${b.total_price} EGP</strong>
            </div>
          </div>
          <div class="booking-actions">
            ${primaryBtn}
            <button class="btn btn-ghost btn-xs" data-pchat-id="${b.id}">Chat${
              b.message_count ? ` (${b.message_count})` : ''
            }</button>
            ${
              b.status === 'pending'
                ? `<button class="btn btn-danger-soft btn-xs" data-next-status="cancelled" data-job-id="${b.id}">Decline</button>`
                : ''
            }
          </div>
        </div>`;
      })
      .join('');

    jobsList.querySelectorAll('[data-pchat-id]').forEach((btn) => {
      btn.addEventListener('click', () => openBookingChatModal(Number(btn.dataset.pchatId)));
    });
    jobsList.querySelectorAll('[data-job-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.updateBookingStatus(Number(btn.dataset.jobId), btn.dataset.nextStatus);
          showToast('Updated!', 'success');
          renderProviderPortal();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  // Worker's Listed Services
  const sGrid = $('#providerServicesGrid');
  if (!services.length) {
    sGrid.innerHTML = '<div class="empty-state">No services yet.</div>';
  } else {
    sGrid.innerHTML = services.map((s) => renderServiceCard(s, true)).join('');

    sGrid.querySelectorAll('[data-toggle-service]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const next = btn.dataset.avail === '1' ? 0 : 1;
        await api.updateService(Number(btn.dataset.toggleService), { is_available: next });
        showToast(next ? 'Activated' : 'Paused', 'info');
        await loadCategories();
        renderProviderPortal();
      });
    });

    sGrid.querySelectorAll('[data-edit-service]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const svc = services.find((x) => x.id === Number(btn.dataset.editService));
        if (!svc) return;
        const form = $('#providerServiceForm');
        $('#providerServiceModalTitle').textContent = 'Edit Service';
        form.elements.id.value = svc.id;
        form.elements.title.value = svc.title;
        form.elements.category_id.value = svc.category_id;
        form.elements.price.value = svc.price;
        form.elements.duration_minutes.value = svc.duration_minutes;
        form.elements.location.value = svc.location;
        if (form.elements.image_url) form.elements.image_url.value = svc.image_url || '';
        form.elements.description.value = svc.description;
        openModal('providerServiceModal');
      });
    });

    sGrid.querySelectorAll('[data-delete-service]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api.deleteService(Number(btn.dataset.deleteService));
          showToast('Service deleted.', 'info');
          await loadCategories();
          renderProviderPortal();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }
}

// Admin Dashboard
async function loadAdminDashboard() {
  if (!state.user || state.user.role !== 'admin') return;
  const [{ stats }, { users }] = await Promise.all([api.getAdminStats(), api.getAdminUsers()]);

  $('#adminKpis').innerHTML = `
    <div class="kpi-card"><div class="kpi-label">Users</div><div class="kpi-value">${stats.totalUsers}</div></div>
    <div class="kpi-card"><div class="kpi-label">Workers</div><div class="kpi-value">${stats.totalProviders}</div></div>
    <div class="kpi-card"><div class="kpi-label">Bookings</div><div class="kpi-value">${stats.totalBookings}</div></div>
    <div class="kpi-card"><div class="kpi-label">Revenue</div><div class="kpi-value">${stats.totalRevenue} EGP</div></div>
  `;

  $('#adminUsersTable').innerHTML = users
    .map(
      (u) => `
    <tr>
      <td><strong>${escapeHtml(u.name)}</strong></td>
      <td>${escapeHtml(u.email)}</td>
      <td>${u.role === 'provider' ? 'Worker' : u.role === 'customer' ? 'Client' : 'Admin'}</td>
      <td><span class="badge ${u.is_active ? 'badge-completed' : 'badge-cancelled'}">${
        u.is_active ? 'Active' : 'Disabled'
      }</span></td>
      <td style="text-align:right">
        ${
          u.id !== state.user.id
            ? `<button class="btn btn-ghost btn-xs" data-toggle-user="${u.id}">${
                u.is_active ? 'Disable' : 'Enable'
              }</button>`
            : '<span class="muted">Admin</span>'
        }
      </td>
    </tr>`
    )
    .join('');

  $$('[data-toggle-user]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.toggleAdminUser(Number(btn.dataset.toggleUser));
      await loadCategories();
      loadAdminDashboard();
    });
  });
}

// Strictly Separated Role Sign-In Helper
async function signInWithCredentials(email, password, targetView, expectedRole = '') {
  try {
    const payload = { email, password };
    if (expectedRole) payload.expectedRole = expectedRole;

    const { token, user } = await api.login(payload);
    api.setToken(token);
    state.user = user;
    updateAuthUI();
    showToast(`Signed in as ${user.role === 'provider' ? 'Worker' : user.role === 'customer' ? 'Client' : 'Admin'}: ${user.name}`, 'success');

    // Resume pending Client action if they clicked Book or Post Request before logging in
    if (user.role === 'customer' && state.pendingClientAction) {
      const pending = state.pendingClientAction;
      state.pendingClientAction = null;
      await switchView('explore');
      if (pending.type === 'book') openServiceDetail(pending.serviceId);
      if (pending.type === 'postRequest') openPostRequestModal();
      return;
    }

    if (targetView === null) return;
    if (targetView) await switchView(targetView);
    else if (user.role === 'provider') await switchView('provider');
    else if (user.role === 'admin') await switchView('admin');
    else await switchView('bookings');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Bind Events
function bindEvents() {
  $('#brandHome').addEventListener('click', (e) => {
    e.preventDefault();
    if (state.user?.role === 'provider') {
      state.providerTab = 'open';
      switchView('provider');
    } else {
      switchView('explore');
    }
  });

  // Top & Footer Separated Login Buttons
  $('#btnTopClientLogin')?.addEventListener('click', () => switchView('client-login'));
  $('#btnTopWorkerLogin')?.addEventListener('click', () => switchView('worker-login'));
  $('#btnFooterClientLogin')?.addEventListener('click', () => {
    if (state.user) {
      api.setToken(null);
      state.user = null;
      updateAuthUI();
    }
    switchView('client-login');
  });
  $('#btnFooterWorkerLogin')?.addEventListener('click', () => {
    if (state.user) {
      api.setToken(null);
      state.user = null;
      updateAuthUI();
    }
    switchView('worker-login');
  });
  $('#btnSwitchToWorkerLogin')?.addEventListener('click', () => switchView('worker-login'));
  $('#btnSwitchToClientLogin')?.addEventListener('click', () => switchView('client-login'));

  $('#btnCustomerBrowse')?.addEventListener('click', () => switchView('explore'));
  $('#btnToolbarPostRequest')?.addEventListener('click', openPostRequestModal);
  $('#btnCustomerPostRequest')?.addEventListener('click', openPostRequestModal);

  $('#postRequestForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api.createJobRequest({
        title: fd.get('title'),
        category_id: Number(fd.get('category_id')),
        budget: Number(fd.get('budget')),
        preferred_date: fd.get('preferred_date'),
        preferred_time: fd.get('preferred_time'),
        address: fd.get('address'),
        description: fd.get('description')
      });
      closeModal('postRequestModal');
      showToast('Request posted for workers!', 'success');
      state.customerTab = 'requests';
      switchView('bookings');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Theme
  $('#btnThemeToggle').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  // Search
  const searchInput = $('#searchInput');
  const clearBtn = $('#btnClearSearch');
  let timer = null;

  searchInput.addEventListener('input', (e) => {
    clearBtn?.classList.toggle('hidden', !e.target.value.trim());
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.searchQuery = e.target.value.trim();
      loadServices();
    }, 180);
  });

  clearBtn?.addEventListener('click', () => {
    searchInput.value = '';
    state.searchQuery = '';
    clearBtn.classList.add('hidden');
    loadServices();
  });

  // Sort & Saved Filter
  $('#sortSelect')?.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    loadServices();
  });

  $('#btnFavoritesFilter')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!state.user || state.user.role !== 'customer') {
      requireClientLogin();
      return;
    }
    state.favoritesOnly = !state.favoritesOnly;
    btn.classList.toggle('active-filter', state.favoritesOnly);
    loadServices();
  });

  // CLIENT LOGIN FORM & DEMO BUTTONS (strictly expectedRole: 'customer')
  $$('[data-client-email]').forEach((btn) => {
    btn.addEventListener('click', () =>
      signInWithCredentials(btn.dataset.clientEmail, 'customer123', 'bookings', 'customer')
    );
  });
  $('#customerLoginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    signInWithCredentials(fd.get('email'), fd.get('password'), 'bookings', 'customer');
  });
  $('#btnOpenCustomerRegister').addEventListener('click', () => {
    $('#registerForm').reset();
    $('#registerRoleInput').value = 'customer';
    $('#registerModalTitle').textContent = 'Create Client Account';
    const badge = $('#registerRoleBadge');
    badge.textContent = 'CLIENT ACCOUNT';
    badge.className = 'gate-badge client';
    $('#registerSubmitBtn').className = 'btn btn-primary btn-block';
    $('#specialtyGroup').classList.add('hidden');
    openModal('registerModal');
  });

  $$('#customerFilterTabs .seg-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.customerTab = tab.dataset.cfilter;
      renderCustomerPortal();
    });
  });

  // WORKER LOGIN FORM & DEMO BUTTONS (strictly expectedRole: 'provider')
  $$('[data-pro-email]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.providerTab = 'open';
      signInWithCredentials(btn.dataset.proEmail, 'provider123', 'provider', 'provider');
    });
  });
  $('#providerLoginForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    state.providerTab = 'open';
    signInWithCredentials(fd.get('email'), fd.get('password'), 'provider', 'provider');
  });
  $('#btnOpenProRegister').addEventListener('click', () => {
    $('#registerForm').reset();
    $('#registerRoleInput').value = 'provider';
    $('#registerModalTitle').textContent = 'Register as Worker';
    const badge = $('#registerRoleBadge');
    badge.textContent = 'WORKER ACCOUNT';
    badge.className = 'gate-badge worker';
    $('#registerSubmitBtn').className = 'btn btn-emerald btn-block';
    $('#specialtyGroup').classList.remove('hidden');
    openModal('registerModal');
  });

  // Admin Demo
  $('#btnDemoAdmin').addEventListener('click', () =>
    signInWithCredentials('admin@homecare.com', 'admin123', 'admin', 'admin')
  );

  // Register Submit
  $('#registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const role = fd.get('role');
    try {
      const { token, user } = await api.register({
        name: fd.get('name'),
        email: fd.get('email'),
        password: fd.get('password'),
        role,
        specialty: role === 'provider' ? fd.get('specialty') : '',
        phone: fd.get('phone'),
        address: fd.get('address')
      });
      api.setToken(token);
      state.user = user;
      updateAuthUI();
      closeModal('registerModal');
      showToast(`Welcome, ${user.name}!`, 'success');
      switchView(user.role === 'provider' ? 'provider' : 'bookings');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Logout (returns to clean guest state with separated Client Login & Worker Login buttons)
  $('#btnLogout').addEventListener('click', () => {
    const prevRole = state.user?.role;
    api.setToken(null);
    state.user = null;
    state.pendingClientAction = null;
    updateAuthUI();
    switchView(prevRole === 'provider' ? 'worker-login' : prevRole === 'customer' ? 'client-login' : 'explore');
    showToast('Logged out.', 'info');
  });

  // Profile Modal
  $('#btnOpenProfile').addEventListener('click', () => {
    if (!state.user) return;
    const form = $('#profileForm');
    form.elements.name.value = state.user.name || '';
    form.elements.phone.value = state.user.phone || '';
    form.elements.address.value = state.user.address || '';
    form.elements.specialty.value = state.user.specialty || '';
    form.elements.bio.value = state.user.bio || '';
    $('#profileSpecialtyGroup').classList.toggle('hidden', state.user.role !== 'provider');
    openModal('profileModal');
  });

  $('#profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const { user } = await api.updateProfile({
        name: fd.get('name'),
        phone: fd.get('phone'),
        address: fd.get('address'),
        specialty: fd.get('specialty'),
        bio: fd.get('bio')
      });
      state.user = user;
      updateAuthUI();
      closeModal('profileModal');
      showToast('Saved!', 'success');
      if (state.currentView === 'provider') renderProviderPortal();
      if (state.currentView === 'bookings') renderCustomerPortal();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Notifications
  $('#btnNotifications').addEventListener('click', (e) => {
    e.stopPropagation();
    $('#notifDropdown').classList.toggle('hidden');
  });
  $('#btnMarkAllRead').addEventListener('click', async (e) => {
    e.stopPropagation();
    await api.markAllNotificationsRead().catch(() => {});
    loadNotifications();
  });
  document.addEventListener('click', (e) => {
    if (!$('#notifWrapper')?.contains(e.target)) $('#notifDropdown')?.classList.add('hidden');
  });

  // Add / Edit Service
  $('#btnOpenAddService').addEventListener('click', () => {
    const form = $('#providerServiceForm');
    form.reset();
    form.elements.id.value = '';
    $('#providerServiceModalTitle').textContent = 'Add Service';
    openModal('providerServiceModal');
  });

  $('#providerServiceForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const id = fd.get('id');
    const payload = {
      title: fd.get('title'),
      category_id: Number(fd.get('category_id')),
      price: Number(fd.get('price')),
      duration_minutes: Number(fd.get('duration_minutes')),
      location: fd.get('location'),
      image_url: fd.get('image_url')?.toString().trim() || '',
      description: fd.get('description')
    };
    try {
      if (id) await api.updateService(Number(id), payload);
      else await api.createService(payload);
      closeModal('providerServiceModal');
      showToast('Service saved!', 'success');
      await loadCategories();
      state.providerTab = 'services';
      renderProviderPortal();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Rating Number Buttons
  $$('#starPicker .star-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = Number(btn.dataset.star);
      $('#reviewRatingInput').value = String(val);
      $$('#starPicker .star-btn').forEach((s) => s.classList.toggle('active', Number(s.dataset.star) === val));
    });
  });

  $('#reviewForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api.createReview({
        booking_id: Number(fd.get('booking_id')),
        rating: Number(fd.get('rating')),
        comment: fd.get('comment')
      });
      closeModal('reviewModal');
      showToast('Rated!', 'success');
      renderCustomerPortal();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Close Modals
  $$('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });
  $$('.modal-backdrop').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target === el) el.classList.add('hidden');
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $$('.modal-backdrop:not(.hidden)').forEach((m) => m.classList.add('hidden'));
  });
}

// Bootstrap
async function init() {
  initTheme();
  bindEvents();

  if (api.getToken()) {
    try {
      const { user } = await api.me();
      state.user = user;
    } catch {
      api.setToken(null);
    }
  }
  updateAuthUI();
  await loadCategories();

  const hash = window.location.hash.replace('#', '');
  if (['explore', 'client-login', 'worker-login', 'bookings', 'provider', 'admin'].includes(hash)) {
    await switchView(hash);
  } else if (state.user?.role === 'provider') {
    await switchView('provider');
  } else {
    await loadServices();
  }

  setInterval(() => {
    if (state.user && document.visibilityState === 'visible') loadNotifications();
  }, 25000);
}

init();
