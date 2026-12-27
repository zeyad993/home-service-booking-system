# HomeCare — Full-Stack Home Service Booking Platform

A full-stack **Home Service Booking Platform** for Cairo & Giza built with **Node.js + Express**, **SQLite (`node:sqlite` WAL)**, and a clean, fast **HTML5 / CSS3 / ES2025 SPA** (`Inter` + `Plus Jakarta Sans` + `Cairo`).

## Features

- **Services Marketplace (27 Services / 9 Categories / 9 Egyptian Specialists)**
  - Categories: `Plumbing`, `Electrical`, `AC & HVAC`, `Cleaning`, `Carpentry`, `Painting`, `Appliances`, `Alumetal & Locks`, and `Satellite & CCTV`
  - Live debounced search, sorting (`Top Rated`, `Lowest Price`, `Highest Price`, `Quickest`), saved favorites, and fixed EGP pricing with live technician time-slot availability
  - Authentic Egyptian technician photography stored locally in `frontend/images/`
- **Strictly Separated Auth (`Client Login` vs `Worker Login`)**
  - Dedicated `Client Login` and `Worker Login` portals and standalone role-scoped navigation bar
  - Server-side `expectedRole` enforcement blocks cross-role sign-in (`403 Forbidden`)
  - Separate registration flows (`Create Client Account` vs `Register as Worker` with trade specialty)
- **Customer Portal (`My Bookings` & `My Requests`)**
  - Book appointments with double-booking conflict protection (`409 Conflict`), promo codes (`WELCOME15`, `HOMECARE50`, `VIP20`), online payment (`card` / `wallet` / `cash`), reschedule, cancel with automatic refund status, two-way messaging, and 1–5 ratings
  - Post open job requests (`+ Post Request`), review incoming worker offers, and accept an offer with 1 click to convert it into a confirmed booking with chat
- **Worker Portal (`Find Work`, `My Jobs` & `My Services`)**
  - Browse open client job requests filtered by trade category (`Find Work`)
  - Send offers (`I Can Come`) with 1-click preset messages and custom proposed price
  - Step-by-step job progression (`Accept` → `Start` → `Complete`), client messaging, earnings KPIs, and full service listing management (`Add`, `Edit`, `Pause/Activate`, `Delete`)
- **Admin Console & Hardened Backend**
  - Platform KPIs, user enable/disable controls, category & promo management APIs
  - Security headers (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`), auth rate limiting, `100kb` JSON cap, async `bcryptjs`, `HS256`-pinned JWTs, HTTP(S) URL validation, parameterized SQLite queries, and automated integration tests (`node:test`)

## API Endpoints

- `GET /api/health`
- `/api/auth` — `POST /register`, `POST /login` (supports `expectedRole`), `GET /me`, `PUT /me`, `PUT /password`
- `/api/services` — `GET /categories`, `GET /`, `GET /:id`, `GET /:id/availability`, `POST /:id/favorite`, `POST /`, `PUT /:id`, `DELETE /:id`
- `/api/bookings` — `GET /`, `GET /:id`, `POST /`, `PATCH /:id/status`, `PATCH /:id/reschedule`, `PATCH /:id/pay`, `GET /:id/messages`, `POST /:id/messages`
- `/api/requests` — `GET /` (open requests or `?mine=true`), `POST /`, `POST /:id/offers`, `POST /:id/offers/:offerId/accept`, `PATCH /:id/cancel`
- `/api/reviews` — `POST /`, `PATCH /:id/reply`
- `/api/notifications` — `GET /`, `PATCH /:id/read`, `PATCH /read-all`
- `/api/promos` — `POST /validate`
- `/api/admin` — `GET /stats`, `GET /users`, `PATCH /users/:id/toggle`, `POST /categories`, `GET /promos`, `POST /promos`, `PATCH /promos/:id/toggle`

## Database

The SQLite schema and auto-seeding live in:
- `backend/config/db.js` — creates all tables (`users`, `categories`, `services`, `bookings`, `reviews`, `favorites`, `promo_codes`, `booking_messages`, `notifications`, `job_requests`, `job_offers`) with WAL mode and foreign keys enabled.
- `backend/utils/seed.js` — automatically seeds demo accounts, 9 categories, 27 services, promo codes, sample bookings/reviews/messages, and open job requests on first run.

## Quick Start

```bash
cd backend
npm install
npm test      # Runs the automated API & security test suite (8/8)
npm start     # Starts server & auto-seeds SQLite at http://localhost:5000
```

## Demo Accounts

| Portal / Role | Name | Email | Password |
| --- | --- | --- | --- |
| Client | Zeyad Mohamed | `customer@homecare.com` | `customer123` |
| Client | Nourhan Adel | `nourhan@homecare.com` | `customer123` |
| Worker (Plumber & HVAC) | Ahmed Hassan | `provider@homecare.com` | `provider123` |
| Worker (Electrician & Smart Home) | Karim Mansour | `karim@homecare.com` | `provider123` |
| Worker (Appliances) | Mostafa Abdelrahman | `mostafa.pro@homecare.com` | `provider123` |
| Worker (AC & Refrigeration) | Mahmoud El-Shazly | `mahmoud@homecare.com` | `provider123` |
| Worker (Carpenter & Kitchens) | Hassan El-Naggar | `hassan@homecare.com` | `provider123` |
| Worker (Painting & Finishing) | Tarek El-Masry | `tarek@homecare.com` | `provider123` |
| Worker (Alumetal, Locks & Satellite) | Yasser Gomaa | `yasser@homecare.com` | `provider123` |
| Worker (Cleaning & Detailing) | Sara El-Sayed | `sara@homecare.com` | `provider123` |
| Worker (Deep Cleaning) | Heba Farouk | `heba@homecare.com` | `provider123` |
| Admin | System Admin | `admin@homecare.com` | `admin123` |
