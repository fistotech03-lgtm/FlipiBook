const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.REDIS_NAMESPACE = 'test';
process.env.ADMIN_JWT_SECRET = 'test_admin_secret_at_least_32_chars_long_12345';
process.env.GATEWAY_INTERNAL_SECRET = 'test_gateway_internal_hmac_secret_32_chars_67890';

const {
  SESSION_MAX_AGE_MS,
  ACCESS_TOKEN_TTL_SEC,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  verifyAdminToken,
  attachTrustedGatewayIdentity
} = require('../shared/utils/jwtContract');
const {
  getAdminJwtSecret,
  stripUntrustedIdentityHeaders,
  signGatewayIdentity,
  verifyGatewayIdentityHeaders
} = require('../shared/utils/securityConfig');
const redisKeys = require('../shared/redisKeys');
const { createCsrfMiddleware, CSRF_COOKIE_NAME, CSRF_HEADER_NAME } = require('../shared/middlewares/csrfMiddleware');
const { rotateRefreshSession } = require('../services/auth-service/src/services/sessionRotationService');
const { createRateLimiter, ATOMIC_FIXED_WINDOW_LUA } = require('../services/auth-service/src/middlewares/rateLimiter');
const {
  acquireUserQuota,
  releaseUserQuota,
  acquireGlobalSlot,
  releaseGlobalSlot
} = require('../services/myflipibook-service/src/utils/translationQueue');

// Helper mock Express req/res
const createMockRes = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  return res;
};

describe('FlipiBook Auth & Redis v2 Security Restructuring Acceptance Suite', () => {
  let rsaPrivA;
  let rsaPubA;
  let rsaPrivB;

  before(() => {
    const kpA = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    rsaPrivA = kpA.privateKey;
    rsaPubA = kpA.publicKey;

    const kpB = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    rsaPrivB = kpB.privateKey;
  });

  after(() => {
    delete process.env.ADMIN_JWT_SECRET;
    delete process.env.GATEWAY_INTERNAL_SECRET;
  });

  describe('1. JWT Contract, Tampering & Algorithm Confusion', () => {
    it('pins RS256 and enforces access vs refresh separation + unique jti', () => {
      const deadline = new Date(Date.now() + SESSION_MAX_AGE_MS);
      const access = signAccessToken(
        { id: '6b1f9cc312097c3ca19f15d4', userId: 'FLIPI001', emailId: 'a@test.com', sessionId: 'sess-1' },
        { absoluteExpiresAt: deadline, privateKeyOverride: rsaPrivA }
      );
      const refresh1 = signRefreshToken(
        { id: '6b1f9cc312097c3ca19f15d4', userId: 'FLIPI001', emailId: 'a@test.com', sessionId: 'sess-1' },
        { absoluteExpiresAt: deadline, privateKeyOverride: rsaPrivA }
      );
      const refresh2 = signRefreshToken(
        { id: '6b1f9cc312097c3ca19f15d4', userId: 'FLIPI001', emailId: 'a@test.com', sessionId: 'sess-1' },
        { absoluteExpiresAt: deadline, privateKeyOverride: rsaPrivA }
      );

      assert.notEqual(refresh1.jti, refresh2.jti);
      assert.ok(verifyAccessToken(access, { publicKeyOverride: rsaPubA }));
      assert.equal(verifyRefreshToken(access, { publicKeyOverride: rsaPubA }), null);
      assert.equal(verifyAccessToken(refresh1.token, { publicKeyOverride: rsaPubA }), null);
      assert.ok(verifyRefreshToken(refresh1.token, { publicKeyOverride: rsaPubA }));

      const decoded = jwt.decode(access);
      assert.equal(decoded.type, 'access');
      assert.ok(decoded.jti);
      assert.equal(decoded.iss, 'flipibook-auth');
      assert.equal(decoded.aud, 'flipibook-api');
      assert.ok(decoded.exp - decoded.iat <= ACCESS_TOKEN_TTL_SEC);
    });

    it('rejects payload tampering (FLIPI001 -> FLIPI002), alg:none, HS256 public-key confusion, and wrong RSA key', () => {
      const token = signAccessToken(
        { id: '6b1f9cc312097c3ca19f15d4', userId: 'FLIPI001', emailId: 'flipi1@test.com', sessionId: 'sess-1' },
        { privateKeyOverride: rsaPrivA }
      );

      // Modify payload userId from FLIPI001 -> FLIPI002 keeping original signature
      const parts = token.split('.');
      const payloadObj = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      payloadObj.userId = 'FLIPI002';
      payloadObj.sub = 'FLIPI002';
      const tampered = `${parts[0]}.${Buffer.from(JSON.stringify(payloadObj)).toString('base64url')}.${parts[2]}`;
      assert.equal(verifyAccessToken(tampered, { publicKeyOverride: rsaPubA }), null);

      // alg: none attack
      const unsignedHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      assert.equal(verifyAccessToken(`${unsignedHeader}.${parts[1]}.`, { publicKeyOverride: rsaPubA }), null);

      // HS256 signed using public key PEM
      const confused = jwt.sign({ id: '6b1f9cc312097c3ca19f15d4', userId: 'FLIPI002', type: 'access' }, rsaPubA, {
        algorithm: 'HS256',
        issuer: 'flipibook-auth',
        audience: 'flipibook-api'
      });
      assert.equal(verifyAccessToken(confused, { publicKeyOverride: rsaPubA }), null);

      // Re-signed with attacker RSA key B
      const wrongKeyToken = signAccessToken(
        { id: '6b1f9cc312097c3ca19f15d4', userId: 'FLIPI002', sessionId: 'sess-1' },
        { privateKeyOverride: rsaPrivB }
      );
      assert.equal(verifyAccessToken(wrongKeyToken, { publicKeyOverride: rsaPubA }), null);

      // Wrong audience
      const wrongAud = jwt.sign(
        { id: '6b1f9cc312097c3ca19f15d4', userId: 'FLIPI001', type: 'access' },
        rsaPrivA,
        { algorithm: 'RS256', issuer: 'flipibook-auth', audience: 'other-service' }
      );
      assert.equal(verifyAccessToken(wrongAud, { publicKeyOverride: rsaPubA }), null);
    });

    it('caps access/refresh lifetimes at absolute session deadline and enforces configured admin secret', () => {
      const almostExpired = new Date(Date.now() + 90 * 1000);
      const access = signAccessToken(
        { id: '6b1f9cc312097c3ca19f15d4', userId: 'FLIPI001', sessionId: 'sess-cap' },
        { absoluteExpiresAt: almostExpired, privateKeyOverride: rsaPrivA }
      );
      const decoded = jwt.decode(access);
      assert.ok(decoded.exp - decoded.iat <= 90);

      const pastDeadline = new Date(Date.now() - 1000);
      assert.throws(() =>
        signAccessToken({ id: '6b1f9cc312097c3ca19f15d4', sessionId: 'sess-past' }, { absoluteExpiresAt: pastDeadline, privateKeyOverride: rsaPrivA })
      );

      assert.equal(getAdminJwtSecret(), 'test_admin_secret_at_least_32_chars_long_12345');
    });
  });

  describe('2. Multi-Replica Session Rotation & Strict Replay Revocation (Replicas A, B, C)', () => {
    function buildInMemorySessionStore() {
      const users = new Map();
      const loginLogs = new Map();
      const refreshTokens = new Map(); // _id -> doc
      const revokedRedis = new Set();

      const userId = '6b1f9cc312097c3ca19f15d4';
      users.set(userId, {
        _id: userId,
        userID: 'FLIPI001',
        emailId: 'flipi1@test.com',
        name: 'Test User',
        picture: '',
        isActive: true,
        isDeleted: false
      });

      const LoginLog = {
        async findOne(query) {
          const sid = query?.sessionId || query?.$or?.[0]?.sessionId;
          for (const doc of loginLogs.values()) {
            if (doc.sessionId === sid) return { ...doc };
          }
          return null;
        },
        async updateOne(cond, update) {
          const doc = loginLogs.get(cond._id);
          if (!doc) return { modifiedCount: 0 };
          if (cond.status && doc.status !== cond.status) return { modifiedCount: 0 };
          if (cond.currentTokenHash && doc.currentTokenHash !== cond.currentTokenHash) return { modifiedCount: 0 };
          Object.assign(doc, update.$set || {});
          return { modifiedCount: 1 };
        }
      };

      function RefreshTokenCtor(data) {
        this._id = crypto.randomUUID();
        Object.assign(this, data);
        this.save = async () => {
          refreshTokens.set(this._id, { ...this });
          return this;
        };
      }
      RefreshTokenCtor.findOne = async (query) => {
        for (const doc of refreshTokens.values()) {
          if (query.tokenHash && doc.tokenHash === query.tokenHash) return { ...doc };
        }
        return null;
      };
      RefreshTokenCtor.updateOne = async (cond, update) => {
        const doc = refreshTokens.get(cond._id);
        if (!doc) return { modifiedCount: 0 };
        if (cond.status?.$ne && doc.status === cond.status.$ne) return { modifiedCount: 0 };
        Object.assign(doc, update.$set || {});
        return { modifiedCount: 1 };
      };
      RefreshTokenCtor.updateMany = async (cond, update) => {
        let modifiedCount = 0;
        for (const doc of refreshTokens.values()) {
          if (cond.sessionId && doc.sessionId === cond.sessionId) {
            Object.assign(doc, update.$set || {});
            modifiedCount++;
          }
        }
        return { modifiedCount };
      };

      const User = {
        async findById(id) {
          return users.get(String(id)) || null;
        }
      };

      const deps = {
        LoginLog,
        RefreshToken: RefreshTokenCtor,
        User,
        verifyRefreshToken: (tok) => verifyRefreshToken(tok, { publicKeyOverride: rsaPubA }),
        signAccessToken: (p, opts) => signAccessToken(p, { ...opts, privateKeyOverride: rsaPrivA }),
        signRefreshTokenWithMeta: (p, opts) => signRefreshToken(p, { ...opts, privateKeyOverride: rsaPrivA }),
        runInTransaction: async (fn) => fn(null),
        publishSessionRevocation: async (sid) => {
          revokedRedis.add(String(sid));
          return true;
        }
      };

      const createLoginSession = (sid) => {
        const deadline = new Date(Date.now() + SESSION_MAX_AGE_MS);
        const r = signRefreshToken(
          { id: userId, userId: 'FLIPI001', emailId: 'flipi1@test.com', sessionId: sid },
          { absoluteExpiresAt: deadline, privateKeyOverride: rsaPrivA }
        );
        const rHash = hashToken(r.token);
        const logId = crypto.randomUUID();
        loginLogs.set(logId, {
          _id: logId,
          sessionId: sid,
          userId: 'FLIPI001',
          userObjectId: userId,
          emailId: 'flipi1@test.com',
          status: 'ACTIVE',
          isRevoked: false,
          currentTokenHash: rHash,
          currentRefreshJti: r.jti,
          absoluteExpiresAt: deadline
        });
        refreshTokens.set(crypto.randomUUID(), {
          _id: crypto.randomUUID(),
          sessionId: sid,
          familyId: sid,
          jti: r.jti,
          tokenHash: rHash,
          status: 'ACTIVE',
          isRevoked: false,
          expiresAt: r.expiresAt
        });
        return r.token;
      };

      // Fix key/value sync for RefreshToken initial insert
      const createLoginSessionFixed = (sid) => {
        const deadline = new Date(Date.now() + SESSION_MAX_AGE_MS);
        const r = signRefreshToken(
          { id: userId, userId: 'FLIPI001', emailId: 'flipi1@test.com', sessionId: sid },
          { absoluteExpiresAt: deadline, privateKeyOverride: rsaPrivA }
        );
        const rHash = hashToken(r.token);
        const logId = crypto.randomUUID();
        loginLogs.set(logId, {
          _id: logId,
          sessionId: sid,
          userId: 'FLIPI001',
          userObjectId: userId,
          emailId: 'flipi1@test.com',
          status: 'ACTIVE',
          isRevoked: false,
          currentTokenHash: rHash,
          currentRefreshJti: r.jti,
          absoluteExpiresAt: deadline
        });
        const rtId = crypto.randomUUID();
        refreshTokens.set(rtId, {
          _id: rtId,
          sessionId: sid,
          familyId: sid,
          jti: r.jti,
          tokenHash: rHash,
          status: 'ACTIVE',
          isRevoked: false,
          expiresAt: r.expiresAt
        });
        return r.token;
      };

      return { deps, loginLogs, refreshTokens, revokedRedis, createLoginSession: createLoginSessionFixed };
    }

    it('login on A -> rotate on B -> consumed token replay on C revokes ONLY affected session while sibling session B stays active', async () => {
      const store = buildInMemorySessionStore();
      const sessionA = crypto.randomUUID();
      const sessionB = crypto.randomUUID();

      // Login on Replica A (Device 1) + Device 2
      const rtA1 = store.createLoginSession(sessionA);
      const rtB1 = store.createLoginSession(sessionB);

      // Rotate on Replica B
      const rot1 = await rotateRefreshSession({ refreshToken: rtA1, deps: store.deps });
      assert.equal(rot1.ok, true);
      assert.equal(rot1.status, 200);
      assert.notEqual(rot1.refreshToken, rtA1);

      // Replay consumed token rtA1 on Replica C -> strict replay revocation commits BEFORE returning 401
      const replay = await rotateRefreshSession({ refreshToken: rtA1, deps: store.deps });
      assert.equal(replay.ok, false);
      assert.equal(replay.status, 401);
      assert.equal(replay.code, 'REFRESH_TOKEN_REPLAY');
      assert.equal(replay.clearCookies, true);
      assert.ok(store.revokedRedis.has(sessionA));

      // Even the newer rotated token rtA2 from sessionA MUST now fail because sessionA is durably REVOKED
      const postReplay = await rotateRefreshSession({ refreshToken: rot1.refreshToken, deps: store.deps });
      assert.equal(postReplay.ok, false);
      assert.equal(postReplay.status, 401);
      assert.equal(postReplay.code, 'SESSION_REVOKED');

      // Sibling sessionB remains unaffected and can still rotate cleanly
      const rotB = await rotateRefreshSession({ refreshToken: rtB1, deps: store.deps });
      assert.equal(rotB.ok, true);
      assert.equal(store.revokedRedis.has(sessionB), false);
    });

    it('parallel simultaneous refresh calls yield at most one successor + fail-safe 503 on store outage', async () => {
      const store = buildInMemorySessionStore();
      const sid = crypto.randomUUID();
      const rt = store.createLoginSession(sid);

      const [r1, r2] = await Promise.all([
        rotateRefreshSession({ refreshToken: rt, deps: store.deps }),
        rotateRefreshSession({ refreshToken: rt, deps: store.deps })
      ]);

      const successes = [r1, r2].filter((r) => r.ok);
      assert.equal(successes.length, 1);

      // Outage throws transaction error -> returns 503 without clearing cookies
      const outageDeps = {
        ...store.deps,
        runInTransaction: async () => {
          throw new Error('MongoPrimaryUnavailable');
        }
      };
      const outRes = await rotateRefreshSession({ refreshToken: successes[0].refreshToken, deps: outageDeps });
      assert.equal(outRes.ok, false);
      assert.equal(outRes.status, 503);
      assert.equal(outRes.clearCookies, false);
    });
  });

  describe('3. Gateway HMAC Trust, Spoofing Prevention & CSRF Protection', () => {
    it('strips untrusted identity headers and validates HMAC signature with skew protection', () => {
      const spoofed = {
        'x-gateway-authenticated': '1',
        'x-gateway-admin': '1',
        'x-user-email': 'victim@test.com',
        'x-admin-email': 'admin@test.com',
        authorization: 'Bearer keep-me'
      };
      stripUntrustedIdentityHeaders(spoofed);
      assert.equal(spoofed['x-gateway-authenticated'], undefined);
      assert.equal(spoofed['x-admin-email'], undefined);
      assert.equal(spoofed.authorization, 'Bearer keep-me');

      const identity = {
        isAdminSession: false,
        objectId: '6b1f9cc312097c3ca19f15d4',
        userId: 'FLIPI001',
        email: 'flipi1@test.com',
        role: 'user',
        sessionId: 'sess-hmac'
      };
      const signed = signGatewayIdentity(identity);
      const trustedHeaders = {
        'x-gateway-authenticated': '1',
        'x-gateway-admin': '0',
        'x-user-object-id': identity.objectId,
        'x-user-id': identity.userId,
        'x-user-email': identity.email,
        'x-user-role': identity.role,
        'x-session-id': identity.sessionId,
        'x-gateway-ts': signed.ts,
        'x-gateway-sig': signed.sig
      };

      const verified = verifyGatewayIdentityHeaders(trustedHeaders);
      assert.ok(verified);
      assert.equal(verified.userId, 'FLIPI001');

      // Mutating a header invalidates HMAC
      assert.equal(verifyGatewayIdentityHeaders({ ...trustedHeaders, 'x-user-id': 'FLIPI002' }), null);

      // attachTrustedGatewayIdentity rejects spoofed unsigned headers
      const spoofReq = { headers: { 'x-gateway-authenticated': '1', 'x-user-id': 'FLIPI002' } };
      assert.equal(attachTrustedGatewayIdentity(spoofReq), false);
    });

    it('enforces CSRF Origin check and double-submit token on cookie-authenticated mutations', () => {
      const csrfMw = createCsrfMiddleware();

      // Evil cross-site Origin denied
      const reqBadOrigin = {
        method: 'POST',
        originalUrl: '/api/auth/refresh',
        headers: { origin: 'https://evil-attacker.example', cookie: 'refreshToken=abc' },
        cookies: { refreshToken: 'abc' }
      };
      const resBadOrigin = createMockRes();
      let nextCalled = false;
      csrfMw(reqBadOrigin, resBadOrigin, () => { nextCalled = true; });
      assert.equal(nextCalled, false);
      assert.equal(resBadOrigin.statusCode, 403);
      assert.equal(resBadOrigin.body.code, 'CSRF_ORIGIN_DENIED');

      // Missing X-CSRF-Token denied on POST /api/auth/refresh
      const reqNoCsrf = {
        method: 'POST',
        originalUrl: '/api/auth/refresh',
        headers: { origin: 'https://flipibook.com', cookie: 'refreshToken=abc; flipibook_csrf=tok123' },
        cookies: { refreshToken: 'abc', [CSRF_COOKIE_NAME]: 'tok123' }
      };
      const resNoCsrf = createMockRes();
      csrfMw(reqNoCsrf, resNoCsrf, () => { nextCalled = true; });
      assert.equal(resNoCsrf.statusCode, 403);
      assert.equal(resNoCsrf.body.code, 'CSRF_TOKEN_INVALID');

      // Valid double-submit match allowed
      const reqOk = {
        method: 'POST',
        originalUrl: '/api/auth/refresh',
        headers: {
          origin: 'https://flipibook.com',
          [CSRF_HEADER_NAME]: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4'
        },
        cookies: {
          refreshToken: 'abc',
          [CSRF_COOKIE_NAME]: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4'
        }
      };
      const resOk = createMockRes();
      let okNext = false;
      csrfMw(reqOk, resOk, () => { okNext = true; });
      assert.equal(okNext, true);
    });
  });

  describe('4. Phase 3: Namespaced Redis Keys, Lua Rate Limiter & ZSET Job Leases', () => {
    it('isolates key and Pub/Sub namespaces across environments and hashes email segments', () => {
      const prevNs = process.env.REDIS_NAMESPACE;
      process.env.REDIS_NAMESPACE = 'prod';
      const prodRevoke = redisKeys.revokedSessionKey('sess-1');
      const prodChan = redisKeys.realtimeChannel();
      const prodEmail = redisKeys.subGuardKey('user@example.com');

      process.env.REDIS_NAMESPACE = 'test';
      const testRevoke = redisKeys.revokedSessionKey('sess-1');
      const testChan = redisKeys.realtimeChannel();

      assert.notEqual(prodRevoke, testRevoke);
      assert.notEqual(prodChan, testChan);
      assert.ok(!prodEmail.includes('user@example.com'));
      assert.ok(prodRevoke.startsWith('fb:prod:'));
      assert.ok(testRevoke.startsWith('fb:test:'));

      process.env.REDIS_NAMESPACE = prevNs;
    });

    it('enforces atomic Lua rate limiting with 429 Retry-After and fail-closed 503 option', async () => {
      let count = 0;
      let ttlSet = null;
      const mockRedis = {
        async eval(script, _numKeys, _key, windowSec) {
          assert.equal(script, ATOMIC_FIXED_WINDOW_LUA);
          count += 1;
          if (count === 1) ttlSet = Number(windowSec);
          return [count, ttlSet];
        }
      };

      const limiter = createRateLimiter({ windowMs: 60000, max: 2, redisOverride: mockRedis });
      const mkReq = () => ({ baseUrl: '/api/auth', path: '/login', headers: { 'x-real-ip': '203.0.113.5' }, body: {} });

      let passed = 0;
      await limiter(mkReq(), createMockRes(), () => { passed++; });
      await limiter(mkReq(), createMockRes(), () => { passed++; });
      assert.equal(passed, 2);

      const blockedRes = createMockRes();
      await limiter(mkReq(), blockedRes, () => { passed++; });
      assert.equal(blockedRes.statusCode, 429);
      assert.equal(blockedRes.headers['retry-after'], '60');
      assert.equal(blockedRes.body.code, 'RATE_LIMIT_EXCEEDED');

      // Fail-closed in production outage
      const prevNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      const failClosedLimiter = createRateLimiter({ windowMs: 60000, max: 2, failClosedWhenRedisDown: true });
      const outRes = createMockRes();
      await failClosedLimiter(mkReq(), outRes, () => {});
      process.env.NODE_ENV = prevNodeEnv;
      assert.equal(outRes.statusCode, 503);
      assert.equal(outRes.body.code, 'RATE_LIMIT_UNAVAILABLE');
    });

    it('tracks per-job ZSET leases idempotently so duplicate release cannot free another worker slot', async () => {
      const user = 'FLIPI_TEST_USER';
      const j1 = 'job-1';
      const j2 = 'job-2';
      const j3 = 'job-3';
      const j4 = 'job-4';

      assert.equal(await acquireUserQuota(user, j1), true);
      assert.equal(await acquireUserQuota(user, j2), true);
      assert.equal(await acquireUserQuota(user, j3), true);
      // Limit is 3 per user -> j4 blocked
      assert.equal(await acquireUserQuota(user, j4), false);

      // Duplicate release of j1 removes ONLY j1; j2 and j3 stay held
      await releaseUserQuota(user, j1);
      await releaseUserQuota(user, j1);

      // Now only 1 free slot (for j4), subsequent j5 must still block if limit=3
      assert.equal(await acquireUserQuota(user, j4), true);
      assert.equal(await acquireUserQuota(user, 'job-5'), false);

      // Global slot release idempotency
      const g1 = await acquireGlobalSlot('g-1');
      assert.equal(g1.acquired, true);
      await releaseGlobalSlot(g1.viaRedis, 'g-1');
      await releaseGlobalSlot(g1.viaRedis, 'g-1');
    });
  });
});
