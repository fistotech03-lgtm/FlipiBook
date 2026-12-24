/**
 * Live signals for admin staff (Designer, Admin, Super Admin).
 * admin-user-service puts the signal on its response as a header; the API gateway takes it off
 * again and delivers it to the open live connections of the people in `to`.
 * It carries ids only: screens fetch the data themselves, so permissions stay on the server.
 */
const STAFF_EVENT_HEADER = 'x-staff-event';

// Keeps the header far below Node's 16 KB limit; beyond this every signed-in admin is told
const MAX_TARGETS = 300;
const EVERYONE = '*';

const staffKey = ({ userId, email } = {}) => {
  const id = String(userId || '').trim().toUpperCase();
  return id || String(email || '').trim().toLowerCase();
};

const staffKeys = (people = []) => [...new Set(people.map(staffKey).filter(Boolean))];

const setStaffEvent = (res, { to = [], notify = [], ...signal }) => {
  const isTooLong = to.length + notify.length > MAX_TARGETS;
  const value = JSON.stringify({
    ...signal,
    to: isTooLong ? EVERYONE : to,
    notify: isTooLong ? EVERYONE : notify
  });
  res.setHeader(STAFF_EVENT_HEADER, encodeURIComponent(value));
};

const parseStaffEvent = (header) => {
  if (!header) return null;
  try {
    const event = JSON.parse(decodeURIComponent(String(header)));
    return event && event.resource ? event : null;
  } catch (_) {
    return null;
  }
};

module.exports = { STAFF_EVENT_HEADER, EVERYONE, staffKey, staffKeys, setStaffEvent, parseStaffEvent };
