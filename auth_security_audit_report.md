# FlipiBook Backend — Authentication & Authorization Security Audit Report

> [!IMPORTANT]
> **Read-only audit:** No source files, database records, or environment configurations were modified. No actual secrets, private keys, passwords, or active JWTs are included in this report.

---

## 1. Current Authentication Architecture & Request Flow

```mermaid
flowchart LR
    C["Client (Browser)"] -->|"HttpOnly Cookies / Bearer JWT"| GW["API Gateway\n(gatewayAuthMiddleware.js)"]
    GW -->|"/api/auth/* (BEFORE gatewayAuthMiddleware)"| AUTH["auth-service\n(RS256 Sign + Verify)"]
    GW -->|"Strips 3 headers, injects 7 x-* headers"| MS["Microservices\n(myflipibook, page-editor,\ncustomized-editor, payment,\napp, communication, threed,\nadmin-user)"]
    GW -.->|"15s cached guard check"| PAY["payment-services"]
    GW -.->|"Revocation blacklist"| REDIS["Redis"]
```

- **User tokens:** RS256 signed by `auth-service` (`accessToken`: `1h`, `refreshToken`: `7d`), verified with RSA public key across gateway and microservices.
- **Admin tokens:** HS256 signed by `admin-user-service` (`adminSessionHelper.js`) using `ADMIN_JWT_SECRET`, stored in `adminSessionToken` (and shared `token`) cookie.
- **Session revocation:** Stored in MongoDB (`RefreshToken`, `LoginLog`) and mirrored to Redis (`revoked:session:<sessionId>`).

---

## 2. Implemented Security Measures (Verified)

| Area | Status | Evidence |
| :--- | :--- | :--- |
| **RS256 asymmetric user JWTs** | Implemented | `auth-service/src/utils/jwtHelper.js:66-93` signs with `privateKey` (`RS256`) and verifies strictly with `publicKey` (`{ algorithms: ['RS256'] }`). |
| **Private key isolation** | Implemented | Only `auth-service/src/utils/jwtHelper.js` loads `RSA_PRIVATE_KEY` / `private.pem`; gateway and other services load only the public key. |
| **Git secret hygiene** | Verified | `git ls-files` returned **0** tracked `private.pem`, `public.pem`, or `.env` files. |
| **Strict `jwt.verify()` (not `jwt.decode()`)** | Verified | `jwt.decode()` appears only in `auth-service/src/utils/jwtHelper.js:101` (helper for expired logout/audit tracking). All auth checks call `jwt.verify()`. |
| **HttpOnly + SameSite cookies** | Implemented | `authController.js:663-665,715-717` and `adminAuthController.js:97-99,223-225` set `httpOnly: true`, `sameSite: 'lax'`, and conditional `secure: isSecure`. |
| **Hashed refresh tokens in DB** | Implemented | `authController.js:2045-2049` and `authMiddleware.js:41-42` SHA-256 hash refresh tokens before querying `RefreshToken`. |
| **Tampered / expired / wrong-key / `alg:none` rejection** | Verified | Local in-memory RS256 test rejected all invalid cases (see Section 5). |
| **Subscription guard middleware** | Implemented | `gatewayAuthMiddleware.js:343-376` enforces blocked-account and expired-plan write restrictions via `payment-services`. |

---

## 3. Findings & Vulnerabilities

### Critical

#### C1. Hardcoded Fallback JWT Secrets in Source Code
- **Affected files:**
  - `Backend/api-gateway/src/middlewares/gatewayAuthMiddleware.js:45-48` (`ADMIN_JWT_SECRET`)
  - `Backend/services/admin-user-service/src/utils/adminSessionHelper.js:4-6` (`ADMIN_JWT_SECRET`)
  - `Backend/services/admin-user-service/src/utils/jwtHelper.js:74,87` (`JWT_SECRET`)
  - `Backend/services/payment-services/src/middlewares/authMiddleware.js:10-12` (`ADMIN_JWT_SECRET`)
  - `Backend/services/page-editor-service/src/middlewares/authMiddleware.js:6-8` (`ADMIN_JWT_SECRET`)
  - `Backend/services/threed-editor-service/src/middlewares/authMiddleware.js:6-8` (`ADMIN_JWT_SECRET`)
  - `Backend/services/communication-services/src/utils/requestIdentity.js:4-6` (`ADMIN_JWT_SECRET`)
- **Risk:** If `ADMIN_JWT_SECRET` or `JWT_SECRET` is missing in any container/env, any attacker with repo access can **forge valid HS256 admin session tokens** (including `isSuperAdmin: true`). *(Actual secret values intentionally omitted.)*
- **Fix:** Fail fast at startup when secrets are missing in production:
  ```js
  const ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET;
  if (!ADMIN_JWT_SECRET) {
    throw new Error('ADMIN_JWT_SECRET environment variable is required');
  }
  ```

#### C2. Authentication Bypass via Unstripped Spoofed Identity Headers (`auth-service`, `app-service`, `admin-user-service`)
- **Affected files:**
  - `Backend/api-gateway/src/middlewares/gatewayAuthMiddleware.js:322-325` — strips only `x-gateway-authenticated`, `x-gateway-admin`, and `x-user-object-id`. **Does NOT strip** `x-user-id`, `x-user-email`, `x-client-email`, `x-admin-email`, `x-user-role`, or `x-session-id`.
  - `Backend/api-gateway/src/routes/proxyRoutes.js:65-71` — mounts `/api/auth` **before** `gatewayAuthMiddleware`.
  - `Backend/services/auth-service/src/middlewares/authMiddleware.js:50-55` — falls back to `req.headers['x-user-email'] || req.headers['x-client-email']` with **no** gateway trust check.
  - `Backend/services/app-service/src/middlewares/authMiddleware.js:27-32` — same unverified header fallback.
  - `Backend/services/admin-user-service/src/middlewares/adminAuthMiddleware.js:27-30` — falls back to `req.headers['x-user-email'] || req.headers['x-admin-email'] || req.query?.adminEmail`.
- **Risk:** An unauthenticated client can send `x-user-email: victim@example.com` to `/api/auth/sessions` or `/api/auth/logs`, or pass `?adminEmail=<admin>` / `x-admin-email` to `admin-user-service`, impersonating another user without a valid JWT.
- **Fix:**
  1. Strip **all** internal identity headers at the very start of the gateway (even before `/api/auth` proxy):
     ```js
     ['x-gateway-authenticated', 'x-gateway-admin', 'x-user-object-id',
      'x-user-id', 'x-user-email', 'x-client-email', 'x-admin-email',
      'x-user-role', 'x-session-id'].forEach((h) => delete req.headers[h]);
     ```
  2. Remove unverified header/query fallbacks in `auth-service`, `app-service`, and `admin-user-service`. Verify a real JWT (or require a shared HMAC/mTLS internal gateway secret `x-gateway-secret`).

#### C3. IDOR / Ownership Bypass via Client-Supplied Query Parameters
- **Affected files:**
  - `Backend/services/customized-editor-service/src/controllers/customizedEditorController.js:2557-2559` (`getPublicBook`) — reads `req.query.emailId`, `req.query.userID`, and `req.query.userId` **before** `req.user`.
  - `Backend/services/threed-editor-service/src/controllers/textureController.js:157`
  - `Backend/services/threed-editor-service/src/controllers/threedModelController.js:23,668`
  - `Backend/services/threed-editor-service/src/controllers/textureCategoryController.js:9`
  - `Backend/services/myflipibook-service/src/routes/exploreRoutes.js:225,445`
- **Risk:** Because `/api/flipbook/public/*` is public in `gatewayAuthMiddleware.js:228-235`, `FLIPI001` (or an unauthenticated caller) can pass `?emailId=<victim>` or `?userID=FLIPI002` to `getPublicBook`, satisfy `isOwner = true`, and read **private, unpublished, or password-protected flipbooks** belonging to `FLIPI002`.
- **Fix:** Extract owner identity **exclusively** from verified `req.user` (never `req.query` / `req.body`):
  ```js
  const reqEmail = (req.user?.emailId || req.user?.email || '').trim().toLowerCase();
  const reqUserID = (req.user?.userID || req.user?.userId || '').trim();
  const reqUserId = (req.user?.id || req.user?._id || '').toString().trim();
  ```

---

### High

#### H1. HMAC Fallback Missing Explicit `algorithms` Allowlist
- **Affected files:**
  - `Backend/services/communication-services/src/utils/jwtHelper.js:75`
  - `Backend/services/admin-user-service/src/utils/jwtHelper.js:77`
  - `Backend/services/app-service/src/utils/jwtHelper.js:75`
- **Risk:** Calls `jwt.verify(token, jwtSecret)` without `{ algorithms: ['HS256'] }`, and falls through from RS256 failure to HS256.
- **Fix:** Remove the HS256 fallback for user tokens entirely (enforce RS256 only). If HS256 is required for admin tokens, always pass `{ algorithms: ['HS256'] }`.

#### H2. Refresh Token Accepted as Access Token (Missing `type` Check)
- **Affected files:**
  - `Backend/api-gateway/src/middlewares/gatewayAuthMiddleware.js:153,285-287`
  - `Backend/services/auth-service/src/utils/jwtHelper.js:86-93`
  - `Backend/services/app-service/src/middlewares/authMiddleware.js:18-20`
- **Risk:** `resolveGatewayIdentity` explicitly falls back to `cookies.refreshToken` for any API call, and `verifyToken()` does not reject `decoded.type === 'refresh'`. A stolen 7-day refresh token can directly access protected APIs without rotation or revocation checks if Redis is unavailable.
- **Fix:** Reject `decoded.type === 'refresh'` in access-token verification and restrict refresh tokens strictly to `/api/auth/refresh` / `/api/auth/verify`.

#### H3. Microservices Trust Spoofable `x-gateway-authenticated: 1` Flag
- **Affected files:**
  - `Backend/services/payment-services/src/middlewares/authMiddleware.js:67-79`
  - `Backend/services/page-editor-service/src/middlewares/authMiddleware.js:12-15`
  - `Backend/services/customized-editor-service/src/middlewares/authMiddleware.js:4-7`
- **Risk:** Any caller able to reach a microservice port directly on the host/container network can bypass the gateway by sending `x-gateway-authenticated: 1` + `x-user-email`.
- **Fix:** Verify the RS256 JWT directly inside each microservice **or** authenticate gateway-to-service traffic with an HMAC-signed internal header / private-only network binding + shared secret.

---

### Medium

#### M1. Missing `iss` and `aud` Claims in User JWTs
- **Affected file:** `Backend/services/auth-service/src/utils/jwtHelper.js:66-93`
- **Risk:** Tokens lack `issuer` and `audience` binding, allowing cross-service/cross-environment token reuse if keys are ever shared.
- **Fix:** Add `issuer: 'flipibook-auth'` and `audience: 'flipibook-api'` to `jwt.sign()` and `jwt.verify()`.

#### M2. Missing Explicit CSRF Protection on Cookie-Authenticated Mutations
- **Affected scope:** Entire `Backend/` (no `csrf` / `x-csrf-token` handling found).
- **Risk:** Relies solely on `SameSite: 'lax'`. Cross-site POSTs or subdomain issues are mitigated only partially without an explicit CSRF token or strict `Origin` check.
- **Fix:** Add `Origin` / `Referer` allowlist validation on state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) and/or a double-submit CSRF cookie header.

#### M3. Subscription Guard & Redis Session Revocation Fail Open
- **Affected files:**
  - `Backend/api-gateway/src/middlewares/gatewayAuthMiddleware.js:107-118` (`fetchSubscriptionGuard` returns `null` on timeout/error)
  - `Backend/api-gateway/src/middlewares/gatewayAuthMiddleware.js:172-180` (`isSessionRevoked` returns `false` when Redis is down)
- **Risk:** If Redis goes down, revoked sessions remain accepted until token expiry (`1h`). If `payment-services` times out (>1.5s), blocked users or expired plans can temporarily perform write mutations.

#### M4. Stack Trace Leak & Missing `mongoose` Import in `authMiddleware.js`
- **Affected file:** `Backend/services/auth-service/src/middlewares/authMiddleware.js:76,93-99`
- **Risk:** HTTP 500 returns `err.stack` directly to clients (exposing internal file paths and implementation details), and line 76 references `mongoose` without importing it.

#### M5. No Key Rotation (`kid`) Support
- **Affected files:** `auth-service/src/utils/jwtHelper.js`, `gatewayAuthMiddleware.js`
- **Risk:** Rotating the RSA keypair immediately invalidates all active tokens across all replicas unless multi-key JWKS / `kid` lookup is supported.

---

## 4. Token Tampering Test Results (Safe In-Memory Verification)

Performed locally using ephemeral in-memory 2048-bit RSA keys and `Backend/node_modules/jsonwebtoken` (no production systems, real keys, or DB records touched):

| # | Test Scenario | Result | Status |
| :- | :--- | :--- | :--- |
| 1 | Valid `FLIPI001` RS256 access token | `ACCEPTED` | Expected |
| 2 | Tampered payload (`FLIPI001` → `FLIPI002`) with original signature | `REJECTED (invalid signature)` | Expected |
| 3 | Modified token signed with unrelated RSA key | `REJECTED (invalid signature)` | Expected |
| 4 | Unsigned token (`alg: "none"`) | `REJECTED (jwt signature is required)` | Expected |
| 5 | Expired access token | `REJECTED (jwt expired)` | Expected |
| 6 | Algorithm confusion (`HS256` signed with RSA public key) | `REJECTED (invalid algorithm)` | Expected |
| 7 | Refresh token (`type: "refresh"`) passed as access token | **`ACCEPTED`** | **Confirmed vulnerability (H2)** |

---

## 5. Untested / Runtime-Only Scenarios

The following require a live isolated test environment and were **not** executed in this static + unit audit:
- Live end-to-end HTTP tests against running gateway + microservices (`FLIPI001` accessing `FLIPI002`'s private flipbook via `?emailId=`).
- VPS/Docker firewall verification confirming microservice ports (`5001–5010`) are not publicly exposed.
- Multi-replica production Redis & `RSA_PUBLIC_KEY` env var parity check across all running containers.
- Refresh token rotation/reuse detection under concurrent requests.

---

## 6. Recommended Fix Priority

1. **Immediate (Critical):** C2 (strip all `x-*` identity headers + remove unverified header/query fallbacks), C3 (`getPublicBook` and `threed-editor-service` read identity strictly from `req.user`), C1 (remove hardcoded JWT secret fallbacks).
2. **High:** H1 (remove HS256 fallback without `algorithms`), H2 (reject `type: 'refresh'` on access verification), H3 (add shared internal gateway secret or verify JWT in each service).
3. **Medium:** M4 (remove `err.stack` + import `mongoose`), M1 (`iss`/`aud` claims), M2 (CSRF/`Origin` validation), M3 (decide fail-closed policy for blocked accounts), M5 (`kid`/JWKS key rotation).
