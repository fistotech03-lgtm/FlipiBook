const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const MIN_LENGTH = 8;
const MAX_LENGTH = 64;
const BCRYPT_MAX_BYTES = 72;
const BCRYPT_ROUNDS = 12;

// Default passwords that shipped in earlier versions of this code
const KNOWN_DEFAULTS = new Set(['admin@123']);

const isPasswordHash = (value) => /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(String(value || ''));

const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

/** Staff password rules. Returns the problem to show, or '' when the password is acceptable. */
const getPasswordError = (password) => {
  if (typeof password !== 'string' || !password) return 'Password is required.';
  if (password !== password.trim()) return 'Password cannot start or end with a space.';
  if (password.length < MIN_LENGTH || password.length > MAX_LENGTH || Buffer.byteLength(password) > BCRYPT_MAX_BYTES) {
    return `Password must be between ${MIN_LENGTH} and ${MAX_LENGTH} characters.`;
  }
  if (!/[A-Z]/.test(password)) return 'Password must contain at least 1 uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must contain at least 1 lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must contain at least 1 number.';
  if (!/[^A-Za-z0-9\s]/.test(password)) return 'Password must contain at least 1 special character.';
  if (KNOWN_DEFAULTS.has(password.toLowerCase())) return 'This password is too common. Please choose another.';
  return '';
};

// Hash of a random value nobody knows
const UNKNOWN_ACCOUNT_HASH = '$2b$12$7ohdukuO5bXW/rZt9IeeseWCVv3ISl0vKZnIqR8Q7xkqCNcaNqXyC';

/** Takes as long as a real check, so response time does not reveal which accounts exist. */
const simulatePasswordCheck = async (candidate) => {
  await bcrypt.compare(candidate, UNKNOWN_ACCOUNT_HASH);
  return false;
};

/** Checks a password against its stored value. Readable values exist only until they are migrated. */
const matchesStoredPassword = async (candidate, stored) => {
  if (!candidate || !stored) return false;
  if (isPasswordHash(stored)) return bcrypt.compare(candidate, stored);
  const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();
  return crypto.timingSafeEqual(digest(candidate), digest(stored));
};

module.exports = { isPasswordHash, hashPassword, getPasswordError, matchesStoredPassword, simulatePasswordCheck };
