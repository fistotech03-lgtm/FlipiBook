// Mirrors Backend/shared/utils/adminPassword.js, which makes the final decision.
export const PASSWORD_HINT =
  'Must be 8–64 characters with at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special character.';

export const validatePassword = (password) => {
  if (!password) return 'Password is required.';
  if (password !== password.trim()) return 'Password cannot start or end with a space.';
  if (password.length < 8 || password.length > 64) return 'Password must be between 8 and 64 characters.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least 1 uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must contain at least 1 lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must contain at least 1 number.';
  if (!/[^A-Za-z0-9\s]/.test(password)) return 'Password must contain at least 1 special character.';
  return '';
};
