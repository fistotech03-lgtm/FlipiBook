import React, { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** Password input with a show/hide button and room for an error or hint underneath. */
export default function PasswordField({ label, value, onChange, error, hint, autoComplete = 'new-password', ...rest }) {
  const id = useId();
  const [isVisible, setIsVisible] = useState(false);
  const Icon = isVisible ? EyeOff : Eye;

  return (
    <div className="space-y-[0.35vw]">
      <label htmlFor={id} className="block text-[#334155] font-semibold text-[0.8vw]">
        {label} <span className="text-red-500">*</span>
      </label>
      <div className="relative">
        <input
          {...rest}
          id={id}
          type={isVisible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error || hint ? `${id}-help` : undefined}
          className={`w-full bg-[#f8fafc] border ${error ? 'border-red-400 focus:ring-red-400' : 'border-gray-200 focus:ring-blue-500'} text-[#1e293b] text-[0.82vw] rounded-[0.55vw] pl-[1vw] pr-[2.6vw] py-[0.55vw] focus:outline-none focus:ring-1 focus:bg-white transition disabled:opacity-60`}
        />
        <button
          type="button"
          onClick={() => setIsVisible(!isVisible)}
          aria-label={isVisible ? 'Hide password' : 'Show password'}
          className="absolute right-[0.8vw] top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
        >
          <Icon className="w-[0.9vw] h-[0.9vw]" />
        </button>
      </div>
      {(error || hint) && (
        <p id={`${id}-help`} className={error ? 'text-[0.72vw] text-red-500 font-medium' : 'text-[0.7vw] text-gray-400 leading-tight'}>
          {error || hint}
        </p>
      )}
    </div>
  );
}
