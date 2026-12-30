import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAdmin } from '../context/AdminContext';
import PasswordField from './PasswordField';
import { primaryButton, secondaryButton } from './ResetCodeForm';
import { changeOwnPassword } from '../services/adminApi';
import { PASSWORD_HINT, validatePassword } from '../utils/passwordPolicy';

/** Changes the signed-in person's own password. `onDone` runs after a save or on Cancel. */
export default function ChangePasswordForm({ onDone }) {
  const { refreshSession, showToast } = useAdmin();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  const setField = (name) => (value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors({});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;

    const found = {
      current: form.current ? '' : 'Enter your current password.',
      next: validatePassword(form.next) ||
        (form.next === form.current ? 'New password must be different from the current password.' : ''),
      confirm: form.confirm === form.next ? '' : 'Passwords do not match.'
    };
    if (found.current || found.next || found.confirm) {
      setErrors(found);
      return;
    }

    setIsSaving(true);
    try {
      await changeOwnPassword(form.current, form.next);
      showToast('Password changed successfully', 'success');
      onDone();
      refreshSession();
    } catch (err) {
      setErrors({ form: err?.response?.data?.message || 'Unable to change password. Please try again.' });
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-[0.8vw]">
      {errors.form && (
        <p role="alert" className="p-[0.6vw] rounded-[0.55vw] bg-rose-50 border border-rose-200 text-rose-700 text-[0.74vw] font-medium">
          {errors.form}
        </p>
      )}
      <PasswordField
        label="Current password"
        autoComplete="current-password"
        value={form.current}
        onChange={setField('current')}
        error={errors.current}
        disabled={isSaving}
      />
      <PasswordField
        label="New password"
        value={form.next}
        onChange={setField('next')}
        error={errors.next}
        hint={PASSWORD_HINT}
        disabled={isSaving}
      />
      <PasswordField
        label="Confirm new password"
        value={form.confirm}
        onChange={setField('confirm')}
        error={errors.confirm}
        disabled={isSaving}
      />
      <div className="flex items-center gap-[0.6vw] pt-[0.2vw]">
        <button
          type="submit"
          disabled={isSaving}
          className={primaryButton}
        >
          {isSaving && <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin" />}
          <span>{isSaving ? 'Saving...' : 'Save password'}</span>
        </button>
        <button
          type="button"
          onClick={onDone}
          disabled={isSaving}
          className={secondaryButton}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
