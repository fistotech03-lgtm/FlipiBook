// Same rules as the server (adminInput.js), which checks again when the form is saved
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

const normalize = (email) => String(email || '').trim().toLowerCase();

/** The problem with a staff email, or '' when it can be used. `ownId` is the person being edited. */
export const validateStaffEmail = (value, users, ownId) => {
  const email = normalize(value);
  if (!email) return 'Email is required.';
  if (email.length > 254 || !EMAIL.test(email)) return 'Enter a valid email address.';
  const isTaken = users.some((user) => user.id !== ownId && normalize(user.email) === email);
  return isTaken ? 'This email is already in use.' : '';
};

export const isSameEmail = (a, b) => normalize(a) === normalize(b);
