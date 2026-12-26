# HTTPS and backup encryption

## Public traffic

Terminate TLS at the public ingress and overwrite any incoming `X-Forwarded-Proto` with the actual external scheme. Keep Nginx and the gateway on the private network. Deploy the Nginx changes before or alongside the gateway. A proxy that loses the HTTPS scheme will cause the gateway to return `403 HTTPS_REQUIRED`.

In production the gateway requires HTTPS for APIs, storage and WebSocket upgrades. Read-only probes at `/health`, `/health/ready` and `/health/instance` remain available over HTTP. Local development supports HTTP. An isolated HTTP-only preview running in production mode can explicitly set `ALLOW_HTTP_PREVIEW=true` and `COOKIE_SECURE=false`.

Requests, responses, uploads and streams keep their existing formats. See [OWASP transport guidance](https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html).

## Secondary MongoDB mirror

With no backup encryption settings, existing mirrors continue in their original format. A configured recovery public key enables encryption on subsequent backup writes. The primary database, JWT signing, password hashing and API clients are unchanged.

| Collection | Protected fields |
| --- | --- |
| `users` | `password` (existing hash), `otp`, `deviceLogoutOtp` |
| `Profiles` | `mobile`, `city`, `state`, `pincode`, `socials` |
| `leads` | `leadData`, `internalNotes`, `viewerIp`, `timeline` |
| `loginlogs` | `ipAddress`, `location`, `userAgent`, `currentTokenHash` |
| `customizedsettings` | `Visibility` |

Identifiers, email addresses used for lookups, deletion audit metadata and other unlisted fields remain readable. Keep database access controls and TLS in place. Live lead mirroring starts only with encryption configured.

### Enable and rotate

1. Create a dedicated RSA recovery key pair in the offline recovery environment. Use at least 2048 bits. Keep the private key there and retain older keys for older backups. The application rejects reuse of its JWT public key.
2. Supply the public PEM through `BACKUP_ENCRYPTION_PUBLIC_KEY` or mount it and set `BACKUP_ENCRYPTION_PUBLIC_KEY_FILE`. Set `BACKUP_ENCRYPTION_REQUIRED=true` in deployment configuration to prevent plaintext writes if the key setting disappears on restart. Apply these settings to every writer, including the initial sync job.
3. Restart the writers to load the cached key. Verify a test backup and recovery before switching the live mirror. An invalid key aborts protected writes. Live failures are logged by the asynchronous backup service, so check those logs independently of API health.
4. Existing records stay unchanged until rewritten. For a fully encrypted baseline, run `node shared/syncInitialBackup.js` from `Backend` against a fresh secondary database. This job replaces matching documents. Preserve prior snapshots and deletion history separately.

### Offline recovery

Use Node.js 22.10+ with the backend dependencies. Each protected write creates a fresh 256-bit AES key and wraps it once using [RSA-OAEP-256](https://www.rfc-editor.org/rfc/rfc7518.html#section-4.3). Each selected BSON field uses AES-256-GCM with a fresh 12-byte IV and a 16-byte tag. The authenticated data binds the collection, document ID, field name, version and key fingerprint. The fingerprint is the lowercase SHA-256 hex digest of the DER-encoded SPKI public key.

Read the document as BSON so binary values and object IDs keep their types. Pass a key lookup function returning the matching Node.js private `KeyObject` from an offline key registry.

```js
const { recoverBackupDocument } = require('./shared/utils/backupEncryption');
const restored = await recoverBackupDocument('leads', document, kid => {
  const key = recoveryKeys.get(kid);
  if (!key) throw new Error('Unknown recovery key');
  return key;
});
```

Use the original restore process for legacy snapshots. Recovery rejects plaintext in protected fields, an unknown format or failed authentication. For a mixed record, recover only the encrypted fields with the original `_id` and merge with known legacy fields offline. Verify the backup source and completeness before restoring.
