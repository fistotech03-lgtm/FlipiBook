const mongoose = require('mongoose');
const crypto = require('crypto');
const {
  SESSION_MAX_AGE_MS,
  REVOCATION_TTL_SEC,
  hashToken,
  verifyRefreshToken
} = require('../../../../shared/utils/jwtContract');
const {
  generateToken,
  generateRefreshTokenWithMeta
} = require('../utils/jwtHelper');
const { getRedis, isAvailable } = require('../../../../shared/redisClient');
const { revokedSessionKey, legacyRevokedSessionKey, realtimeChannel } = require('../../../../shared/redisKeys');
const LoginLog = require('../models/loginLog');
const RefreshToken = require('../../../../shared/models/RefreshToken');
const User = require('../../../../shared/models/User');

/**
 * Publish revocation marker to Redis with retry for both namespaced & legacy keys.
 * MongoDB remains authoritative; Redis accelerates gateway/service rejection.
 */
const publishSessionRevocation = async (sessionId, ttlSeconds = REVOCATION_TTL_SEC) => {
  if (!sessionId) return false;
  const redis = getRedis();
  if (!isAvailable() || !redis) return false;

  const keys = [revokedSessionKey(sessionId), legacyRevokedSessionKey(sessionId)];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const pipeline = typeof redis.pipeline === 'function' ? redis.pipeline() : null;
      if (pipeline) {
        for (const k of keys) pipeline.set(k, '1', 'EX', ttlSeconds);
        pipeline.publish(realtimeChannel(), JSON.stringify({ type: 'session_revoked', sessionId: String(sessionId), ts: Date.now() }));
        await pipeline.exec();
      } else {
        await Promise.all(keys.map((k) => redis.set(k, '1', 'EX', ttlSeconds)));
        await redis.publish(realtimeChannel(), JSON.stringify({ type: 'session_revoked', sessionId: String(sessionId), ts: Date.now() }));
      }
      return true;
    } catch (_) {
      if (attempt === 1) return false;
    }
  }
  return false;
};

const isReplicaSetAvailable = () => {
  try {
    const client = mongoose.connection?.getClient?.();
    const topoType = client?.topology?.description?.type || '';
    return /ReplicaSet|Sharded/i.test(topoType);
  } catch (_) {
    return false;
  }
};

const isRetryableMongoError = (err) => {
  if (!err) return false;
  if (typeof err.hasErrorLabel === 'function') {
    if (err.hasErrorLabel('TransientTransactionError') || err.hasErrorLabel('UnknownTransactionCommitResult')) {
      return true;
    }
  }
  return err.code === 112 || /WriteConflict/i.test(err.message || '');
};

/**
 * Execute callback inside MongoDB transaction when replica set is active,
 * otherwise execute directly using conditional atomic Mongoose operations.
 */
const runInSessionTransaction = async (fn, { maxRetries = 3 } = {}) => {
  const useTx = isReplicaSetAvailable();
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (!useTx) {
      return await fn(null);
    }
    const dbSession = await mongoose.startSession();
    try {
      let result;
      await dbSession.withTransaction(async () => {
        result = await fn(dbSession);
      });
      return result;
    } catch (err) {
      if (attempt < maxRetries - 1 && isRetryableMongoError(err)) {
        continue;
      }
      throw err;
    } finally {
      await dbSession.endSession().catch(() => {});
    }
  }
};

/**
 * Perform strict, replay-detecting refresh token rotation inside MongoDB transaction.
 * Never returns new tokens until DB commit succeeds.
 * On replay, commits durable session revocation BEFORE returning 401.
 */
const rotateRefreshSession = async ({ refreshToken, ipAddress = null, deviceInfo = null, deps = {} }) => {
  const verifyFn = deps.verifyRefreshToken || verifyRefreshToken;
  const decoded = verifyFn(refreshToken);

  if (!decoded || (!decoded.id && !decoded.sub && !decoded.userId) || !decoded.sessionId) {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_REFRESH_TOKEN',
      message: 'Invalid, malformed, or expired refresh token.',
      clearCookies: true
    };
  }

  const incomingHash = hashToken(refreshToken);
  const sessionId = String(decoded.sessionId);
  const LoginLogModel = deps.LoginLog || LoginLog;
  const RefreshTokenModel = deps.RefreshToken || RefreshToken;
  const UserModel = deps.User || User;
  const publishRevokeFn = deps.publishSessionRevocation || publishSessionRevocation;
  const txRunner = deps.runInTransaction || runInSessionTransaction;
  const signAccessFn = deps.signAccessToken || generateToken;
  const signRefreshFn = deps.signRefreshTokenWithMeta || generateRefreshTokenWithMeta;

  let txResult;
  try {
    txResult = await txRunner(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};
      const now = new Date();

      const tokenDoc = await RefreshTokenModel.findOne({ tokenHash: incomingHash }, null, opt);
      if (!tokenDoc) {
        return {
          action: 'reject',
          status: 401,
          code: 'REFRESH_TOKEN_UNKNOWN',
          message: 'Refresh token not recognized. Please sign in again.',
          clearCookies: true
        };
      }

      const sessionQuery = mongoose.Types.ObjectId.isValid(sessionId)
        ? { $or: [{ sessionId }, { _id: sessionId }] }
        : { sessionId };

      const loginSession = await LoginLogModel.findOne(sessionQuery, null, opt);
      if (!loginSession) {
        return {
          action: 'reject',
          status: 401,
          code: 'SESSION_NOT_FOUND',
          message: 'Login session no longer exists.',
          clearCookies: true
        };
      }

      // Check token/session binding
      if (tokenDoc.sessionId && String(tokenDoc.sessionId) !== String(loginSession.sessionId)) {
        return {
          action: 'reject',
          status: 401,
          code: 'TOKEN_SESSION_MISMATCH',
          message: 'Token does not match active login session.',
          clearCookies: true
        };
      }

      // Replay detection: presented token was already USED or replaced by a newer token
      const isAlreadyUsed = tokenDoc.status === 'USED';
      const isMismatchOnActive =
        loginSession.status === 'ACTIVE' &&
        !loginSession.isRevoked &&
        loginSession.currentTokenHash &&
        loginSession.currentTokenHash !== incomingHash;

      if (isAlreadyUsed || isMismatchOnActive) {
        await LoginLogModel.updateOne(
          { _id: loginSession._id },
          {
            $set: {
              status: 'REVOKED',
              isRevoked: true,
              revokedAt: now,
              logoutTime: now,
              revokedReason: 'REFRESH_TOKEN_REPLAY',
              eventType: 'SESSION_REPLAY_REVOKED'
            }
          },
          opt
        );
        await RefreshTokenModel.updateMany(
          { sessionId: loginSession.sessionId },
          {
            $set: {
              status: 'REVOKED',
              isRevoked: true,
              revokedAt: now,
              revokedReason: 'REFRESH_TOKEN_REPLAY'
            }
          },
          opt
        );
        // Return cleanly so transaction commits the revocation!
        return {
          action: 'replay_revoked',
          sessionId: loginSession.sessionId,
          userId: loginSession.userId,
          status: 401,
          code: 'REFRESH_TOKEN_REPLAY',
          message: 'Session revoked due to refresh token reuse detection.',
          clearCookies: true
        };
      }

      // Check explicit revocation or expiry
      const absoluteExpiresAt =
        loginSession.absoluteExpiresAt ||
        new Date((loginSession.loginTime ? new Date(loginSession.loginTime).getTime() : now.getTime()) + SESSION_MAX_AGE_MS);

      if (
        loginSession.status !== 'ACTIVE' ||
        loginSession.isRevoked === true ||
        tokenDoc.status === 'REVOKED' ||
        tokenDoc.isRevoked === true
      ) {
        return {
          action: 'reject',
          status: 401,
          code: 'SESSION_REVOKED',
          message: 'Session has been revoked or logged out.',
          clearCookies: true
        };
      }

      if (absoluteExpiresAt <= now || (tokenDoc.expiresAt && new Date(tokenDoc.expiresAt) <= now)) {
        await LoginLogModel.updateOne(
          { _id: loginSession._id, status: 'ACTIVE' },
          { $set: { status: 'EXPIRED', revokedReason: 'ABSOLUTE_SESSION_EXPIRED' } },
          opt
        );
        await RefreshTokenModel.updateMany(
          { sessionId: loginSession.sessionId, status: 'ACTIVE' },
          { $set: { status: 'REVOKED', isRevoked: true, revokedAt: now, revokedReason: 'ABSOLUTE_SESSION_EXPIRED' } },
          opt
        );
        return {
          action: 'reject',
          status: 401,
          code: 'SESSION_EXPIRED',
          message: 'Session deadline reached. Please sign in again.',
          clearCookies: true
        };
      }

      // Load current user
      const userObjId = loginSession.userObjectId || decoded.id || tokenDoc.userId;
      const user = userObjId
        ? await UserModel.findById(userObjId, 'name picture pictureCrop emailId userID isActive isDeleted', opt)
        : null;

      if (!user || user.isDeleted || user.isActive === false) {
        return {
          action: 'reject',
          status: 401,
          code: 'ACCOUNT_DISABLED',
          message: 'Account is inactive or no longer exists.',
          clearCookies: true
        };
      }

      const tokenPayload = {
        userId: user.userID || String(user._id),
        emailId: user.emailId,
        id: user._id,
        sessionId: loginSession.sessionId,
        deviceId: loginSession.deviceId || decoded.deviceId
      };

      const nextAccessToken = signAccessFn(tokenPayload, { absoluteExpiresAt });
      const nextRefresh = signRefreshFn(tokenPayload, { absoluteExpiresAt });
      const nextHash = hashToken(nextRefresh.token);

      // Conditional advance of authoritative session record (prevents race with logout or parallel refresh)
      const sessionCond = {
        _id: loginSession._id,
        status: 'ACTIVE',
        isRevoked: { $ne: true },
        ...(loginSession.currentTokenHash ? { currentTokenHash: incomingHash } : {})
      };

      const sessionUpdate = await LoginLogModel.updateOne(
        sessionCond,
        {
          $set: {
            currentTokenHash: nextHash,
            currentRefreshJti: nextRefresh.jti,
            absoluteExpiresAt,
            lastActiveAt: now
          }
        },
        opt
      );

      if (!sessionUpdate || sessionUpdate.modifiedCount !== 1) {
        const err = new Error('Concurrent session modification conflict');
        err.code = 112;
        throw err;
      }

      // Conditionally consume current refresh token
      const consumeUpdate = await RefreshTokenModel.updateOne(
        {
          _id: tokenDoc._id,
          status: { $ne: 'USED' },
          isRevoked: { $ne: true }
        },
        {
          $set: {
            status: 'USED',
            usedAt: now,
            replacedByJti: nextRefresh.jti
          }
        },
        opt
      );

      if (!consumeUpdate || consumeUpdate.modifiedCount !== 1) {
        const err = new Error('Concurrent refresh token consumption conflict');
        err.code = 112;
        throw err;
      }

      const nextTokenDoc = new RefreshTokenModel({
        userId: user._id,
        userCanonicalId: user.userID || String(user._id),
        emailId: (user.emailId || '').toLowerCase(),
        sessionId: loginSession.sessionId,
        familyId: loginSession.sessionId,
        jti: nextRefresh.jti,
        tokenHash: nextHash,
        status: 'ACTIVE',
        deviceId: loginSession.deviceId,
        deviceInfo: deviceInfo || tokenDoc.deviceInfo || 'Browser',
        ipAddress: ipAddress || tokenDoc.ipAddress,
        isRevoked: false,
        expiresAt: nextRefresh.expiresAt
      });
      await nextTokenDoc.save(opt);

      return {
        action: 'rotated',
        status: 200,
        accessToken: nextAccessToken,
        refreshToken: nextRefresh.token,
        expiresAt: nextRefresh.expiresAt,
        absoluteExpiresAt,
        sessionId: loginSession.sessionId,
        deviceId: loginSession.deviceId,
        user
      };
    });
  } catch (err) {
    console.error('[SessionRotationService] Unavailable / transaction failure:', err.message);
    return {
      ok: false,
      status: 503,
      code: 'SESSION_STORE_UNAVAILABLE',
      message: 'Session service temporarily unavailable. Please retry.',
      clearCookies: false
    };
  }

  if (txResult.action === 'replay_revoked') {
    await publishRevokeFn(txResult.sessionId, REVOCATION_TTL_SEC);
    console.warn(`[SecurityEvent] SESSION_REPLAY_REVOKED sessionId=${txResult.sessionId}`);
    return {
      ok: false,
      status: 401,
      code: txResult.code,
      message: txResult.message,
      clearCookies: true
    };
  }

  if (txResult.action !== 'rotated') {
    return {
      ok: false,
      status: txResult.status || 401,
      code: txResult.code || 'UNAUTHORIZED',
      message: txResult.message || 'Authentication failed.',
      clearCookies: Boolean(txResult.clearCookies)
    };
  }

  return {
    ok: true,
    ...txResult
  };
};

/**
 * Atomically persist both LoginLog and hashed RefreshToken in a single MongoDB transaction.
 * Throws retryable 503 error if either write fails or transaction aborts; never issues partial sessions.
 */
const persistLoginSessionWithRefresh = async ({
  loginLogData,
  refreshTokenData,
  deps = {}
}) => {
  const LoginLogModel = deps.LoginLog || LoginLog;
  const RefreshTokenModel = deps.RefreshToken || RefreshToken;
  const txRunner = deps.runInTransaction || runInSessionTransaction;
  const txActive = deps.isReplicaSet !== undefined ? deps.isReplicaSet : isReplicaSetAvailable();

  try {
    return await txRunner(async (dbSession) => {
      const opt = dbSession ? { session: dbSession } : {};

      const logInstance = new LoginLogModel(loginLogData);
      const savedLog = await logInstance.save(opt);
      if (!savedLog || !savedLog._id) {
        throw new Error('Failed to save authoritative LoginLog record');
      }

      try {
        const refreshInstance = new RefreshTokenModel(refreshTokenData);
        const savedRefresh = await refreshInstance.save(opt);
        if (!savedRefresh || !savedRefresh._id) {
          throw new Error('Failed to save RefreshToken record');
        }
        return { loginLog: savedLog, refreshTokenDoc: savedRefresh };
      } catch (refreshErr) {
        // Compensate on non-transactional standalone MongoDB if second write fails
        if (!dbSession && !txActive) {
          await LoginLogModel.deleteOne({ _id: savedLog._id }).catch(() => {});
        }
        throw refreshErr;
      }
    });
  } catch (err) {
    const wrapped = new Error(`Unable to persist authenticated session: ${err.message}`);
    wrapped.statusCode = 503;
    wrapped.code = 'SESSION_STORE_UNAVAILABLE';
    wrapped.retryable = true;
    throw wrapped;
  }
};

module.exports = {
  publishSessionRevocation,
  isReplicaSetAvailable,
  runInSessionTransaction,
  persistLoginSessionWithRefresh,
  rotateRefreshSession
};
