/** Readable IDs for staff (FLIPI_UIUX0001) and roles (R_ID01). */
const highestNumber = (ids, prefix) => {
  const start = prefix.toUpperCase();
  return ids.reduce((highest, id) => {
    const value = String(id || '').trim().toUpperCase();
    const digits = value.startsWith(start) ? value.slice(start.length) : '';
    return /^\d+$/.test(digits) ? Math.max(highest, Number(digits)) : highest;
  }, 0);
};

/** The next free staff ID for a role: FLIPI_ + the first 4 letters of its name + a number. */
const nextStaffId = (roleName, existingIds) => {
  const code = String(roleName || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'USER';
  const prefix = `FLIPI_${code}`;
  return `${prefix}${String(highestNumber(existingIds, prefix) + 1).padStart(4, '0')}`;
};

const ROLE_ID_PREFIX = 'R_ID';
const ROLE_ID_COUNTER = 'adminRoleId';
const formatRoleId = (number) => `${ROLE_ID_PREFIX}${String(number).padStart(2, '0')}`;
const highestRoleNumber = (roleIds) => highestNumber(roleIds, ROLE_ID_PREFIX);

module.exports = { nextStaffId, formatRoleId, highestRoleNumber, ROLE_ID_COUNTER };
