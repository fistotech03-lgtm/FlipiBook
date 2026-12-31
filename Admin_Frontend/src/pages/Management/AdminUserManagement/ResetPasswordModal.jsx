import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import PasswordField from '../../../components/PasswordField';
import { updateManagementStaffPassword } from '../../../services/adminApi';
import { PASSWORD_HINT, validatePassword } from '../../../utils/passwordPolicy';

export default function ResetPasswordModal({ user, onClose, onSaved }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    const problem = validatePassword(password);
    if (problem) {
      setError(problem);
      return;
    }
    setIsSaving(true);
    try {
      await updateManagementStaffPassword(user.id, password);
      onSaved();
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to reset the password. Please try again.');
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-[1.11vw]">
      <div role="dialog" aria-modal="true" aria-labelledby="reset-password-title" className="bg-white rounded-[1vw] shadow-2xl w-full max-w-[28vw] border border-gray-100">
        <div className="px-[1.5vw] py-[1.1vw] border-b border-gray-100 bg-[#f8fafc] rounded-t-[1vw]">
          <h3 id="reset-password-title" className="text-[1.05vw] font-semibold text-[#111827]">Reset Password</h3>
          <p className="text-[0.72vw] text-gray-500 mt-[0.1vw]">
            Set a temporary password for {user.name}. They can change it under Settings in the sidebar.
          </p>
        </div>
        <form onSubmit={handleSubmit} autoComplete="off" className="p-[1.5vw] space-y-[1.1vw]">
          <PasswordField
            label="Temporary password"
            value={password}
            onChange={(value) => {
              setPassword(value);
              setError('');
            }}
            error={error}
            hint={PASSWORD_HINT}
            disabled={isSaving}
            autoFocus
          />
          <div className="flex items-center justify-end gap-[0.7vw] pt-[1vw] border-t border-gray-100">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="text-[0.8vw] font-semibold text-[#475569] hover:bg-gray-100 disabled:opacity-50 px-[1.1vw] py-[0.5vw] rounded-[0.5vw] transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="bg-[#0f172a] hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[0.8vw] font-semibold px-[1.3vw] py-[0.5vw] rounded-[0.5vw] transition cursor-pointer flex items-center gap-[0.4vw]"
            >
              {isSaving && <Loader2 className="w-[0.9vw] h-[0.9vw] animate-spin" />}
              <span>{isSaving ? 'Saving...' : 'Reset Password'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
