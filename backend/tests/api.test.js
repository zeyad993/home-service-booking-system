process.env.DB_PATH = ':memory:';
process.env.JWT_SECRET = 'test_secret_key_for_homecare_suite_32chars_min';
process.env.AUTH_RATE_LIMIT_MAX = '100';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { seedIfEmpty } = require('../utils/seed');
const { app } = require('../app');

let server;
let baseUrl;

async function req(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, data };
}

function futureDate(days = 5) {
  const d = new Date(Date.now() + days * 86400000);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-');
}

describe('HomeCare v2 Full-Stack API & Security Suite', () => {
  let customerToken;
  let providerToken;
  let adminToken;
  let createdBookingId;

  before(async () => {
    seedIfEmpty();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('sets security headers and serves health check', async () => {
    const res = await req('/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.ok(res.headers.get('content-security-policy'));
  });

  it('authenticates customer, provider, and admin and blocks admin role escalation on register', async () => {
    const reg = await req('/auth/register', {
      method: 'POST',
      body: { name: 'Escalation Test', email: 'esc@test.com', password: 'password123', role: 'admin' }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.user.role, 'customer');

    const proReg = await req('/auth/register', {
      method: 'POST',
      body: {
        name: 'Mostafa Electrician',
        email: 'mostafa@test.com',
        password: 'password123',
        role: 'provider',
        specialty: 'Electrician'
      }
    });
    assert.equal(proReg.status, 201);
    assert.equal(proReg.data.user.role, 'provider');
    assert.equal(proReg.data.user.specialty, 'Electrician');

    const cLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'customer@homecare.com', password: 'customer123' }
    });
    const pLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'provider@homecare.com', password: 'provider123' }
    });
    const aLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'admin@homecare.com', password: 'admin123' }
    });

    assert.equal(cLogin.status, 200);
    assert.equal(pLogin.status, 200);
    assert.equal(aLogin.status, 200);

    // Ensure separated Client vs Worker login blocks cross-role sign-in
    const workerInClientPortal = await req('/auth/login', {
      method: 'POST',
      body: { email: 'provider@homecare.com', password: 'provider123', expectedRole: 'customer' }
    });
    assert.equal(workerInClientPortal.status, 403);

    const clientInWorkerPortal = await req('/auth/login', {
      method: 'POST',
      body: { email: 'customer@homecare.com', password: 'customer123', expectedRole: 'provider' }
    });
    assert.equal(clientInWorkerPortal.status, 403);

    customerToken = cLogin.data.token;
    providerToken = pLogin.data.token;
    adminToken = aLogin.data.token;
  });

  it('supports profile update and password change', async () => {
    const upd = await req('/auth/me', {
      method: 'PUT',
      token: customerToken,
      body: { phone: '+20 111 999 8888', bio: 'Updated bio' }
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.data.user.phone, '+20 111 999 8888');

    const badPw = await req('/auth/password', {
      method: 'PUT',
      token: customerToken,
      body: { currentPassword: 'wrong', newPassword: 'newpassword123' }
    });
    assert.equal(badPw.status, 401);
  });

  it('blocks javascript: XSS URLs in service creation and allows valid services', async () => {
    const xss = await req('/services', {
      method: 'POST',
      token: providerToken,
      body: {
        category_id: 1,
        title: 'XSS Test',
        description: 'Desc',
        price: 250,
        duration_minutes: 60,
        image_url: 'javascript:alert(1)'
      }
    });
    assert.equal(xss.status, 400);

    const ok = await req('/services', {
      method: 'POST',
      token: providerToken,
      body: {
        category_id: 1,
        title: 'Tankless Heater Install',
        description: 'Certified installation',
        price: 650,
        duration_minutes: 90,
        image_url: 'https://images.unsplash.com/photo-1585704032915-c3400ca199e7'
      }
    });
    assert.equal(ok.status, 201);
  });

  it('toggles favorites, checks live slot availability, applies promo codes, and prevents double-booking', async () => {
    const fav = await req('/services/1/favorite', { method: 'POST', token: customerToken });
    assert.equal(fav.status, 200);

    const date = futureDate(7);
    const promo = await req('/promos/validate', {
      method: 'POST',
      token: customerToken,
      body: { code: 'HOMECARE50', subtotal: 350 }
    });
    assert.equal(promo.status, 200);
    assert.equal(promo.data.discountAmount, 50);
    assert.equal(promo.data.totalPrice, 300);

    const b1 = await req('/bookings', {
      method: 'POST',
      token: customerToken,
      body: {
        service_id: 1,
        scheduled_date: date,
        scheduled_time: '11:00',
        address: 'Villa 22, New Cairo',
        promo_code: 'HOMECARE50'
      }
    });
    assert.equal(b1.status, 201);
    assert.equal(b1.data.booking.total_price, 300);
    createdBookingId = b1.data.booking.id;

    // Same provider + same date + same time must return 409 Conflict
    const b2 = await req('/bookings', {
      method: 'POST',
      token: customerToken,
      body: {
        service_id: 1,
        scheduled_date: date,
        scheduled_time: '11:00',
        address: 'Another Villa, New Cairo'
      }
    });
    assert.equal(b2.status, 409);

    const avail = await req(`/services/1/availability?date=${date}`);
    assert.equal(avail.status, 200);
    const slot11 = avail.data.slots.find((s) => s.time === '11:00');
    assert.equal(slot11.available, false);
  });

  it('enforces booking state machine, rescheduling, payment, chat, reviews, provider reply, and notifications', async () => {
    // Invalid jump: pending -> completed must fail
    const badJump = await req(`/bookings/${createdBookingId}/status`, {
      method: 'PATCH',
      token: providerToken,
      body: { status: 'completed' }
    });
    assert.equal(badJump.status, 400);

    // Reschedule to 16:00
    const resched = await req(`/bookings/${createdBookingId}/reschedule`, {
      method: 'PATCH',
      token: customerToken,
      body: { scheduled_date: futureDate(7), scheduled_time: '16:00' }
    });
    assert.equal(resched.status, 200);
    assert.equal(resched.data.booking.scheduled_time, '16:00');

    // Pay with wallet
    const pay = await req(`/bookings/${createdBookingId}/pay`, {
      method: 'PATCH',
      token: customerToken,
      body: { payment_method: 'wallet' }
    });
    assert.equal(pay.status, 200);
    assert.equal(pay.data.booking.payment_status, 'paid');
    assert.equal(pay.data.booking.payment_method, 'wallet');

    // Two-way chat message
    const msg = await req(`/bookings/${createdBookingId}/messages`, {
      method: 'POST',
      token: customerToken,
      body: { message: 'Please call at gate 3.' }
    });
    assert.equal(msg.status, 201);

    // Valid transitions: pending -> confirmed -> in_progress -> completed
    for (const nextStatus of ['confirmed', 'in_progress', 'completed']) {
      const st = await req(`/bookings/${createdBookingId}/status`, {
        method: 'PATCH',
        token: providerToken,
        body: { status: nextStatus }
      });
      assert.equal(st.status, 200);
    }

    // Cannot move terminal completed back to pending
    const backward = await req(`/bookings/${createdBookingId}/status`, {
      method: 'PATCH',
      token: providerToken,
      body: { status: 'pending' }
    });
    assert.equal(backward.status, 400);

    // Submit review & provider reply
    const rev = await req('/reviews', {
      method: 'POST',
      token: customerToken,
      body: { booking_id: createdBookingId, rating: 5, comment: 'Top notch work!' }
    });
    assert.equal(rev.status, 201);

    const rep = await req(`/reviews/${rev.data.review.id}/reply`, {
      method: 'PATCH',
      token: providerToken,
      body: { reply: 'Always happy to help!' }
    });
    assert.equal(rep.status, 200);
    assert.equal(rep.data.review.provider_reply, 'Always happy to help!');

    // Notifications check
    const notifs = await req('/notifications', { token: providerToken });
    assert.equal(notifs.status, 200);
    assert.ok(notifs.data.notifications.length > 0);
  });

  it('enforces admin RBAC and supports category & promo management', async () => {
    const forbidden = await req('/admin/stats', { token: customerToken });
    assert.equal(forbidden.status, 403);

    const cat = await req('/admin/categories', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Gardening', icon: '🪴', description: 'Lawn and plant care' }
    });
    assert.equal(cat.status, 201);

    const promo = await req('/admin/promos', {
      method: 'POST',
      token: adminToken,
      body: { code: 'SPRING25', discount_type: 'percent', discount_value: 25, min_order: 200 }
    });
    assert.equal(promo.status, 201);
  });

  it('supports customer job requests, worker "I can come" offers, and accepting into a confirmed booking', async () => {
    const postReq = await req('/requests', {
      method: 'POST',
      token: customerToken,
      body: {
        category_id: 1,
        title: 'Urgent Bathroom Faucet Leak',
        description: 'Need plumber today with spare cartridge.',
        address: 'Villa 14, New Cairo',
        preferred_date: futureDate(3),
        preferred_time: '14:00',
        budget: 400
      }
    });
    assert.equal(postReq.status, 201);
    const reqId = postReq.data.request.id;

    // Worker sees open job requests when looking for work
    const openFeed = await req('/requests', { token: providerToken });
    assert.equal(openFeed.status, 200);
    assert.ok(openFeed.data.requests.some((r) => r.id === reqId));

    // Worker sends offer ("I can come")
    const offerRes = await req(`/requests/${reqId}/offers`, {
      method: 'POST',
      token: providerToken,
      body: {
        proposed_price: 380,
        message: 'أنا متاح وأقدر آجي في الميعاد المحدد ومعايا كل العدد.'
      }
    });
    assert.equal(offerRes.status, 201);
    const offerId = offerRes.data.offer.id;

    // Customer views their requests + incoming offers and accepts the worker
    const mineRes = await req('/requests?mine=true', { token: customerToken });
    assert.equal(mineRes.status, 200);
    const targetReq = mineRes.data.requests.find((r) => r.id === reqId);
    assert.equal(targetReq.offers.length, 1);

    const acceptRes = await req(`/requests/${reqId}/offers/${offerId}/accept`, {
      method: 'POST',
      token: customerToken
    });
    assert.equal(acceptRes.status, 200);
    assert.ok(acceptRes.data.bookingId > 0);

    // Confirm a real booking + initial chat message were created
    const bkRes = await req(`/bookings/${acceptRes.data.bookingId}`, { token: customerToken });
    assert.equal(bkRes.status, 200);
    assert.equal(bkRes.data.booking.status, 'confirmed');
    assert.equal(bkRes.data.booking.service_title, 'Urgent Bathroom Faucet Leak');
    assert.equal(bkRes.data.booking.total_price, 380);
    assert.equal(bkRes.data.booking.message_count, 1);
  });
});
