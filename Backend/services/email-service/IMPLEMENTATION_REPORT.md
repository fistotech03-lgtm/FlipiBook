# FlipiBook email service implementation report

**Review date** 23 December 2026  
**Scope** 13 new files and 16 modified files in the implementation. This report is separate from those 29 files.

## What changed

FlipiBook now has one place to build and send its existing backend emails. Auth and Customized Editor used to configure SMTP separately. Both now call the same private email service. A source search found the only application calls to Nodemailer's `createTransport()` and `sendMail()` in [transport.js](src/transport.js).

The service runs as a **separate Node.js process in each backend instance**. The existing backend supervisor launches it alongside the other services. The current setup uses the same host or container network namespace. No separate Docker Compose service, public API, or external mail endpoint was added.

```text
Browser → existing API gateway routes
             ├── Auth → account OTP generation, storage and veri fication
             └── Customized Editor → visibility OTPs, saved forms and leads
                         ↓ both use the shared email client
                  Signed HTTP on 127.0.0.1:5012
                         ↓
                  Email service → template and recipient checks
                         ├── Verification SMTP pool → provider over TLS
                         └── Lead SMTP pool         → provider over TLS
```

The mail process receives the code or lead details needed to render the email. The originating services retain their database responsibilities. In-app notifications continue through the existing notification service. Browser links that open the user's own email application are outside the backend SMTP flow.

## Root causes and fixes

| Earlier behavior | Change | Effect |
|---|---|---|
| Auth and Customized Editor each configured Nodemailer and built email content themselves. | Centralized SMTP, connection pools, templates and validation. | Delivery changes now have one implementation. |
| Several different actions reused the password-reset email. | Added separate templates for signup, reset, adding a password, device sign-out and visibility. | The subject and message identify the requested action. |
| Visibility OTP generation returned success without calling a mail sender. | The editor now sends a four-digit code and waits for acceptance. | A failed send returns an error. |
| A public lead request could override the destination, sender name and message. | Owner notifications use stored settings. Viewer confirmation uses the configured email field. | A submitted notification configuration cannot redirect the owner alert. |
| The strict settings schema lacked a field for lead notification preferences. | Added a typed settings field excluded from ordinary reads and selected for owner editing and dispatch. | Future preferences can persist. Values discarded in the past need to be saved again. |

## What happens for each action

All paths below use the existing browser-facing API. The editor also retains its direct route prefix. See the [Auth routes](../auth-service/src/routes/authRoutes.js) and [gateway route mapping](../../api-gateway/src/routes/proxyRoutes.js).

| Action | Existing POST path | Behavior |
|---|---|---|
| Sign up | `/api/auth/signup` or `/api/auth/signup-otp` | Auth stores the pending account and a hashed six-digit code. Email sends the signup template. |
| Resend signup code | `/api/auth/resend-signup-otp` | Auth replaces the code and expiry, then requests another signup email. |
| Forgot password | `/api/auth/forgot-password` | Auth checks the account and requests a password-reset code. |
| Add a password | `/api/auth/send-add-password-otp` | Auth requests a code with the add-password subject and instructions. |
| Sign out devices | `/api/auth/device-limit/send-otp` | Auth stores a hash and expiry. Login consumes the matching unexpired code in one database update. |
| Change visibility credentials | `/api/flipbook/send-visibility-otp` | The editor checks the signed-in owner and book, matches the requested email to the account, then sends to the account address. |
| Verify visibility code | `/api/flipbook/verify-visibility-otp` | The editor checks the owner, expiry and attempt count. A successful verification consumes the challenge once. This step sends no mail. |
| Notify the book owner | `/api/flipbook/submit-lead` | The editor saves the lead. For an eligible book it requests an alert to the saved recipient list, falling back to the owner address. |
| Confirm the viewer's submission | Same lead request | If viewer confirmation is enabled and the configured email field contains a valid address, the service sends a separate confirmation. |

### OTP delivery and failure

- Account codes have six digits. Visibility codes retain four digits to match the existing UI. Both expire after ten minutes. Code generation uses Node's `crypto.randomInt`.
- Auth uses SHA-256 hashes for stored codes. Visibility uses bcrypt and a separate MongoDB model with a TTL index, a 23-second resend cooldown and five verification attempts per challenge.
- The client waits up to 20 seconds. On failure the caller attempts to invalidate only the matching stored code. A concurrent replacement is protected by the database filter. An SMTP timeout can leave delivery uncertain. A delayed message may therefore contain a code that has already been invalidated.
- SMTP acceptance means the provider accepted the submission. Inbox placement, bounces, and spam filtering remain outside this result.

### Lead delivery and failure

- Mail requires a saved, enabled form on a book that has not been trashed. The book must be published or the viewer must be its authenticated owner. Saved notification preferences can disable delivery.
- The first nonempty configured recipient becomes the primary recipient. Up to two additional addresses are supported and duplicates are removed. With no configured destinations, the owner address is used.
- The sender address comes from server configuration. Owners can customize the display name, subjects and messages. The service replaces `{flipbookName}`, `{leadId}` and `{name}` without regard to letter case.
- The editor returns success once the lead has been saved without waiting for mail. A delivery error leaves the lead intact. The owner alert and viewer confirmation can succeed or fail independently after rendering. There is no durable mail queue, automatic resend, or delivery history.

## File inventory

Every file in the implementation is linked below. Paths are relative to this report.

### 13 new files

| File | Responsibility |
|---|---|
| [src/server.js](src/server.js) | Accepts signed requests, restricts message types by caller, checks replay and volume limits, exposes local health endpoints and closes SMTP pools on shutdown. |
| [src/transport.js](src/transport.js) | Reads SMTP configuration, creates the verification and lead connection pools, enforces TLS and checks SMTP recipient acceptance. |
| [src/validation.js](src/validation.js) | Validates individual email addresses and header text, identifies data objects and escapes HTML. |
| [src/templates/otp.js](src/templates/otp.js) | Renders HTML and plain text for the five OTP purposes. |
| [src/templates/lead.js](src/templates/lead.js) | Builds owner and viewer emails, including CC, placeholders, product rows and submission details. |
| [package.json](package.json) | Declares the email service, start commands and dependencies. |
| [package-lock.json](package-lock.json) | Locks the email service dependency versions. |
| [README.md](README.md) | Documents configuration, process startup, delivery behavior and tests. |
| [shared/emailClient.js](../../shared/emailClient.js) | Serializes, signs and sends private requests. Rejects oversized payloads, blocks redirects and hides provider errors from callers. |
| [scripts/emailEnvironment.js](../../scripts/emailEnvironment.js) | Generates separate keys at cluster startup and controls which environment variables each child receives. |
| [visibilityOtpController.js](../customized-editor-service/src/controllers/visibilityOtpController.js) | Checks book ownership, sends visibility codes, applies cooldowns and verifies each challenge. |
| [visibilityOtp.js](../customized-editor-service/src/models/visibilityOtp.js) | Defines the separate visibility challenge record with a hash, expiry, attempts and next allowed send time. |
| [tests/email-service.test.js](../../tests/email-service.test.js) | Adds ten tests covering delivery, request restrictions, controller behavior and error handling. |

### 16 modified files

| File | Update |
|---|---|
| [Auth controller](../auth-service/src/controllers/authController.js) | Uses purpose-specific requests, cryptographic random codes, hashed device codes, atomic device-code consumption and cleanup after failed sends. |
| [Auth email helper](../auth-service/src/utils/emailService.js) | Preserves the existing helper names and delegates to the shared client. |
| [Auth package](../auth-service/package.json) | Removes the direct Nodemailer dependency. |
| [Auth lockfile](../auth-service/package-lock.json) | Removes the corresponding package entry. |
| [Customized Editor controller](../customized-editor-service/src/controllers/customizedEditorController.js) | Removes embedded SMTP and HTML, retrieves saved notification settings, identifies viewer fields and delegates visibility verification. |
| [Customized Editor routes](../customized-editor-service/src/routes/customizedEditorRoutes.js) | Requires authentication for both visibility OTP endpoints. |
| [Customized Editor package](../customized-editor-service/package.json) | Removes the direct Nodemailer dependency. |
| [Customized Editor lockfile](../customized-editor-service/package-lock.json) | Removes the corresponding package entry. |
| [CustomizedSettings.js](../../shared/models/CustomizedSettings.js) | Persists the owner notification preferences under `leadForm.leadNotification`. |
| [Gateway auth middleware](../../api-gateway/src/middlewares/gatewayAuthMiddleware.js) | Removes the public exception for visibility OTP routes. Lead submission remains public. |
| [Cluster supervisor](../../scripts/start_cluster.js) | Launches and restarts the mail process, applies per-service environments and supports watch mode. |
| [Backend package](../../package.json) | Runs development through the supervisor, adds `dev:email` and `start:email`, and aligns the backend Nodemailer version. |
| [Backend lockfile](../../package-lock.json) | Locks Nodemailer 10.3.1 for the shared backend installation. |
| [Environment example](../../.env.example) | Documents mail settings and keys for independently started processes. |
| [Backend Docker exclusions](../../.dockerignore) | Excludes environment files and nested dependencies from backend builds. |
| [Root Docker exclusions](../../../.dockerignore) | Excludes backend environment files and nested dependencies from root builds, including the preview image. |

## Security and operating limits

| Control | Implemented behavior |
|---|---|
| Network boundary | The private `POST /internal/email` endpoint binds to loopback. Internal HTTP is signed and unencrypted. SMTP uses TLS with certificate validation and a minimum TLS version of 1.2. |
| Caller identity | Auth and Editor use separate HMAC-SHA256 keys. The signature covers the HTTP method, path, caller, timestamp, unique request ID and body. The server allows 30 seconds of clock difference and rejects repeated request IDs in its local cache. |
| Allowed operations | Auth can request the four account-related OTP purposes. Editor can request visibility codes and lead mail. The service exposes predefined templates and no unrestricted send endpoint. |
| Credential handling | The cluster passes SMTP values to the mail child and blanks them for other children. The supervisor reads the configuration. Processes still share the backend runtime and filesystem permissions. |
| Input limits | Requests are limited to 128 KiB. Addresses, headers, OTP lengths and lead sizes are checked. Dynamic HTML is escaped. Nodemailer file and URL content loading are disabled. |
| Per-address limits | In ten minutes, five OTPs across purposes, five viewer confirmations and 100 owner alerts per recipient. |
| Per-process limits | In ten minutes, 2,000 OTP requests and 1,000 lead requests. Counters and replay tracking are in memory. They reset on restart and are independent across replicas. |
| Capacity | Three SMTP connections and six pending messages for OTPs. Two SMTP connections and twenty pending messages for leads. A saturated pool can reject new work. |
| Health | `GET /health` checks process liveness. `GET /health/ready` checks local transport configuration. Neither checks the provider's availability or credentials. |

## Verification and remaining work

**31 of 31 backend tests passed**, including all ten email tests and 21 existing tests. No tests were skipped. The email suite exercises the private HTTP boundary with simulated delivery and mocked database operations. It checks credential separation, OTP templates, tampered and replayed requests, recipient validation, HTML escaping, rate limits, delivery errors, forged lead settings, concurrent visibility verification and access rules.

A separate local test started the actual email process and a temporary SMTP server. It exercised STARTTLS and the SMTP authentication exchange, captured one OTP, one owner alert with CC and one viewer confirmation, then confirmed a clean shutdown. This temporary check is separate from the repository test suite. No live recipients were contacted.

From the Backend directory, the full suite runs with `node --test tests/*.test.js`. The email tests alone run with `node --test tests/email-service.test.js`.

### Deployment considerations

1. **Visibility verification scope.** The OTP endpoints verify the signed-in owner and code. The existing [settings update handler](../customized-editor-service/src/controllers/customizedEditorController.js) does not require server-side proof of a successful OTP check before saving a visibility change. Mandatory verification for sensitive changes would require a separate enforcement step.
2. **Existing data.** Previously discarded notification preferences cannot be recovered by the schema change. Owners who customized those values may need to save them again. Device sign-out and visibility codes issued before this change may require a resend because their storage changed.
3. **Runtime configuration.** The normal backend commands launch email automatically. Supply SMTP credentials at runtime, including in preview builds. The service has its own process but shares the backend deployment. Independently started callers require matching keys as described in the [setup guide](README.md).
4. **Production evidence.** No live provider, production database, browser-to-inbox journey, delivery monitoring, or multi-replica load test was completed. Production deployment and inbox delivery remain unverified.

No frontend source, public route names, Docker Compose services or real credential files were changed in the implementation.
