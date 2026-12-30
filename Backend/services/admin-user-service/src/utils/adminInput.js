/** Checks for everything the staff and role routes accept. Invalid input throws an InputError. */
const { ADMIN_MODULES } = require('../config/adminmodules');

class InputError extends Error {
  constructor(message, { status = 400, field, code } = {}) {
    super(message);
    this.status = status;
    this.body = { success: false, message, ...(field ? { field } : {}), ...(code ? { code } : {}) };
  }
}

const text = (value) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

const parseName = (value) => {
  const name = text(value);
  if (name.length < 2 || name.length > 80) {
    throw new InputError('Full name must be between 2 and 80 characters.', { field: 'name' });
  }
  if (!/\p{L}/u.test(name) || /[<>\p{C}]/u.test(name)) {
    throw new InputError('Full name contains characters that are not allowed.', { field: 'name' });
  }
  return name;
};

const parseEmail = (value) => {
  const email = text(value).toLowerCase();
  if (!email) throw new InputError('Email is required.', { field: 'email' });
  const isValid =
    email.length <= 254 &&
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(email);
  if (!isValid) throw new InputError('Enter a valid email address.', { field: 'email' });
  return email;
};

const parseStatus = (value) => {
  if (!['Active', 'De-Active'].includes(value)) {
    throw new InputError('Status must be Active or De-Active.', { field: 'status' });
  }
  return value;
};

const parseRoleName = (value) => {
  const name = text(value);
  if (name.length < 2 || name.length > 50) {
    throw new InputError('Role name must be between 2 and 50 characters.', { field: 'Role' });
  }
  if (!/\p{L}/u.test(name) || !/^[\p{L}\p{M}\p{N} &/-]+$/u.test(name)) {
    throw new InputError('Role name can use only letters, numbers, spaces, &, - and /.', { field: 'Role' });
  }
  return name;
};

const parseId = (value, label) => {
  const id = String(value || '').trim();
  if (!/^[0-9a-f]{24}$/i.test(id)) throw new InputError(`Invalid ${label} ID.`);
  return id;
};

const MODULE_NAMES = new Map(ADMIN_MODULES.map((module) => [module.name.toLowerCase(), module.name]));

/**
 * Accepts the page's [{ name, enabled }] list or the stored [{ "Dashboard": 1 }] list, and returns
 * the stored form with every module present. Modules left out are off.
 */
const parseAccess = (list) => {
  if (!Array.isArray(list)) throw new InputError('Permissions must be a list.', { field: 'permissions' });
  const enabled = new Map();
  for (const item of list) {
    const isObject = item && typeof item === 'object' && !Array.isArray(item);
    const entries = !isObject ? [] : 'name' in item ? [[item.name, item.enabled]] : Object.entries(item);
    if (entries.length !== 1) throw new InputError('Invalid permission entry.', { field: 'permissions' });
    const [[key, value]] = entries;
    const name = MODULE_NAMES.get(String(key).trim().toLowerCase());
    if (!name) throw new InputError('Unknown module in permissions.', { field: 'permissions' });
    if (![true, false, 0, 1].includes(value)) {
      throw new InputError(`Permission "${name}" must be on or off.`, { field: 'permissions' });
    }
    enabled.set(name, Boolean(value));
  }
  return ADMIN_MODULES.map(({ name }) => ({ [name]: enabled.get(name) ? 1 : 0 }));
};

const isDuplicateKey = (error, field) =>
  error?.code === 11000 && (!field || Object.keys(error.keyPattern || {}).includes(field));

const EMAIL_IN_USE = 'This email is already in use.';

/** Wraps a route: input problems and duplicates get their own reply, anything else a plain 500. */
const handleRoute = (label, handler) => async (req, res) => {
  try {
    return await handler(req, res);
  } catch (error) {
    if (error instanceof InputError) return res.status(error.status).json(error.body);
    if (isDuplicateKey(error)) {
      const isEmail = isDuplicateKey(error, 'email');
      const message = isEmail ? EMAIL_IN_USE : 'This record already exists. Please refresh and try again.';
      return res.status(409).json({ success: false, message, ...(isEmail ? { field: 'email' } : {}) });
    }
    console.error(`[${label}] Error:`, error);
    return res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};

module.exports = {
  InputError,
  EMAIL_IN_USE,
  parseName,
  parseEmail,
  parseStatus,
  parseRoleName,
  parseId,
  parseAccess,
  isDuplicateKey,
  handleRoute
};
