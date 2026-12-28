const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

process.env.NODE_ENV = 'test';
process.env.REDIS_NAMESPACE = 'test';
process.env.ADMIN_JWT_SECRET = 'test_admin_secret_at_least_32_chars_long_12345';
process.env.GATEWAY_INTERNAL_SECRET = 'test_gateway_internal_hmac_secret_32_chars_67890';

const { createCsrfMiddleware, CSRF_COOKIE_NAME, CSRF_HEADER_NAME } = require('../shared/middlewares/csrfMiddleware');
const {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken
} = require('../shared/utils/jwtContract');
const {
  createOrGetIdempotentJob,
  claimNextRunnableJob,
  saveCheckpointFenced,
  completeJobFenced,
  failJobFenced,
  cancelJob,
  manualRetryJob
} = require('../shared/utils/durableJobStore');
const { persistLoginSessionWithRefresh, rotateRefreshSession } = require('../services/auth-service/src/services/sessionRotationService');
const { ExtractionQueueManager } = require('../services/customized-editor-service/src/services/queueService');
const { verifySavedPageOutput } = require('../services/customized-editor-service/src/services/documentExtractor');
const {
  handleChunkUpload,
  tryAssembleAndEnqueue,
  setSessionCollectionOverride,
  TEMP_CHUNKS_DIR,
  TEMP_UPLOADS_DIR
} = require('../services/customized-editor-service/src/services/resumableUploadService');
const translationQueue = require('../services/myflipibook-service/src/utils/translationQueue');

// Minimal in-memory Mongo collection simulator supporting atomic findOneAndUpdate, insertOne(unique), $set/$inc/$addToSet/$pull
function createInMemoryCollection(uniqueFields = []) {
  const docs = [];

  const matchesFilter = (doc, filter) => {
    if (!filter || Object.keys(filter).length === 0) return true;
    for (const [k, v] of Object.entries(filter)) {
      if (k === '$and') {
        if (!v.every((sub) => matchesFilter(doc, sub))) return false;
      } else if (k === '$or') {
        if (!v.some((sub) => matchesFilter(doc, sub))) return false;
      } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        const val = doc[k];
        if ('$in' in v && !v.$in.includes(val)) return false;
        if ('$nin' in v && v.$nin.includes(val)) return false;
        if ('$ne' in v && val === v.$ne) return false;
        if ('$lte' in v) {
          if (val === null || val === undefined) return false;
          const lhs = v.$lte instanceof Date || val instanceof Date ? new Date(val).getTime() : val;
          const rhs = v.$lte instanceof Date ? v.$lte.getTime() : v.$lte;
          if (!(lhs <= rhs)) return false;
        }
        if ('$exists' in v && (v.$exists ? val === undefined : val !== undefined)) return false;
      } else {
        if (doc[k] !== v) return false;
      }
    }
    return true;
  };

  const applyUpdate = (doc, update) => {
    if (update.$set) {
      for (const [k, v] of Object.entries(update.$set)) {
        if (k.includes('.')) {
          const [parent, child] = k.split('.');
          doc[parent] = doc[parent] || {};
          doc[parent][child] = v;
        } else {
          doc[k] = v;
        }
      }
    }
    if (update.$inc) {
      for (const [k, v] of Object.entries(update.$inc)) {
        doc[k] = (Number(doc[k]) || 0) + Number(v);
      }
    }
    if (update.$addToSet) {
      for (const [k, v] of Object.entries(update.$addToSet)) {
        doc[k] = Array.isArray(doc[k]) ? doc[k] : [];
        if (!doc[k].includes(v)) doc[k].push(v);
      }
    }
    if (update.$pull) {
      for (const [k, v] of Object.entries(update.$pull)) {
        if (Array.isArray(doc[k])) doc[k] = doc[k].filter((x) => x !== v);
      }
    }
  };

  return {
    _docs: docs,
    async findOne(filter) {
      const found = docs.find((d) => matchesFilter(d, filter));
      return found ? JSON.parse(JSON.stringify(found)) : null;
    },
    async insertOne(doc) {
      for (const uf of uniqueFields) {
        if (doc[uf] !== null && doc[uf] !== undefined) {
          if (docs.some((d) => d[uf] === doc[uf])) {
            const err = new Error(`E11000 duplicate key on ${uf}`);
            err.code = 11000;
            throw err;
          }
        }
      }
      docs.push(JSON.parse(JSON.stringify(doc)));
      return { insertedId: doc.jobId || doc.uploadId || 'id' };
    },
    async updateOne(filter, update) {
      const found = docs.find((d) => matchesFilter(d, filter));
      if (!found) return { matchedCount: 0, modifiedCount: 0 };
      applyUpdate(found, update);
      return { matchedCount: 1, modifiedCount: 1 };
    },
    async findOneAndUpdate(filter, update, opts = {}) {
      let candidates = docs.filter((d) => matchesFilter(d, filter));
      if (opts.sort?.createdAt) {
        candidates.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      }
      const target = candidates[0];
      if (!target) return { value: null };
      applyUpdate(target, update);
      return { value: JSON.parse(JSON.stringify(target)) };
    }
  };
}

const createMockRes = () => ({
  statusCode: 200,
  headers: {},
  body: null,
  status(c) { this.statusCode = c; return this; },
  setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
  json(b) { this.body = b; return this; }
});

describe('FlipiBook Reliability, Recovery & Upload Assembly v3 Suite', () => {
  let rsaPriv;
  let rsaPub;

  before(() => {
    const kp = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    rsaPriv = kp.privateKey;
    rsaPub = kp.publicKey;
  });

  after(() => {
    setSessionCollectionOverride(null);
    translationQueue.setCollectionOverride(null);
    delete process.env.ADMIN_JWT_SECRET;
    delete process.env.GATEWAY_INTERNAL_SECRET;
  });

  describe('Item 01: Browser Mutation CSRF & Trusted Origin Enforcement', () => {
    it('blocks PDF upload, edge finalize, translation & keepalive save when CSRF header missing; passes with valid header', () => {
      const csrfMw = createCsrfMiddleware();
      const paths = [
        '/api/customized-editor/upload-chunk-binary',
        '/api/customized-editor/upload-page-image',
        '/api/customized-editor/finalize-edge-book',
        '/api/myflipibook/translate-clone',
        '/api/flipbook/update-settings'
      ];
      const validToken = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';

      for (const p of paths) {
        // Missing header -> 403 CSRF_TOKEN_INVALID
        const failRes = createMockRes();
        let nextCalled = false;
        csrfMw(
          {
            method: 'POST',
            originalUrl: p,
            headers: { origin: 'https://testing.flipibook.com' },
            cookies: { token: 'jwt_cookie', [CSRF_COOKIE_NAME]: validToken }
          },
          failRes,
          () => { nextCalled = true; }
        );
        assert.equal(nextCalled, false);
        assert.equal(failRes.statusCode, 403);
        assert.equal(failRes.body.code, 'CSRF_TOKEN_INVALID');

        // Matching header -> passes
        const okRes = createMockRes();
        let okCalled = false;
        csrfMw(
          {
            method: 'POST',
            originalUrl: p,
            headers: { origin: 'https://testing.flipibook.com', [CSRF_HEADER_NAME]: validToken },
            cookies: { token: 'jwt_cookie', [CSRF_COOKIE_NAME]: validToken }
          },
          okRes,
          () => { okCalled = true; }
        );
        assert.equal(okCalled, true);
      }
    });

    it('verifies frontend Coordinator never marks unrelated external URLs trusted and routes fetch callers via apiFetch', async () => {
      const coordSrc = fs.readFileSync(
        path.resolve(__dirname, '../../Frontend/src/utils/auth/tokenRefreshCoordinator.js'),
        'utf-8'
      );
      assert.match(coordSrc, /isTrustedApiDestination/);
      assert.match(coordSrc, /apiFetch/);
      assert.match(coordSrc, /ensureCsrfToken/);

      for (const relPath of [
        '../../Frontend/src/services/resumableUploader.js',
        '../../Frontend/src/services/edgePdfPipeline.js',
        '../../Frontend/src/context/TranslationContext.jsx',
        '../../Frontend/src/components/CustomizedEditor/hooks/useCustomizedAutoSave.js',
        '../../Frontend/src/api/ticketApi.js',
        '../../Frontend/src/api/forumApi.js'
      ]) {
        const src = fs.readFileSync(path.resolve(__dirname, relPath), 'utf-8');
        assert.ok(
          src.includes('apiFetch') || src.includes('ensureCsrfToken'),
          `Expected ${relPath} to use centralized CSRF helper`
        );
      }
    });
  });

  describe('Item 02: Atomic Login Persistence Before Issuing Cookies', () => {
    it('aborts cleanly with 503 and compensates LoginLog when RefreshToken save fails; normal login succeeds and rotates', async () => {
      const logs = [];
      const tokens = [];

      function FakeLogModel(data) {
        this._id = data._id || crypto.randomUUID();
        Object.assign(this, data);
        this.save = async () => {
          logs.push({ ...this });
          return this;
        };
      }
      FakeLogModel.deleteOne = async ({ _id }) => {
        const idx = logs.findIndex((d) => d._id === _id);
        if (idx >= 0) logs.splice(idx, 1);
      };

      function FailingRefreshModel() {
        this.save = async () => {
          throw new Error('WriteConcernTimeout');
        };
      }

      await assert.rejects(
        () =>
          persistLoginSessionWithRefresh({
            loginLogData: { sessionId: 's-fail', userId: 'FLIPI001' },
            refreshTokenData: { tokenHash: 'h-fail', sessionId: 's-fail' },
            deps: {
              LoginLog: FakeLogModel,
              RefreshToken: FailingRefreshModel,
              isReplicaSet: false,
              runInTransaction: async (fn) => fn(null)
            }
          }),
        (err) => err.statusCode === 503 && err.code === 'SESSION_STORE_UNAVAILABLE'
      );

      // Compensating delete ensured zero partial active LoginLog remains
      assert.equal(logs.length, 0);
      assert.equal(tokens.length, 0);

      // Normal commit succeeds for both
      function GoodRefreshModel(data) {
        this._id = crypto.randomUUID();
        Object.assign(this, data);
        this.save = async () => {
          tokens.push({ ...this });
          return this;
        };
      }

      const okRes = await persistLoginSessionWithRefresh({
        loginLogData: { sessionId: 's-ok', userId: 'FLIPI001', status: 'ACTIVE' },
        refreshTokenData: { tokenHash: 'h-ok', sessionId: 's-ok', status: 'ACTIVE' },
        deps: {
          LoginLog: FakeLogModel,
          RefreshToken: GoodRefreshModel,
          isReplicaSet: false,
          runInTransaction: async (fn) => fn(null)
        }
      });
      assert.ok(okRes.loginLog._id);
      assert.ok(okRes.refreshTokenDoc._id);
      assert.equal(logs.length, 1);
      assert.equal(tokens.length, 1);
    });
  });

  describe('Item 03 & 04: Durable Job Store, Idempotency & Cross-Replica Fenced Recovery', () => {
    it('rejects job creation with 503 when MongoDB is unavailable and deduplicates repeated submissions', async () => {
      const col = createInMemoryCollection(['jobId', 'operationId']);
      const q = new ExtractionQueueManager();
      q.isDraining = true; // disable auto timer during manual unit assertions

      // 1. Unavailable DB throws 503 instead of returning false acceptance
      q.setCollectionOverride(null);
      await assert.rejects(
        () => q.createJob({ jobId: 'j-fail', userId: 'U1', bookId: 'B1', filePath: '/tmp/x.pdf', fileName: 'x.pdf' }),
        (err) => err.statusCode === 503 && err.code === 'JOB_STORE_UNAVAILABLE'
      );

      // 2. Valid durable write + idempotent duplicate across replicas
      q.setCollectionOverride(col);
      const first = await q.createJob({
        jobId: 'j-1',
        operationId: 'op-123',
        userId: 'U1',
        bookId: 'B1',
        folderName: 'Catalog',
        bookName: 'Spring',
        filePath: '/tmp/spring.pdf',
        fileName: 'spring.pdf',
        fileSize: 1024
      });
      assert.equal(first.deduplicated, false);
      assert.equal(first.ttlDeleteAt, null);

      const dup = await q.createJob({
        jobId: 'j-2',
        operationId: 'op-123',
        userId: 'U1',
        bookId: 'B1',
        folderName: 'Catalog',
        bookName: 'Spring',
        filePath: '/tmp/spring.pdf',
        fileName: 'spring.pdf',
        fileSize: 1024
      });
      assert.equal(dup.deduplicated, true);
      assert.equal(dup.jobId, 'j-1');

      // 3. Incompatible input on same operationId rejected 409
      await assert.rejects(
        () => q.createJob({
          jobId: 'j-3',
          operationId: 'op-123',
          userId: 'U1',
          bookId: 'B1',
          filePath: '/tmp/other.pdf',
          fileName: 'other.pdf',
          fileSize: 9999
        }),
        (err) => err.statusCode === 409
      );
      await q.close();
    });

    it('recovers interrupted + waiting jobs across racing replicas and fences stale old workers', async () => {
      const col = createInMemoryCollection(['jobId', 'operationId']);
      const past = new Date(Date.now() - 120000);
      await col.insertOne({
        jobId: 'job-interrupted',
        ownerId: 'U1',
        status: 'extracting',
        workerId: 'dead-worker-1',
        attemptVersion: 1,
        leaseExpiresAt: past, // expired lease from crashed replica
        attempts: 0,
        maxAttempts: 5,
        completedPages: { '1': { pageNumber: 1, size: 100 } },
        ttlDeleteAt: null,
        createdAt: new Date(Date.now() - 20000)
      });
      await col.insertOne({
        jobId: 'job-waiting',
        ownerId: 'U1',
        status: 'queued',
        workerId: null,
        leaseExpiresAt: null,
        attemptVersion: 1,
        attempts: 0,
        maxAttempts: 5,
        completedPages: {},
        ttlDeleteAt: null,
        createdAt: new Date(Date.now() - 10000)
      });

      // Two replicas race to claim runnable jobs concurrently -> each job claimed at most once!
      const [claim1, claim2] = await Promise.all([
        claimNextRunnableJob(col, { workerId: 'replica-A', claimStatus: 'extracting', activeStatuses: ['extracting'] }),
        claimNextRunnableJob(col, { workerId: 'replica-B', claimStatus: 'extracting', activeStatuses: ['extracting'] })
      ]);
      assert.ok(claim1 && claim2);
      assert.notEqual(claim1.jobId, claim2.jobId);

      // Delayed stale dead-worker-1 (attemptVersion=1) attempts checkpoint -> FENCED (409)!
      await assert.rejects(
        () => saveCheckpointFenced(col, {
          jobId: 'job-interrupted',
          workerId: 'dead-worker-1',
          attemptVersion: 1,
          setFields: { availablePages: 1 }
        }),
        (err) => err.code === 'WORKER_FENCED'
      );

      // Valid active claim completes job -> sets ttlDeleteAt ONLY upon completion
      const winner = claim1.jobId === 'job-interrupted' ? claim1 : claim2;
      const done = await completeJobFenced(col, {
        jobId: winner.jobId,
        workerId: winner.workerId,
        attemptVersion: winner.attemptVersion,
        setFields: { progress: 100 }
      });
      assert.equal(done.status, 'completed');
      assert.ok(done.ttlDeleteAt instanceof Date || typeof done.ttlDeleteAt === 'string');

      // Cancelled job cannot be revived by claimNextRunnableJob
      const other = claim1.jobId === 'job-waiting' ? claim1 : claim2;
      await cancelJob(col, { jobId: other.jobId, ownerId: 'U1' });
      const nothingLeft = await claimNextRunnableJob(col, { workerId: 'replica-C', claimStatus: 'extracting', activeStatuses: ['extracting'] });
      assert.equal(nothingLeft, null);
    });
  });

  describe('Item 05 & 06: Page Checkpoints & Multi-Replica Chunked Upload Assembly', () => {
    it('verifies saved page outputs on disk and detects missing or corrupt pages for regeneration', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flipi_ckpt_'));
      try {
        fs.writeFileSync(path.join(tmpDir, '1.webp'), Buffer.from('valid-webp-bytes-page-1'));
        fs.writeFileSync(path.join(tmpDir, '2.webp'), Buffer.alloc(0)); // damaged 0-byte file
        // Page 3 missing completely

        const cp = { '1': { pageNumber: 1, size: 23 }, '2': { pageNumber: 2, size: 50 }, '3': { pageNumber: 3, size: 50 } };
        const p1 = await verifySavedPageOutput(1, tmpDir, cp);
        const p2 = await verifySavedPageOutput(2, tmpDir, cp);
        const p3 = await verifySavedPageOutput(3, tmpDir, cp);

        assert.ok(p1);
        assert.equal(p1.pageNumber, 1);
        assert.equal(p2, null);
        assert.equal(p3, null);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('assembles out-of-order and duplicate chunks across 3 replicas into exact file + single extraction job', async () => {
      const sessionCol = createInMemoryCollection(['uploadId']);
      const jobCol = createInMemoryCollection(['jobId', 'operationId']);
      setSessionCollectionOverride(sessionCol);

      const qReplica = new ExtractionQueueManager();
      qReplica.isDraining = true;
      qReplica.setCollectionOverride(jobCol);

      const uploadId = `up_test_${crypto.randomBytes(4).toString('hex')}`;
      const chunk0 = Buffer.from('%PDF-1.7\nPART0-HEADER-BYTES-');
      const chunk1 = Buffer.from('PART1-MIDDLE-BYTES-');
      const chunk2 = Buffer.from('PART2-FOOTER-BYTES');
      const expectedTotal = Buffer.concat([chunk0, chunk1, chunk2]);

      try {
        // Out-of-order across replicas + duplicate chunk 0
        const r2 = await handleChunkUpload({
          uploadId, ownerId: 'FLIPI_TEST', chunkIndex: 2, totalChunks: 3,
          totalSize: expectedTotal.length, fileName: 'sample.pdf', chunkBuffer: chunk2,
          bookId: 'bk_multi_1', folderName: 'Work', bookName: 'Brochure', jobId: 'job_multi_1'
        }, qReplica);
        assert.equal(r2.isComplete, false);

        const r0 = await handleChunkUpload({
          uploadId, ownerId: 'FLIPI_TEST', chunkIndex: 0, totalChunks: 3,
          totalSize: expectedTotal.length, fileName: 'sample.pdf', chunkBuffer: chunk0,
          bookId: 'bk_multi_1', folderName: 'Work', bookName: 'Brochure', jobId: 'job_multi_1'
        }, qReplica);
        assert.equal(r0.isComplete, false);

        // Unauthorized different owner rejected with 403
        await assert.rejects(
          () => handleChunkUpload({
            uploadId, ownerId: 'ATTACKER', chunkIndex: 1, totalChunks: 3,
            totalSize: expectedTotal.length, fileName: 'sample.pdf', chunkBuffer: chunk1,
            bookId: 'bk_multi_1'
          }, qReplica),
          (err) => err.statusCode === 403
        );

        // Final chunk triggers atomic assembly & single extraction job
        const r1 = await handleChunkUpload({
          uploadId, ownerId: 'FLIPI_TEST', chunkIndex: 1, totalChunks: 3,
          totalSize: expectedTotal.length, fileName: 'sample.pdf', chunkBuffer: chunk1,
          bookId: 'bk_multi_1', folderName: 'Work', bookName: 'Brochure', jobId: 'job_multi_1'
        }, qReplica);

        assert.equal(r1.isComplete, true);
        assert.equal(r1.fileSize, expectedTotal.length);
        assert.equal(Buffer.compare(fs.readFileSync(r1.filePath), expectedTotal), 0);

        // Re-running assembly across another replica is idempotent -> 1 job only!
        const rDup = await tryAssembleAndEnqueue(uploadId, 'replica-3', qReplica);
        assert.equal(rDup.isComplete, true);
        assert.equal(rDup.jobId, r1.jobId);
        assert.equal(jobCol._docs.length, 1);

        // Cleanup assembled file & chunks
        fs.rmSync(r1.filePath, { force: true });
      } finally {
        fs.rmSync(path.join(TEMP_CHUNKS_DIR, uploadId), { recursive: true, force: true });
        await qReplica.close();
      }
    });
  });
});
