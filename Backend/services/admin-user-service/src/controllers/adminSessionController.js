const AdminLog = require('../models/AdminLog');
const { InputError, handleRoute, parseId } = require('../utils/adminInput');
const { countryName, describeLocation, isLocalIp, resolveEffectiveIp } = require('../utils/clientInfo');
const {
  isActiveSession,
  findStaffSessions,
  endStaffSession,
  endStaffSessions
} = require('../../../../shared/utils/adminSessions');

const MAX_ACTIVITIES = 20;

// Session IDs stay on the server: screens use the record's database ID
const describeLog = (log, req) => ({
  id: String(log._id),
  browser: log.browser,
  operatingSystem: log.operatingSystem,
  location: (log.location || '').replace(/^Country: (\w{2})$/, (_all, code) => countryName(code) || 'Unknown Location'),
  ipAddress: log.ipAddress,
  loginTime: log.loginTime,
  isCurrent: Boolean(log.sessionId) && log.sessionId === req.admin.sessionId
});

const refreshCurrentLogIp = async (logs, req) => {
  const detectedIp = resolveEffectiveIp(req);
  if (isLocalIp(detectedIp)) return;
  const currentLog = logs.find((log) => Boolean(log.sessionId) && log.sessionId === req.admin.sessionId);
  if (!currentLog || !isLocalIp(currentLog.ipAddress)) return;
  const nextLocation = describeLocation(req, detectedIp);
  currentLog.ipAddress = detectedIp;
  currentLog.location = nextLocation;
  await AdminLog.updateOne(
    { _id: currentLog._id },
    { $set: { ipAddress: detectedIp, location: nextLocation } }
  ).catch(() => {});
};

// GET /api/admin/auth/sessions
const getOwnSessions = handleRoute('getOwnSessions', async (req, res) => {
  const logs = await findStaffSessions(req.admin.id);
  await refreshCurrentLogIp(logs, req);
  const sessions = logs.map((log) => ({ ...describeLog(log, req), lastActiveTime: log.lastActiveTime || log.loginTime }));
  sessions.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent)); // this device first
  return res.status(200).json({ success: true, sessions });
});

// GET /api/admin/auth/activity
const getOwnActivity = handleRoute('getOwnActivity', async (req, res) => {
  const logs = await AdminLog.find({ userObjectId: req.admin.id }).sort({ loginTime: -1 }).limit(MAX_ACTIVITIES).lean();
  await refreshCurrentLogIp(logs, req);
  const describeStatus = (log) => {
    if (log.status === 'FAILED') return 'failed';
    if (isActiveSession(log)) return log.eventType === 'NEW_DEVICE_LOGIN' ? 'new_device' : 'active';
    return 'ended';
  };
  return res.status(200).json({
    success: true,
    activities: logs.map((log) => ({ ...describeLog(log, req), status: describeStatus(log) }))
  });
});

// POST /api/admin/auth/sessions/end
const endOwnSession = handleRoute('endOwnSession', async (req, res) => {
  const ended = await endStaffSession(req.admin.id, parseId(req.body?.id, 'session'), {
    exceptSessionId: req.admin.sessionId
  });
  if (!ended) throw new InputError('This device is already signed out.', { status: 404 });
  return res.status(200).json({ success: true, message: 'Device signed out' });
});

// POST /api/admin/auth/sessions/end-others
const endOtherSessions = handleRoute('endOtherSessions', async (req, res) => {
  await endStaffSessions(req.admin.id, { exceptSessionId: req.admin.sessionId });
  return res.status(200).json({ success: true, message: 'Other devices were signed out' });
});

module.exports = { getOwnSessions, getOwnActivity, endOwnSession, endOtherSessions };
