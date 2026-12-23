const crypto = require('crypto');

const resolveNamespace = () => {
  const raw =
    process.env.REDIS_NAMESPACE ||
    (process.env.NODE_ENV === 'production'
      ? 'prod'
      : process.env.NODE_ENV === 'test'
        ? 'test'
        : 'dev');
  const cleaned = String(raw)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return cleaned || 'dev';
};

const safeSegment = (val, fallback = 'unknown') => {
  const raw = String(val || '').trim();
  if (!raw) return fallback;
  // Never store raw email addresses in Redis keys; hash deterministically
  if (raw.includes('@')) {
    return `h_${crypto.createHash('sha256').update(raw.toLowerCase()).digest('hex').slice(0, 24)}`;
  }
  return raw.replace(/[^a-zA-Z0-9_.:-]/g, '_');
};

const hashKeyPart = (val) => {
  return crypto.createHash('sha256').update(String(val || '').trim().toLowerCase()).digest('hex').slice(0, 24);
};

const prefix = () => `fb:${resolveNamespace()}`;

module.exports = {
  resolveNamespace,
  safeSegment,
  hashKeyPart,

  // Key builders (environment-scoped)
  revokedSessionKey: (sessionId) => `${prefix()}:revoked:session:${safeSegment(sessionId)}`,
  legacyRevokedSessionKey: (sessionId) => `revoked:session:${safeSegment(sessionId)}`,
  subGuardKey: (canonicalUserId) => `${prefix()}:sub:guard:${safeSegment(canonicalUserId)}`,
  rateLimitKey: (scope, identifier) => `${prefix()}:ratelimit:${safeSegment(scope)}:${hashKeyPart(identifier)}`,

  // Translation concurrency & job keys
  translationSlotKey: () => `${prefix()}:trans:active_slots`,
  translationGlobalSetKey: () => `${prefix()}:trans:global_jobs`,
  translationUserSetKey: (userKey) => `${prefix()}:trans:user_jobs:${safeSegment(userKey)}`,
  translationJobLeaseKey: (jobId) => `${prefix()}:trans:lease:${safeSegment(jobId)}`,
  translationJobKey: (jobId) => `${prefix()}:trans:job:${safeSegment(jobId)}`,

  // Extraction job keys
  extractionJobKey: (jobId) => `${prefix()}:extract:job:${safeSegment(jobId)}`,

  // Pub/Sub channel builders (Pub/Sub crosses Redis DB numbers, so explicit env scoping is mandatory)
  realtimeChannel: () => `${prefix()}:ch:realtime:events`,
  jobUpdateChannel: (jobId) => `${prefix()}:ch:job:update:${safeSegment(jobId)}`,
  jobUpdatePattern: () => `${prefix()}:ch:job:update:*`
};
