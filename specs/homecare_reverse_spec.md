# HomeCare — Reverse Specification & Gap Analysis (`spec-miner`)

## 1. System Overview & Baseline Stack
- **Repository**: `https://github.com/zeyad993/home-service-booking-system`
- **Runtime & Backend**: Node.js (`v22+`, tested on `v25.9.0`), Express `4.21.2`, built-in `node:sqlite` (`DatabaseSync` with WAL & foreign keys), `bcryptjs`, `jsonwebtoken`, `cors`, `dotenv`.
- **Frontend**: Vanilla HTML5 / CSS3 / ES2025 SPA served statically by Express from `frontend/`.
- **Roles**: `customer`, `provider`, `admin`.

## 2. Module Map
| Layer | File | Responsibility |
|-------|------|----------------|
| Server Entry | `backend/server.js` | Express bootstrap, static file hosting, SPA fallback, auto-seeding |
| Data Layer | `backend/config/db.js` | SQLite schema (`users`, `categories`, `services`, `bookings`, `reviews`) & indexes |
| Auth Middleware | `backend/middleware/auth.js` | Bearer JWT verification + `authorize(...roles)` guard |
| Auth Routes | `backend/routes/auth.js` | `POST /register`, `POST /login`, `GET /me`, `PUT /me` |
| Service Routes | `backend/routes/services.js` | `GET /categories`, `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` |
| Booking Routes | `backend/routes/bookings.js` | `GET /`, `POST /`, `PATCH /:id/status`, `PATCH /:id/pay` |
| Review Routes | `backend/routes/reviews.js` | `POST /`, `GET /service/:serviceId` |
| Admin Routes | `backend/routes/admin.js` | `GET /stats`, `GET /users`, `PATCH /users/:id/toggle` |
| Frontend SPA | `frontend/index.html`, `js/api.js`, `js/app.js`, `css/styles.css` | Explore, My Bookings, Provider Studio, Admin Console views + modals |

## 3. Observed Requirements (EARS Format)
- **REQ-01 (Ubiquitous)**: The API shall authenticate protected requests using an `Authorization: Bearer <jwt>` header and reject deactivated users (`is_active = 0`) with HTTP `403`.
- **REQ-02 (Event-driven)**: When a user registers, the system shall allow only `customer` or `provider` roles (preventing self-registration as `admin`).
- **REQ-03 (State-driven)**: While browsing services publicly, the system shall return available services enriched with category metadata and provider details.
- **REQ-04 (Event-driven)**: When a customer books an available service, the system shall snapshot `service.price` into `bookings.total_price` with status `pending` and payment status `unpaid`.
- **REQ-05 (Event-driven)**: When a booking is cancelled after payment (`payment_status = 'paid'`), the system shall transition `payment_status` to `'refunded'`.
- **REQ-06 (State-driven)**: While a booking is in `completed` status, the owning customer shall be permitted to submit at most one 1–5 integer review, triggering recalculation of `services.rating_avg` and `services.rating_count`.

## 4. Discovered Bugs, Security Vulnerabilities & Functional Gaps

### Security & Correctness Findings (`security-reviewer` & `code-reviewer`)
1. **FIND-001 (High — Hardcoded Fallback Secret & Algorithm Pinning)**: `backend/middleware/auth.js` falls back to `'home_service_booking_super_secret_key'` and calls `jwt.verify` without `algorithms: ['HS256']`.
2. **FIND-002 (High — Stored XSS / Unsafe URL Scheme in `image_url`)**: `POST /api/services` and `PUT /api/services/:id` accept arbitrary `image_url` strings without validating HTTP(S) protocols.
3. **FIND-003 (High — Missing Rate Limiting, Security Headers & Body Size Limits)**: `backend/server.js` lacks rate limiting on `/api/auth/*`, security headers (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`), and JSON body size limits.
4. **FIND-004 (Medium — Deactivated Provider Leak)**: `GET /api/services` and `POST /api/bookings` do not verify `users.is_active = 1` on the service's provider, exposing and allowing bookings for disabled providers.
5. **FIND-005 (Medium — Unauthenticated `includeUnavailable=true` Bypass)**: Any anonymous caller can list paused/unavailable services via `GET /api/services?includeUnavailable=true`.
6. **FIND-006 (Medium — Unconstrained Booking State Machine & Double Booking)**:
   - Providers/admins can move `completed` or `cancelled` bookings backwards to `pending` or `in_progress`.
   - No double-booking check prevents two customers from booking the same provider at the exact same `scheduled_date` and `scheduled_time`.
   - Server does not validate `scheduled_date` format or reject dates in the past.
7. **FIND-007 (Low — Synchronous Event-Loop Blocking & `NaN` Coercion)**: `bcrypt.hashSync`/`compareSync` block the Node event loop; `Number("abc")` produces `NaN`, bypassing `< 0` comparisons; non-integer ratings (e.g., `4.5`) are not validated with `Number.isInteger`.

### Product & UX Gaps
- `PUT /api/auth/me` exists on the backend, yet the frontend has **no Profile & Password Settings UI**.
- No **time-slot availability check**, **booking rescheduling**, **promo codes / checkout breakdown**, or **printable booking receipt**.
- No **saved/favorite services**, **sorting**, **rating/location filters**, **dark mode**, **in-app notifications**, **booking chat/messages**, **provider replies to reviews**, or **admin category/promo management**.
- Zero **automated unit/integration tests** exist in the repository.
