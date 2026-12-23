# FlipiBook — Auth, Security & Redis Restructuring Reference

This document records **every new file created** and **every existing file modified** during the Auth & Redis v2 restructuring on branch `murugan`, along with their purpose, key exports/behaviors, and operational reference for future maintenance.

---

## 1. High-Level Summary of What Changed

| Area | Before | After |
| - | - | - |
| **Access Token & Separation** | 1h RS256 token; `verifyToken` accepted refresh tokens as access credentials | Default **15m** RS256 access tokens (`type: "access"`, pinned `iss`/`aud`), capped at **7-day** absolute session deadline; `refreshToken` rejected on all protected routes |
| **Verify vs Refresh** | `GET /api/auth/verify` mutated `LoginLog`, minted new access tokens on GET, and auto-created sessions | `GET /api/auth/verify` is **read-only**; `POST /api/auth/refresh` performs transactional MongoDB rotation with **strict replay revocation** before returning `401` |
| **Gateway & Microservice Trust** | Hardcoded admin secret fallback; raw `x-user-email` / `x-gateway-authenticated` trusted without signature | API Gateway strips untrusted headers, queries MongoDB primary via Auth Service when Redis misses (`503` on outage), and attaches **HMAC-SHA256** signed headers |
| **CSRF & Cookies** | No double-submit CSRF token; refresh cookie sent on `/` | Added `flipibook_csrf` cookie + `X-CSRF-Token` validation and `Origin`/`Referer` enforcement; `refreshToken` cookie scoped to `path: "/api/auth"` |
| **Redis Isolation & Atomicity** | Embedded Redis credentials in Compose; global unscoped keys & Pub/Sub; non-atomic `incr` + `expire`; aggregate job slot counters | Removed embedded Compose credentials; namespaced `fb:<env>:` keys & channels; atomic Lua rate limiting (`ttl < 0` repair); atomic ZSET per-job renewable leases + MongoDB durable job persistence |
| **Ownership / IDOR Fixes** | `getPublicBook`, `threedModelController`, `adminAuthMiddleware`, and `profileController` trusted query/header emails | User/admin identity extracted strictly from verified tokens / HMAC-signed gateway headers |

---

## 2. New Files Created (12 Files)

### Backend Shared Utilities & Security Middlewares

1. **`Backend/shared/utils/securityConfig.js`**
   - **Purpose:** Centralizes secret resolution, Redis TLS setup, and API Gateway-to-microservice HMAC header trust.
   - **Key Functionality:**
     - Reads environment variables or Docker Swarm `_FILE` secrets (`readSecretEnv`) without hardcoded fallbacks.
     - `getRedisUrl()`, `getRedisTlsOptions(redisUrl)` (supports `rediss://` and custom CA/cert/key).
     - `getAdminJwtSecret()` and `getGatewayInternalSecret()` (fail-fast in `NODE_ENV=production` when missing).
     - `GATEWAY_IDENTITY_HEADERS` list & `stripUntrustedIdentityHeaders(headers)`.
     - `signGatewayIdentity(identity)` & `verifyGatewayIdentityHeaders(headers, maxSkewMs = 60000)` using HMAC-SHA256 and timing-safe comparison.

2. **`Backend/shared/utils/jwtContract.js`**
   - **Purpose:** Single source of truth for RS256 and Admin HS256 JWT signing and verification contracts.
   - **Key Functionality:**
     - Configurable `ACCESS_TOKEN_TTL` (`15m` default), `SESSION_MAX_AGE_DAYS` (`7` days default), `JWT_ISSUER` (`flipibook-auth`), `JWT_AUDIENCE` (`flipibook-api`), and `REVOCATION_TTL_SEC` (`3720s`).
     - `signAccessToken()` (caps `exp` at `absoluteExpiresAt`, sets `type: 'access'`, random `jti`).
     - `signRefreshToken()` (sets `type: 'refresh'`, unique `jti`, `familyId = sessionId`, capped at `absoluteExpiresAt`).
     - `verifyAccessToken()` / `verifyRefreshToken()` (pins `RS256`, checks `iss`/`aud`, rejects wrong `type`, rejects `alg: none` or HS256 key confusion).
     - `verifyAdminToken()` (pins `HS256` against configured `ADMIN_JWT_SECRET`).
     - `attachTrustedGatewayIdentity(req)` (hydrates `req.user` only when `verifyGatewayIdentityHeaders` succeeds).

3. **`Backend/shared/redisKeys.js`**
   - **Purpose:** Prevents cross-environment Redis key and Pub/Sub channel collisions (`prod` vs `test` vs `dev`).
   - **Key Functionality:**
     - `resolveNamespace()` builds prefix `fb:<env>`.
     - Key builders: `revokedSessionKey(sid)`, `legacyRevokedSessionKey(sid)`, `subGuardKey(canonicalUserId)`, `rateLimitKey(scope, identifier)` (hashes emails/identifiers via SHA-256 so PII/emails never appear in Redis keys).
     - Queue keys: `translationGlobalSetKey()`, `translationUserSetKey(userKey)`, `translationJobKey(jobId)`, `extractionJobKey(jobId)`.
     - Pub/Sub channels: `realtimeChannel()`, `jobUpdateChannel(jobId)`, `jobUpdatePattern()`.

4. **`Backend/shared/middlewares/csrfMiddleware.js`**
   - **Purpose:** Protects cookie-authenticated state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) against CSRF.
   - **Key Functionality:**
     - Validates `Origin` / `Referer` against allowed origins (`createCsrfMiddleware`).
     - Enforces timing-safe match between `flipibook_csrf` cookie (`CSRF_COOKIE_NAME`) and `X-CSRF-Token` request header (`CSRF_HEADER_NAME`) on cookie-authenticated mutations (exempting machine webhooks `/api/payment/checkout/webhook`, `/api/analytics/`, and public pre-auth credential submits).

5. **`Backend/shared/middlewares/createServiceAuthMiddleware.js`**
   - **Purpose:** Eliminates duplicated authentication boilerplate across microservices.
   - **Key Functionality:**
     - `createServiceAuthMiddleware({ serviceName, unauthMessage, resolveUser, allowAdminSession, getAdminSessionFn })` returns `{ parseAuthToken, authenticateUser, optionalAuth }`.
     - Trusts gateway headers only via `attachTrustedGatewayIdentity(req)` HMAC verification; otherwise verifies RS256 access tokens directly via `verifyAccessToken` and checks Redis revocation (`revokedSessionKey` / `legacyRevokedSessionKey`).

6. **`Backend/shared/metrics.js`**
   - **Purpose:** Lightweight in-process observability metrics (zero user/session IDs in labels).
   - **Key Functionality:** Tracks `counters`, `gauges`, and bounded rolling `p50`/`p95`/`p99` latencies (`incCounter`, `setGauge`, `observeLatency`, `snapshot`, `reset`) exposed via Gateway `/health/ready`.

### Auth Service Session Rotation

7. **`Backend/services/auth-service/src/services/sessionRotationService.js`**
   - **Purpose:** Executes atomic refresh token rotation and strict replay detection.
   - **Key Functionality:**
     - `runInSessionTransaction()` runs inside a MongoDB transaction on replica sets with bounded write-conflict retries (or atomic conditional updates in standalone dev).
     - `rotateRefreshSession()` verifies refresh JWT + SHA-256 `tokenHash`, detects reused (`status === 'USED'`) or replaced (`currentTokenHash` mismatch) tokens, commits `REVOKED` status to both `LoginLog` and all session `RefreshToken` docs *before* returning `401 REFRESH_TOKEN_REPLAY`, publishes Redis revocation markers + `session_revoked` Pub/Sub SSE event via `publishSessionRevocation()`, or returns `503 SESSION_STORE_UNAVAILABLE` on store failure without clearing client cookies.

### Environment, Migration & Test Files

8. **`Backend/.env.example`**
   - **Purpose:** Placeholder-only backend configuration template (zero real credentials or secrets) documenting required env vars.

9. **`Backend/scripts/migrate_auth_redis_v2.js`**
   - **Purpose:** Additive, idempotent database migration and preflight audit script (`--dry-run` / `--apply`).
   - **Key Functionality:** Inspects duplicate `tokenHash`, `jti`, `sessionId`, backfills `status`, `familyId`, and `absoluteExpiresAt`, expires stale sessions, and creates required unique/TTL indexes on `refreshtokens`, `translationjobs`, and `extractionjobs`.

10. **`Backend/tests/baseline.characterization.test.js`**
    - **Purpose:** Baseline characterization tests verifying RS256 access/refresh type separation, Gateway public/private route matching, cookie parsing, and Redis offline resilience.

11. **`Backend/tests/security_restructuring_v2.test.js`**
    - **Purpose:** Automated security acceptance suite (run with `node --test`) testing RS256 pinning, token tampering (`FLIPI001 -> FLIPI002`), `alg: none`, HS256 key confusion, 3-replica (`A/B/C`) login/rotate/replay/concurrent-race/`503` flows, Gateway HMAC verification & header stripping, CSRF Origin + double-submit validation, namespaced Redis keys/channels, Lua rate limiter (`429 Retry-After` and `503` fail-closed), and ZSET per-job lease idempotency.

### Frontend Token Coordination

12. **`Frontend/src/utils/auth/tokenRefreshCoordinator.js`**
    - **Purpose:** Coordinates short-lived 15m access token renewal seamlessly across parallel requests and multiple browser tabs.
    - **Key Functionality:**
      - Attaches `X-CSRF-Token` from `flipibook_csrf` cookie to mutating Axios requests.
      - Single-flight in-tab promise mutex + `navigator.locks` + status-only `BroadcastChannel('flipibook_auth_sync')` (never stores/broadcasts raw tokens).
      - Refreshes via `POST /api/auth/refresh` only on explicit expired/missing access token (`401` `TOKEN_EXPIRED` / `AUTHENTICATION_REQUIRED` / `INVALID_ACCESS_TOKEN`), skips retry on `403`/`503`/`SESSION_REVOKED`/`REFRESH_TOKEN_REPLAY` or un-keyed checkout calls, and retries eligible requests at most once.

### Auth Service Session Rotation & Tests & Frontend Coordination (12 files total above)

---

## 3. Modified Files (54 Existing Files)

### Docker Compose Configuration (3 files)
- **`docker-compose.yml`**, **`docker-compose.main.yml`**, **`docker-compose.testing.yml`**
  - **Changes:** Removed hardcoded embedded `REDIS_URL` credentials; removed direct host port `5001` exposure for `auth-service`; parameterized `REDIS_URL`, `ADMIN_JWT_SECRET`, `GATEWAY_INTERNAL_SECRET`, and `COOKIE_SECURE`; set explicit `NODE_ENV` and `REDIS_NAMESPACE` (`prod` in main, `test` in default/testing Compose).

### Backend Shared Models & Redis Client (2 files)
- **`Backend/shared/redisClient.js`**
  - **Changes:** Uses `getRedisUrl()` and `getRedisTlsOptions()`; enforces bounded `commandTimeout` (`2000ms` default) and jittered exponential backoff; requires `status === 'ready'` in `isAvailable()`; adds `isReady()` (`PING`), `createSubscriber()` tracking, `quitGracefully()` clean teardown, and error metrics.
- **`Backend/shared/models/RefreshToken.js`**
  - **Changes:** Added `familyId`, `jti` (unique partial index), `status` (`ACTIVE | USED | REVOKED`), `usedAt`, `replacedByJti`, `revokedReason`, and compound index `{ sessionId: 1, status: 1 }`.

### API Gateway (`Backend/api-gateway/` — 5 files)
- **`Backend/api-gateway/src/config/gatewayConfig.js`**: Exported `isAllowedOrigin` for reuse by CSRF middleware.
- **`Backend/api-gateway/src/server.js`**: Mounted `createCsrfMiddleware`; added `GET /health/ready` dependency status & metrics snapshot; initializes Redis client and drains HTTP server, SSE clients, and Redis on `SIGTERM`/`SIGINT`.
- **`Backend/api-gateway/src/routes/proxyRoutes.js`**: Strips untrusted identity headers and blocks external requests to `/api/auth/internal/*` (`403`) before proxying `/api/auth`.
- **`Backend/api-gateway/src/middlewares/gatewayAuthMiddleware.js`**: Enforces `verifyAccessToken` only (never refresh tokens on protected routes); checks Redis negative cache (`revokedSessionKey` & legacy key) + authoritative Auth Service `/internal/session-status` (`503` on store outage); normalizes subscription guard cache keys via `subGuardKey(objectId)` and fails closed (`503`) on protected writes if payment-services check fails; attaches HMAC-SHA256 signed identity headers on proxy requests.
- **`Backend/api-gateway/src/middlewares/realtimeSync.js`**: Switched to namespaced `realtimeChannel()`; deduplicated `ready` subscriber listener; checks session status on SSE connect; disconnects matching live SSE connections when `session_revoked` Pub/Sub arrives; exports `closeAllRealtimeClients()` for shutdown draining.

### Auth Service (`Backend/services/auth-service/` — 6 files)
- **`Backend/services/auth-service/src/utils/jwtHelper.js`**: Delegates token signing/verification to `shared/utils/jwtContract.js` (`verifyToken` -> `verifyAccessToken`); preserves `decodeToken` solely for diagnostics (never authorization).
- **`Backend/services/auth-service/src/models/loginLog.js`**: Enforced unique `sessionId`, added `absoluteExpiresAt`, `currentRefreshJti`, `currentTokenHash`, `revokedAt`, `revokedReason`, and `SESSION_REPLAY_REVOKED` event type.
- **`Backend/services/auth-service/src/controllers/authController.js`**:
  - Uses `crypto.randomUUID()` for `sessionId` on login/OTP/Google/set-password flows with 7-day `absoluteExpiresAt` and `refreshToken` cookie scoped to `path: '/api/auth'`.
  - Converted `verifySession` (`GET /api/auth/verify`) to strictly read-only (`needsRefresh` boolean, `503` on DB failure).
  - Added `refreshSession` (`POST /api/auth/refresh`), `issueCsrfToken` (`GET /api/auth/csrf`), and `checkInternalSessionStatus` (`GET /api/auth/internal/session-status/:sessionId`).
  - Replaced `decodeToken()` trust in `logout` with `verifyAccessToken`/`verifyRefreshToken` (`ignoreExpiration: true`).
  - Removed `LoginLog.create` auto-heal and `deviceId`-based session matching from `getActiveSessions`, `revokeOtherSessions`, and `getRecentActivities`; removed stack trace exposure in JSON errors; preferred `req.user.emailId` on `sendAddPasswordOtp`/`setPasswordWithOtp`.
- **`Backend/services/auth-service/src/middlewares/authMiddleware.js`**: Replaced unverified `x-user-email` header trust and refresh-token fallback with `attachTrustedGatewayIdentity(req)` or direct `verifyAccessToken` + authoritative primary `LoginLog` query (`503` on DB failure).
- **`Backend/services/auth-service/src/routes/authRoutes.js`**: Mounted CSRF protection middleware, `/csrf`, `/refresh`, `/internal/session-status/:sessionId`, and protected `/send-add-password-otp` & `/set-password-otp` with `authenticateUser`.
- **`Backend/services/auth-service/src/middlewares/rateLimiter.js`**: Replaced split `incr` + `expire` with atomic Lua script (`ATOMIC_FIXED_WINDOW_LUA`, repairs missing TTLs), added proxy IP extraction + optional email scoping (`rateLimitKey`), bounded memory fallback eviction, metrics, and `RATE_LIMIT_FAIL_CLOSED` `503` mode.

### Domain Microservices Auth & Security Hardening (24 files)
- **Centralized JWT Verification (`jwtHelper.js` -> `jwtContract.verifyAccessToken`) — 9 files:**
  - `Backend/services/admin-user-service/src/utils/jwtHelper.js`
  - `Backend/services/app-service/src/utils/jwtHelper.js`
  - `Backend/services/communication-services/src/utils/jwtHelper.js`
  - `Backend/services/customized-editor-service/src/utils/jwtHelper.js`
  - `Backend/services/myflipibook-service/src/utils/jwtHelper.js`
  - `Backend/services/page-editor-service/src/utils/jwtHelper.js`
  - `Backend/services/payment-services/src/utils/jwtHelper.js`
  - `Backend/services/pdf-editor-service/src/utils/jwtHelper.js`
  - `Backend/services/threed-editor-service/src/utils/jwtHelper.js`
- **Service Auth Middlewares (HMAC gateway verification + RS256 access-only + Redis revocation) — 9 files:**
  - `Backend/services/app-service/src/middlewares/authMiddleware.js`
  - `Backend/services/communication-services/src/middlewares/authMiddleware.js`
  - `Backend/services/customized-editor-service/src/middlewares/authMiddleware.js`
  - `Backend/services/myflipibook-service/src/middlewares/authMiddleware.js`
  - `Backend/services/notification-service/src/middlewares/authMiddleware.js`
  - `Backend/services/page-editor-service/src/middlewares/authMiddleware.js`
  - `Backend/services/payment-services/src/middlewares/authMiddleware.js` (also removed hardcoded `ADMIN_JWT_SECRET`)
  - `Backend/services/pdf-editor-service/src/middlewares/authMiddleware.js`
  - `Backend/services/threed-editor-service/src/middlewares/authMiddleware.js` (also removed hardcoded `ADMIN_JWT_SECRET`)
- **Admin Helpers & Identity Spoofing Removal — 3 files:**
  - `Backend/services/admin-user-service/src/utils/adminSessionHelper.js` — Removed hardcoded `ADMIN_JWT_SECRET` fallback.
  - `Backend/services/admin-user-service/src/middlewares/adminAuthMiddleware.js` — Removed `req.query.adminEmail` and raw unverified header fallback; requires verified HS256 admin JWT, RS256 access JWT, or HMAC gateway admin identity.
  - `Backend/services/communication-services/src/utils/requestIdentity.js` — Validates gateway identity with `verifyGatewayIdentityHeaders` and admin cookie with `verifyAdminToken`.
- **Ownership / IDOR Fixes — 3 files:**
  - `Backend/services/customized-editor-service/src/controllers/customizedEditorController.js` — Stopped accepting `req.query.emailId`, `req.query.userID`, `req.query.userId` for owner checks in `getPublicBook`.
  - `Backend/services/threed-editor-service/src/controllers/threedModelController.js` — Enforced `req.user` identity and resource ownership checks on `getModels`, `saveSession`, `getSession`, `deleteModel`, and `deleteMultipleModels`.
  - `Backend/services/app-service/src/controllers/profileController.js` — Updated `resolveReqEmail` to prioritize authenticated `req.user` over request params/headers.

### Subscription Cache & Durable Job Queues (5 files)
- **`Backend/services/payment-services/src/controllers/subscriptionController.js`** & **`Backend/services/admin-user-service/src/controllers/UserController.js`**
  - **Changes:** Invalidate both namespaced `subGuardKey(...)` and legacy `sub:guard:...` keys on plan updates and user suspension/block actions.
- **`Backend/services/myflipibook-service/src/utils/translationQueue.js`** & **`Backend/services/myflipibook-service/src/controllers/bookController.js`**
  - **Changes:** Replaced aggregate `INCR`/`DECR` counters with atomic ZSET per-job leases (`ACQUIRE_LEASE_LUA` & `RENEW_LEASE_LUA`), periodic lease renewal for >600s jobs, idempotent `ZREM` release by `jobId`, shutdown drain helper, and durable MongoDB `translationjobs` persistence using `translationJobKey`.
- **`Backend/services/customized-editor-service/src/services/queueService.js`**
  - **Changes:** Switched to namespaced `extractionJobKey` / `jobUpdateChannel` / `jobUpdatePattern`, persisted durable job state to MongoDB `extractionjobs` on creation/update (enabling SSE progress recovery after disconnects/restarts), bounded local cache, and added `close()`.

### Frontend & Admin Frontend (9 files)
- **`Frontend/src/main.jsx`**: Wired `attachAuthInterceptors(axios)` globally.
- **`Frontend/src/store/slices/authSlice.js`**: Updated `checkAuth` to run `refreshSessionSingleFlight` when `GET /api/auth/verify` reports `needsRefresh: true`, preserve local state on transient `503` outages, and broadcast `SESSION_ENDED` on `logoutUser`.
- **`Frontend/src/components/Settings/Account/AccountOverview.jsx`**: Switched 401 retry calls from `GET /api/auth/verify` to `POST /api/auth/refresh`.
- **`Frontend/src/api/analyticsApi.js`**, **`customizedEditorApi.js`**, **`flipbookApi.js`**, **`pageEditorApi.js`**, **`paymentApi.js`**: Attached `attachAuthInterceptors` to custom `axios.create` clients.
- **`Admin_Frontend/src/services/apiClient.js`**: Reads `flipibook_csrf` cookie and attaches `X-CSRF-Token` on `POST`/`PUT`/`PATCH`/`DELETE` requests.

---

## 4. Quick Verification & Migration Commands

```bash
# Run automated backend security & characterization tests
cd Backend && node --test tests/baseline.characterization.test.js tests/security_restructuring_v2.test.js

# Run database preflight & additive migration against configured MONGO_URI
node Backend/scripts/migrate_auth_redis_v2.js --dry-run
node Backend/scripts/migrate_auth_redis_v2.js --apply

# Verify frontend production bundles
cd Frontend && npm run build
cd ../Admin_Frontend && npm run build
```

> **Security Note:** Never commit `.env` files, real Redis passwords, `ADMIN_JWT_SECRET`, `GATEWAY_INTERNAL_SECRET`, or `RSA_PRIVATE_KEY` to Git. Supply production secrets through Dokploy / Docker Swarm environment/secret stores and inspect `GET /health/ready?strict=true` during rollout.
