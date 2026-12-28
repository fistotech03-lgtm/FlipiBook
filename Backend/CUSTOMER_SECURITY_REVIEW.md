# FlipiBook customer backend security review

28 December 2026 • Local source and isolated tests

## Implementation update

The customer backend has been updated locally. The admin service and frontends are outside this change. No production environment was changed. The original review below records the starting point, including the two failures that now have passing regression tests.

| Area | Current behavior |
| --- | --- |
| Busy editors | Verified sessions have separate refresh limits. Concurrent session, plan, image search and PDF progress reads share work within each process. Every save is still handled individually. Login and OTP limits stay in place. |
| HTTP 429 | The gateway adds X-FlipiBook-Rate-Limit-Source to 429 responses from proxied services. It exposes Retry-After. A response generated before the gateway may lack this label. Record the path without query parameters, status, source, wait time and response code. Avoid sharing credentials or cookies. |
| PDF extraction | Progress streams use /api/customized-editor/extract-stream/:jobId. The polling fallback suggests a three-second delay. Jobs, manifests and chunk sessions require the signed-in owner. Assembled uploads have a configurable 1 GiB default ceiling, 25 MiB maximum chunks and content validation before queueing. |
| Ownership and privacy | Book, page, appearance and asset handlers check the caller's ID. Reader settings exclude credentials and notification recipients. The authorized reader gets a 30-minute cookie for book pages and assets, and short-lived URLs for referenced gallery media. Existing grants can remain valid until expiry after access changes. Profile and company logo images remain public. |
| Payments and paid features | A saved order, matching owner, signature and matching captured payment are required for customer checkout. Webhooks use the original signed payload. Confirmation and webhooks share a checkout claim and recorded subscription receipts. Production requires a live Razorpay key, key secret and webhook secret. Payment simulation is disabled in production. |
| Authentication | Google tokens require the registered client ID. The backend can use GOOGLE_CLIENT_ID or VITE_GOOGLE_CLIENT_ID. Session checks use the active session record. A valid connection to the notification socket is checked again every minute and ends at token expiry. |
| Encryption | HTTPS remains the default in production. The backup rollout stays unchanged. Selected new backup fields use AES-256-GCM and RSA-OAEP-256 key wrapping only when the dedicated public recovery key is present. |

**Local results** — 59 customer backend tests passed, including 16 new regression tests. Local gateway tests used loopback listeners and disposable files. Provider and database decision tests used stand-ins. These checks do not establish live payment settlement, production TLS, browser compatibility or performance under production traffic.

**Before release** — Verify the Google client ID, Razorpay credentials, shared gateway secret and trusted proxy configuration. Test two accounts, public and protected readers including embedded viewers, long reading sessions, large uploads, concurrent edits, real database retries and webhook ordering in staging. File-type checks do not scan for malware or isolate converters. Legacy reader GET requests still accept credentials in the query until clients move to the new POST route. Keep query strings out of ingress logs. Confirm direct storage access is disabled at the hosting layer. The same container still shares a filesystem across services.

**Later frontend work** — Combine rapid edits into a save after about 700 ms, flush on navigation, keep one save in progress per book, and retain subsequent edits until acknowledged. Start with three or four parallel PDF chunks. Prefer one progress stream with polling only when it disconnects. On a 429, respect Retry-After and add a small random delay. Retry writes only when the operation is safe to repeat.

## Original review before implementation

**Recommendation — Hold production sign-off.** Prioritize private book access, public response filtering and paid plan activation. The readable Diamond plan details in Chrome are expected. The important question is whether the server checks each action and limits what it returns.

This review covers the customer backend. It excludes the admin service and both frontends. It did not contact live customer accounts, databases, payment providers or deployment endpoints. No production settings or application behavior changed.

## What was verified

| Evidence | Result |
| --- | --- |
| Selected existing backend tests | 43 passed. The frontend coordinator and admin health detail tests were excluded. |
| Additional order and plan checks with dummy data | 8 passed. Monthly, annual and free totals, signature helper, paid plans directed to checkout, publishing restriction, page limit and book limit. |
| Additional session checks using a mock session store and temporary keys | 5 passed. Active, expired, revoked and missing session decisions, plus sign-in token identity and expiry. |
| Additional error handling checks | 2 failed. Publishing a session revocation and cleaning up after an undelivered signup email both threw a ReferenceError. |

The 15 additional checks ran in memory. Only the 43 existing tests are part of the repository suite. To repeat those from the Backend directory, run `node --test --test-skip-pattern='frontend Coordinator|admin details' tests/*.test.js`. Localhost listeners are needed. Passing unit tests establish the behaviors they exercise. End-to-end access across two accounts and payment settlement were not tested.

## Fix before production sign-off

### Confirmed runtime failures

| Check | Result and repair |
| --- | --- |
| Notify Redis of a revoked session | [redisAuthCache.js](services/auth-service/src/utils/redisAuthCache.js#L23) calls an unimported `publishSessionRevocation`. Import the existing publisher, handle its promise on every caller and check that logout, password changes and device removal update both stores. The primary database still rejected the revoked session in a separate test. |
| Expire a signup code after failed delivery | [otpSecurityHelpers.js](services/auth-service/src/utils/otpSecurityHelpers.js#L24) references an unimported `SignupOtp` model. Load the model and test that only the undelivered code expires, preserving any newer resend. The existing password-reset delivery test covers a different path. |

Both failures occurred locally using dummy records. Neither result establishes a live compromise.

### 1. Require a verified owner on every private book action

**Code review.** Listing, renaming and several other operations use the signed-in account to find a book. Saving and publishing can drop that owner condition when the first lookup fails. Permanent deletion and page edits rely in part on optional email comparisons. The book schema uses account IDs. Preview and page retrieval also need consistently applied read rules. The public reader already checks publication and visibility in several branches.

Use a common owner check based on the verified account ID. Keep it on the final database write. Reject an unconfirmed owner before changing files. Give readers a separate decision based on publication, visibility and any verified invitation. Apply the same rules to stored files.

**Acceptance check.** Using two synthetic accounts in an isolated test, only the owner can change or delete a private book. A reader sees only explicitly shared material. The same rule holds for previews, pages, downloads and the underlying assets.

Evidence in [book controller](services/myflipibook-service/src/controllers/bookController.js#L1569) lines 1569–1625, 1723–1775, 2079–2089 and 3876–3897, [book schema](shared/models/Flipbook.js#L26) and [page controller](services/page-editor-service/src/controllers/pageController.js#L45) lines 45–68, 267–288 and 609–634.

### 2. Keep private settings and credentials out of responses

**Code review.** The [entitlements response](services/payment-services/src/controllers/subscriptionController.js#L481) chooses customer-facing fields and disables caching. Public book settings remove some sensitive values in one path, while other success and denied responses include broad settings or visibility objects. Depending on the record, these can contain access keys, password hashes or invite lists. The reader also accepts access credentials in URL parameters, which may be logged.

Define a short list of permitted public fields for both success and error responses. Return only the challenge type when access is denied. Keep credentials out of URLs. Filter payment history and login history to remove gateway signatures, internal metadata and token hashes. Review the signup response that returns an access token in JSON alongside a cookie.

**Acceptance check.** With a synthetic protected book, verify public responses and nested copies contain no credentials or invitation data. Check both granted and denied responses. Customer history should contain only information used by the customer.

Evidence in [customized editor](services/customized-editor-service/src/controllers/customizedEditorController.js#L232) lines 232–269, 2253–2308 and 2679–2690, [visibility schema](shared/models/CustomizedSettings.js#L368), [transaction history](services/payment-services/src/controllers/razorpayController.js#L845), [login logs](services/auth-service/src/controllers/sessionController.js#L58) and [signup](services/auth-service/src/controllers/signupController.js#L239).

### 3. Grant paid access only after confirming the matching order

**Tests and code review.** The server calculates totals from the catalog and checks payment and webhook signatures. The free subscription handler refuses paid plans. The checkout completion logic does not consistently require a pre-existing order tied to the signed-in customer. It can use request data when the transaction is missing. A valid signature alone does not confirm the correct plan, captured amount, currency or one-time activation. Duplicate order lookup also needs account scoping.

Require a stored order with a matching customer, plan, permitted billing period, currency and amount. Use the stored order ID for signature verification. Confirm capture with the provider before granting access. Process retries and webhook delivery so that payment and activation complete exactly once, including recovery if one step fails. Treat zero or invalid pricing on paid plans as a configuration error.

**Configuration.** The local backend file has no Razorpay credentials or webhook secret. Simulation is enabled by default when credentials are absent. The production template permits empty credentials. Require live configuration for paid production checkout and disable simulation there. The live deployment was not inspected.

**Acceptance check.** In a provider test environment, only a matching captured order can activate a paid entitlement. Duplicate confirmations never grant extra time, and a failed activation can resume safely.

Evidence in [checkout controller](services/payment-services/src/controllers/razorpayController.js#L20) lines 20–98, 173–233, 455–540, 558–705 and 718–789, [subscription controller](services/payment-services/src/controllers/subscriptionController.js#L75) lines 75–95, 195–206 and 527–552, and [production configuration](../docker-compose.main.yml#L64). Compare with [Razorpay checkout verification](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [duplicate webhook handling](https://razorpay.com/docs/webhooks/validate-test/).

### 4. Keep paid features locked when a plan check fails

**Tests and code review.** The sample free plan was denied publishing and the tested quotas worked. The gateway blocks protected writes when its subscription check is unavailable. A separate comparison-feature check continues after an exception. The watermark permission helper also grants permission on an error. A full mapping of premium actions to server-side checks was not established.

If verification fails, keep existing restrictions and return a temporary service error. Test every premium action across permitted, restricted, expired and unavailable plan states. Include publication, translation, lead management, watermark removal and 3D features.

Evidence in [feature guard](shared/middlewares/entitlementGuard.js#L472), [watermark permission](services/customized-editor-service/src/controllers/customizedEditorController.js#L30) and [gateway subscription check](api-gateway/src/middlewares/gatewayAuthMiddleware.js#L407). See [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

### 5. Separate uploaded files from public content

**Code review.** Size limits, temporary filenames, chunk tracking and some extension checks exist. Content validation varies by service. The gateway serves files from a shared storage root before the general authentication middleware. Temporary upload and chunk directories are also under that root. The path checks keep files inside the root but do not establish a customer's permission to read each file. A consistent quarantine or malware scanning step was not established.

Keep pending uploads and private originals outside public storage. Verify file content and allowed types, enforce aggregate size limits, and isolate conversion jobs. Publish only approved output. Check ownership or a valid sharing grant on private downloads.

**Acceptance check.** Harmless sample files with a mismatched type or excess size must be rejected. Pending files and private originals must stay inaccessible to other customers.

Evidence in [gateway routing](api-gateway/src/server.js#L48), [storage middleware](api-gateway/src/middlewares/storageMiddleware.js#L74), [temporary storage](services/customized-editor-service/src/services/resumableUploadService.js#L8), [document uploads](services/customized-editor-service/src/routes/customizedEditorRoutes.js#L15), [media uploads](services/page-editor-service/src/middlewares/uploadMiddleware.js#L24) and [PDF uploads](services/pdf-editor-service/src/middlewares/uploadMiddleware.js#L20). See [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).

### 6. Apply consistent sign-in and session checks

**Tests and code review.** Password sign-in uses bcrypt. Tests covered signed access tokens, separate refresh tokens, rotation, reuse detection, CSRF protection and signed gateway identity. The primary session check rejected missing, expired and revoked records. The gateway performs that lookup only when the customer token contains a session ID. Make a valid session ID mandatory for protected customer actions.

- Google sign-in checks verified email. Also verify the ID token's intended application, issuer and expiry with a supported verifier. Use the stable Google identity for account linking. See [Google's verification guidance](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) and [identity helper](services/auth-service/src/utils/otpSecurityHelpers.js#L64).
- The [notification socket](services/notification-service/src/socket/socketManager.js#L24) expects an email claim. The [tested sign-in token](services/auth-service/src/utils/sessionIssueHelpers.js#L100) carries a user ID and session ID without email. Resolve the user server-side and enforce active sessions on connection and revocation. This mismatch may explain connection failures. It was not confirmed against a running client.
- The [cookie helper](services/auth-service/src/utils/networkCookieHelpers.js#L149) marks session cookies Secure in production and HttpOnly. The [gateway proxy](api-gateway/src/routes/proxyRoutes.js#L32) rewrites cookie paths to the root, broadening the intended refresh cookie scope. Preserve the narrower scope and verify the final browser-facing header.
- [Login history](services/auth-service/src/controllers/sessionController.js#L67) should return an error if it cannot resolve the caller to an account. An empty identity query must never turn into an unrestricted search.

**OTP limits.** The [auth routes](services/auth-service/src/routes/authRoutes.js#L48) use a [Redis limiter](services/auth-service/src/middlewares/rateLimiter.js#L32). The configured send limit is five requests per ten minutes and the verification limit is ten per fifteen minutes, scoped by route and IP with account where available. The [mail service](services/email-service/src/server.js#L43) also caps delivery per address per process. [Book visibility codes](services/customized-editor-service/src/controllers/visibilityOtpController.js#L25) check the owner, expiry, cooldown, five attempts and single use. With Redis unavailable, the default limit is per process. Verify shared limits across replicas, trusted client IP forwarding and atomic single use across the remaining code flows.

## Encryption and deployment

| Area | What the evidence supports |
| --- | --- |
| Browser to gateway | [Production HTTPS checks](api-gateway/src/config/gatewayConfig.js#L45) passed local tests, including trusted proxy handling. Local development allows HTTP. Confirm the deployed certificate, proxy trust boundary, external scheme forwarding and secure WebSocket connection at the actual ingress. |
| Internal connections | The deployment uses local HTTP for several service calls. Signed identity headers protect selected identity fields. Confidentiality across hosts requires protected transport. Local Redis settings do not request TLS. Verify production Redis and MongoDB transport and storage controls independently. |
| Signing keys | [Production configuration](../docker-compose.main.yml#L73) supplies the JWT private key to the backend container. [Child processes](scripts/emailEnvironment.js#L23) generally inherit the parent environment. Restrict the private signing key to the auth process and payment secrets to the payment process, including file and dotenv access. |
| Backup encryption | [AES-256-GCM and RSA-OAEP-256](shared/utils/backupEncryption.js#L7) passed local encryption, recovery, tamper detection and wrong-key tests. Each protected write uses a new AES key. RSA wraps only that key. This protects selected backup fields. Primary records, uploaded files, identifiers and unlisted metadata are outside this encryption layer. |
| Current rollout | The local backend configuration has a backup connection and no recovery public key. Existing backups retain the legacy format as requested. A configured public key enables selected new writes. Existing copies need a separate migration decision. Keep private recovery keys offline and verify a restore before enabling enforcement. See the [rollout guide](BACKUP_ENCRYPTION.md). |

## Release evidence still needed

Require passing regression tests for the two runtime failures and the access, payment, file and subscription decisions above. Use isolated test accounts, a payment provider test environment, a disposable database and non-sensitive files. Check the final deployed TLS and cookie configuration, distributed rate limiting and an offline backup restore separately. No live customer data is needed for these checks.
