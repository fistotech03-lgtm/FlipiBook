/** Admin sign-in sessions. The `adminlogs` record decides whether a session is still valid. */
const AdminLog = require('../models/AdminLog');
const { getRedis, isAvailable } = require('../redisClient');
const { realtimeChannel } = require('../redisKeys');

const ADMIN_SESSION_HOURS = 12;
const ADMIN_SESSION_MS = ADMIN_SESSION_HOURS * 60 * 60 * 1000;

const ACTIVITY_STEP_MS = 60 * 1000;

const activeSessions = () => ({
  status: 'ACTIVE',
  isRevoked: { $ne: true },
  loginTime: { $gt: new Date(Date.now() - ADMIN_SESSION_MS) }
});

/** The same rule as above, for a record that is already loaded. */
const isActiveSession = (log) =>
  log.status === 'ACTIVE' && !log.isRevoked && Date.now() - new Date(log.loginTime).getTime() < ADMIN_SESSION_MS;

/** Notes that a session was used, at most once a minute. Never delays or fails the request. */
const recordActivity = (session) => {
  const now = Date.now();
  if (!session?._id || now - new Date(session.lastActiveTime || 0).getTime() < ACTIVITY_STEP_MS) return;
  Promise.resolve(AdminLog.updateOne({ _id: session._id }, { $set: { lastActiveTime: new Date(now) } })).catch(() => {});
};

/** The session record, or null once it is signed out, ended by someone else or too old. */
const findActiveSession = async (sessionId) => {
  if (!sessionId || typeof sessionId !== 'string') return null;
  return AdminLog.findOne({ sessionId, ...activeSessions() }).lean();
};

/** Every place a staff member is signed in now, newest first. */
const findStaffSessions = (staffObjectId) =>
  AdminLog.find({ userObjectId: staffObjectId, ...activeSessions() })
    .select('sessionId browser operatingSystem location ipAddress loginTime lastActiveTime')
    .sort({ loginTime: -1 })
    .lean();

// The gateway closes the live connection, which returns an open admin page to the login screen.
// Best effort: the session is already refused without it.
const announceEnded = async (sessionIds) => {
  const redis = getRedis();
  if (!redis || !isAvailable()) return;
  await Promise.all(
    sessionIds.map((sessionId) =>
      redis.publish(realtimeChannel(), JSON.stringify({ type: 'session_revoked', sessionId, ts: Date.now() })).catch(() => {})
    )
  );
};

const endSessions = async (staffObjectId, exceptSessionId, extraFilter = {}) => {
  const filter = {
    userObjectId: staffObjectId,
    status: 'ACTIVE',
    ...(exceptSessionId ? { sessionId: { $ne: exceptSessionId } } : {}),
    ...extraFilter
  };
  const sessions = await AdminLog.find(filter).select('sessionId').lean();
  await AdminLog.updateMany(filter, { $set: { status: 'REVOKED', isRevoked: true, logoutTime: new Date() } });
  await announceEnded(sessions.map((session) => session.sessionId).filter(Boolean));
  return sessions.length;
};

/** Signs a staff member out everywhere, optionally keeping the session they are using now. */
const endStaffSessions = (staffObjectId, { exceptSessionId = '' } = {}) => endSessions(staffObjectId, exceptSessionId);

/** Signs out one device of a staff member, by the database ID of its record. False if there was none. */
const endStaffSession = async (staffObjectId, logId, { exceptSessionId = '' } = {}) =>
  (await endSessions(staffObjectId, exceptSessionId, { _id: logId })) > 0;

module.exports = {
  ADMIN_SESSION_HOURS,
  ADMIN_SESSION_MS,
  isActiveSession,
  recordActivity,
  findActiveSession,
  findStaffSessions,
  endStaffSession,
  endStaffSessions
};
