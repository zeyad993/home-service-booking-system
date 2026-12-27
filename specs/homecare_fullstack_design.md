# HomeCare v2 — Full-Stack Architecture & Three-Perspective Design (`architecture-designer` + `fullstack-guardian`)

## 1. Architecture Diagram

```mermaid
flowchart TD
    Browser["Responsive Web SPA (HTML5 / CSS3 / ES2025)\nLight & Dark Mode • Accessible Modals & Drawers"]
    API["Express API Gateway (server.js / app.js)\nSecurity Headers • JSON 100kb Limit • Auth Rate Limiter"]

    Browser -->|REST JSON + Bearer JWT| API

    subgraph Backend["Modular Express Backend"]
        AuthM["Auth & RBAC Middleware\nHS256 JWT • Active Account Check"]
        Valid["Input Validation & Sanitization\nStrict Type, URL, Date & Enum Guards"]
        AuthR["/api/auth\nRegister • Login • Profile • Password"]
        SvcR["/api/services\nCatalog • Sort/Filter • Availability • Favorites"]
        BookR["/api/bookings\nConflict Check • State Machine • Reschedule • Pay • Chat"]
        RevR["/api/reviews\nCustomer Reviews • Provider Replies"]
        NotifR["/api/notifications\nUnread Feed • Mark Read"]
        PromoR["/api/promos\nValidate Promo Codes"]
        AdminR["/api/admin\nAnalytics • Users • Categories • Promos • Bookings"]
    end

    API --> AuthM --> Valid
    Valid --> AuthR & SvcR & BookR & RevR & NotifR & PromoR & AdminR

    DB[("SQLite WAL Database (node:sqlite)\nusers • categories • services • bookings\nreviews • favorites • promo_codes\nbooking_messages • notifications")]
    AuthR & SvcR & BookR & RevR & NotifR & PromoR & AdminR --> DB
```

## 2. Architecture Decision Records (ADRs)

### ADR-001: Keep Built-in `node:sqlite` with WAL Mode and Exportable Express `app`
- **Status**: Accepted
- **Context**: The starter repository uses Node's built-in `node:sqlite` (`DatabaseSync`) with zero native compilation dependencies, making local runs and testing instant on Windows. However, `server.js` immediately starts listening on import and lacks schema tables for notifications, messages, favorites, and promo codes.
- **Decision**: Separate Express app creation (`backend/app.js`) from HTTP listener startup (`backend/server.js`), support configurable `DB_PATH` (including isolated temp DBs for `node:test`), and extend the relational schema idempotently with `favorites`, `promo_codes`, `booking_messages`, `notifications`, and safe `ALTER TABLE` migrations for new columns (`discount_amount`, `promo_code`, `payment_method`, `provider_reply`).
- **Consequences**: Zero external database server required; 100% deterministic integration tests via `node --test`; backward-compatible with existing `database.sqlite` files.

### ADR-002: Progressive Vanilla SPA Upgrade Without Fragile Build Chains
- **Status**: Accepted
- **Context**: The existing frontend is a zero-build static SPA served directly by Express (`http://localhost:5000`), giving instant startup and zero bundler bloat.
- **Decision**: Enhance the SPA architecture cleanly with modular UI views, accessible keyboard/ARIA interactions, theme persistence (Light/Dark), rich filtering & sorting, live provider time-slot availability, promo code checkout + printable invoice, booking timeline & two-way chat drawer, notifications center, profile/password management, provider review replies, and expanded admin controls.

## 3. Three-Perspective Feature Design (`fullstack-guardian`)

### A. Backend Perspective
1. **Catalog, Sorting, Availability & Favorites (`/api/services`)**:
   - Filters: `search`, `category`, `minPrice`, `maxPrice`, `minRating`, `location`, `sort` (`rating`, `price_asc`, `price_desc`, `newest`, `popular`), `favoritesOnly`.
   - Enforces `u.is_active = 1` on public queries; restricts `includeUnavailable=true` to authenticated owner providers or admins.
   - `GET /api/services/:id/availability?date=YYYY-MM-DD`: Returns standard slots (`09:00`, `11:00`, `14:00`, `16:00`, `18:00`, `20:00`) marked `available: true/false` based on active bookings for that provider.
   - `GET /api/services/favorites/ids` & `POST /api/services/:id/favorite`: Toggle saved services per user.
2. **Bookings, Promo Checkout, State Machine, Rescheduling & Chat (`/api/bookings`, `/api/promos`)**:
   - `POST /api/promos/validate`: Validates promo code (`WELCOME15`, `HOMECARE50`, etc.), checks expiry, min order, and active status, and computes discount.
   - `POST /api/bookings`: Validates future/today `YYYY-MM-DD` date, valid time slot, active provider, **rejects double-booked provider slots** (`HTTP 409`), applies optional validated promo code (`subtotal_price`, `discount_amount`, `total_price`), creates notification for provider.
   - Strict State Machine (`PATCH /api/bookings/:id/status`):
     - `pending` -> `confirmed` | `cancelled`
     - `confirmed` -> `in_progress` | `completed` | `cancelled`
     - `in_progress` -> `completed` | `cancelled`
     - `completed` / `cancelled` -> terminal (no backward transitions!)
   - `PATCH /api/bookings/:id/reschedule`: Allows customer (or admin) to reschedule `pending`/`confirmed` bookings after checking provider slot availability.
   - `PATCH /api/bookings/:id/pay`: Records `payment_method` (`card`, `wallet`, `cash`) and marks `paid`, notifying provider.
   - `GET /api/bookings/:id/messages` & `POST /api/bookings/:id/messages`: Scoped two-way messaging between booking customer, assigned provider, and admin.
3. **Reviews & Provider Replies (`/api/reviews`)**:
   - Strict integer 1–5 rating check; notifies provider on new review.
   - `PATCH /api/reviews/:id/reply`: Allows the service's provider (or admin) to post an official reply to a customer review.
4. **Profile, Password & Notifications (`/api/auth`, `/api/notifications`)**:
   - `PUT /api/auth/me` (update name, phone, address, bio) & `PUT /api/auth/password` (verify `currentPassword` async via bcrypt, hash `newPassword` with 10+ rounds).
   - `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`.
5. **Admin Operations (`/api/admin`)**:
   - Extended analytics (revenue, status breakdown, category breakdown, active promo count).
   - User search/role filtering & activation toggle.
   - Category creation (`POST /api/admin/categories`) & Promo code CRUD (`GET /api/admin/promos`, `POST /api/admin/promos`, `PATCH /api/admin/promos/:id/toggle`).

### B. Frontend Perspective
- **Modern Design System**: Refined typography, glassmorphism hero, responsive mobile navigation menu, **Dark / Light theme toggle**, skeleton/empty states, and smooth modals.
- **Explore & Favorites**: Search bar + Sort dropdown + Location & Min-Rating filters + Max Price + Saved/Favorites pill filter + Heart toggle on every card.
- **Interactive Booking & Checkout Modal**: Live date picker that fetches `/api/services/:id/availability` and renders clickable time-slot chips (disabling booked slots), promo code input with instant discount calculation, payment method selector, and provider bio + reviews with provider replies.
- **Booking Workspace & Receipt Modal**: Visual 4-step progress tracker, two-way customer/provider message thread, reschedule modal, payment modal, and printable receipt view.
- **Notifications Bell & Profile Modal**: Unread counter badge in navbar, dropdown notification list with "Mark all read", and user profile + password settings modal.
- **Upgraded Provider Studio & Admin Console**: Provider booking status tabs, review reply actions, revenue metrics; Admin category creator, promo code manager, user search/filter, and platform booking oversight.

### C. Security Checklist (`secure-code-guardian`)
- [x] **Auth**: Async `bcryptjs.hash` / `bcryptjs.compare`; JWT pinned to `HS256`; no hardcoded weak production fallback (auto-generates strong runtime secret if `.env` omitted in dev, or reads `.env`).
- [x] **Authz (IDOR Prevention)**: Every booking, message, notification, review reply, and service mutation verifies resource ownership (`customer_id`, `provider_id`, or `admin`). `includeUnavailable` restricted to authorized owner/admin.
- [x] **Input Validation**: Parameterized SQLite prepared statements everywhere; strict finite number/integer checks (`Number.isFinite`, `Number.isInteger`); `image_url` restricted to `http://`, `https://`, or empty; string length limits enforced; JSON body capped at `100kb`.
- [x] **Output Encoding & Headers**: All dynamic DOM strings escaped via `escapeHtml()` (including single quotes `'`); security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Content-Security-Policy`) set on every response.
- [x] **Rate Limiting**: Dedicated sliding-window IP rate limiter on `/api/auth/login` and `/api/auth/register` (configurable for tests).
