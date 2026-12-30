import React, { useState } from 'react';
import { UserRound } from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { updateManagementStaffUser } from '../../services/adminApi';
import SettingsSection from './SettingsSection';

export default function ProfileSection() {
  const { adminUser, refreshSession, showToast } = useAdmin();
  const [name, setName] = useState(adminUser.name);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const cleanName = name.trim();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    if (!cleanName) {
      setError('Full name is required.');
      return;
    }
    setIsSaving(true);
    try {
      const res = await updateManagementStaffUser(adminUser.id, { name: cleanName });
      setName(res.user.name);
      showToast('Name updated successfully', 'success');
      refreshSession();
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to update your name. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const details = [
    ['Email', adminUser.email],
    ['User ID', adminUser.userId],
    ['Role', adminUser.designation]
  ];

  return (
    <SettingsSection
      icon={UserRound}
      title="My Profile"
      description="You can change your name. Super Admin manages the other details."
    >
      <form onSubmit={handleSubmit} className="flex items-end gap-[0.7vw] max-w-[34vw]">
        <div className="flex-1">
          <label htmlFor="profile-name" className="block text-[#334155] font-semibold text-[0.8vw] mb-[0.35vw]">
            Full name <span className="text-red-500">*</span>
          </label>
          <input
            id="profile-name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            aria-invalid={Boolean(error)}
            disabled={isSaving}
            className={`w-full bg-[#f8fafc] border ${error ? 'border-red-400' : 'border-gray-200'} text-[#1e293b] text-[0.82vw] rounded-[0.55vw] px-[1vw] py-[0.55vw] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white transition disabled:opacity-60`}
          />
        </div>
        <button
          type="submit"
          disabled={isSaving || cleanName === adminUser.name}
          className="bg-[#0f172a] hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[0.78vw] font-semibold px-[1.1vw] py-[0.6vw] rounded-[0.5vw] transition cursor-pointer"
        >
          {isSaving ? 'Saving...' : 'Save name'}
        </button>
      </form>
      {error && <p role="alert" className="text-[0.72vw] text-red-500 font-medium mt-[0.35vw]">{error}</p>}

      <dl className="grid grid-cols-3 gap-[1vw] mt-[1.2vw]">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[0.72vw] text-slate-500">{label}</dt>
            <dd className="text-[0.82vw] text-slate-800 font-medium mt-[0.15vw] break-words">{value || '—'}</dd>
          </div>
        ))}
      </dl>
    </SettingsSection>
  );
}
