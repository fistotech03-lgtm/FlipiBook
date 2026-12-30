# FlipiBook email service

The backend runs one private email process per backend instance. Auth keeps ownership of account codes. Customized Editor keeps ownership of visibility codes, stored form settings, and lead records. This process renders the templates and submits messages to SMTP. Browsers keep using the existing Auth and Customized Editor routes.

## Running the service

Run `npm run dev` or `npm start` from `Backend` to launch the cluster. The supervisor starts email automatically, generates independent signing keys for Auth, Customized Editor and Admin, and passes the SMTP settings to the mail child. The endpoint listens on `127.0.0.1:5012` by default. Keep this port private. There is no API gateway route.

Use the SMTP variables in [the environment example](../../.env.example). Supply credentials at runtime. Docker Compose interpolates variables from the shell or its selected environment file, so pass `--env-file Backend/.env` if that file contains your deployment settings. The preview image also needs runtime environment variables. Do not bake credentials into images.

- Set `EMAIL_USER` and `EMAIL_APP_PASSWORD`, or point their `_FILE` variants at mounted secrets. Configure `EMAIL_FROM` to an authorized sender address.
- Omit `SMTP_HOST` for Gmail. A custom host uses port 587 by default. Port 465 uses implicit TLS. Other ports require STARTTLS and a trusted certificate.
- For independent processes in the same network namespace, run `npm run start:email` and configure distinct `EMAIL_AUTH_SECRET`, `EMAIL_EDITOR_SECRET` and `EMAIL_ADMIN_SECRET` values on the mail process. Generate each with `openssl rand -hex 32`. Give each caller only its matching secret. The cluster manages these keys automatically.
- Restart the cluster to apply configuration changes.

## Delivery behavior

Auth and visibility requests wait for SMTP acceptance. A failure returns an error and the caller attempts to invalidate the matching code. SMTP acceptance cannot confirm inbox delivery. The client times out after 20 seconds. There is no automatic retry after an uncertain delivery.

Admin password reset codes come from the admin service. It replies before the mail is sent, so the reply cannot show whether an account exists. Delivery failures appear only in the admin service log.

Lead submissions save first and dispatch mail asynchronously. Delivery is best effort with no durable mail queue. A saved, enabled form on a published book or authenticated owner preview is required. Notification preferences come from stored settings. The viewer address must come from the configured email field. Previously discarded custom preferences must be saved again in the editor.

The service allows only signed, purpose-specific requests up to 128 KiB. Replay tracking and rate limits are local to the process and reset on restart. Each ten-minute window permits five OTPs, five viewer confirmations, and 100 lead alerts per recipient. Instance limits are 2,000 OTP requests and 1,000 lead requests per window. Separate SMTP pools bound pending work to six verification messages and twenty lead messages.

## Verification

Run `node --test tests/*.test.js` from `Backend`. The tests use local HTTP and simulated delivery. The internal `GET /health` endpoint checks liveness. `GET /health/ready` checks that the transport was configured. It does not contact the SMTP provider.

## Gateway monitoring

The mail process verifies SMTP connection, TLS and login at startup and every five minutes. Verification sends no email. The loopback-only `GET /health/smtp` endpoint reads the latest result, including provider latency and check time. Pending, failed or stale verification returns 503. Configuration readiness remains independent at `/health/ready`. Provider verification cannot guarantee sender authorization or inbox delivery.

The gateway samples all 12 services, SMTP and configured Redis concurrently every 15 seconds. Auth, MyFlipiBook and Customized Editor use readiness checks. Email uses configuration readiness plus the separate SMTP result. The other eight service checks cover process liveness. Three consecutive failed gateway checks produce a warning and recovery is logged. SMTP failures are logged separately by the mail process.

- `GET /health` and `GET /health/instance` report minimal liveness.
- `GET /health/ready` returns 503 for a critical outage or shutdown. A secondary failure, including email or SMTP, returns 200 with DEGRADED. Add `?strict=true` to receive 503 for degradation as well.
- `GET /api/admin/health` requires a signed Super Admin session cookie. It includes the instance name, per-service status, latency, failure counts and gateway metrics. Public health endpoints no longer expose these details.

Run `node --test tests/health-monitor.test.js` from Backend to check the monitoring behavior.
