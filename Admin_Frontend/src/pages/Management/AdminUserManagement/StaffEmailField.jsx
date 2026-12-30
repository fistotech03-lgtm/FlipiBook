import React, { useEffect, useId, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { isSameEmail, validateStaffEmail } from '../../../utils/staffEmail';

const TYPING_PAUSE_MS = 400;

/** Email input that checks the address shortly after typing stops. `error` comes from saving the form. */
export default function StaffEmailField({ value, onChange, error, users, isListLoaded, editingUser, disabled }) {
  const id = useId();
  const [checkedValue, setCheckedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setCheckedValue(value), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [value]);

  const isUnchanged = isSameEmail(value, editingUser?.email);
  const isChecked = Boolean(value) && checkedValue === value && !isUnchanged;
  const problem = error || (isChecked ? validateStaffEmail(value, users, editingUser?.id) : '');
  const isAvailable = isChecked && !problem && isListLoaded;

  let border = 'border-gray-200 focus:ring-blue-500';
  if (problem) border = 'border-red-400 focus:ring-red-400';
  else if (isAvailable) border = 'border-emerald-400 focus:ring-emerald-400';

  return (
    <div className="space-y-[0.35vw]">
      <label htmlFor={id} className="block text-[#334155] font-semibold text-[0.8vw]">
        Email ID <span className="text-red-500">*</span>
      </label>
      <div className="relative">
        <input
          id={id}
          type="email"
          name="staff-new-email"
          autoComplete="off"
          disabled={disabled}
          readOnly={!editingUser}
          onFocus={(e) => e.target.removeAttribute('readonly')}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(problem)}
          aria-describedby={`${id}-help`}
          placeholder="e.g. user@flipibook.com"
          className={`w-full bg-[#f8fafc] border ${border} text-[#1e293b] text-[0.82vw] rounded-[0.55vw] pl-[1vw] pr-[2.6vw] py-[0.55vw] focus:outline-none focus:ring-1 focus:bg-white transition`}
        />
        {isAvailable && (
          <CheckCircle2 className="absolute right-[0.8vw] top-1/2 -translate-y-1/2 w-[0.95vw] h-[0.95vw] text-emerald-500 pointer-events-none" />
        )}
      </div>
      <div id={`${id}-help`} aria-live="polite" className="text-[0.72vw] font-medium">
        {problem && <p className="text-red-500">{problem}</p>}
        {isAvailable && <p className="text-emerald-600">This email is available.</p>}
      </div>
    </div>
  );
}
