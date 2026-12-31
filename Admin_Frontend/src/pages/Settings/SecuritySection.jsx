import React from 'react';
import { KeyRound, LockKeyhole, Repeat } from 'lucide-react';

/** "Sign-in & Security" card, in the style of the customer account page. */
export default function SecuritySection({ isRecommended, onChangePassword }) {
  return (
    <section className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-[1.25vw]">
      <div className="flex items-center gap-[0.55vw]">
        <LockKeyhole className="w-[1.1vw] h-[1.1vw] text-[#4b5563]" />
        <h2 className="text-[1vw] font-semibold text-slate-900">Sign-in &amp; Security</h2>
      </div>
      <p className="text-[0.76vw] text-slate-500 mt-[0.1vw] mb-[1.1vw] pl-[1.65vw]">
        Manage your password and authentication safeguards
      </p>

      <div className="bg-[#f8f9fa] border border-[#f0f2f5] rounded-[0.75vw] p-[1.1vw] flex items-center justify-between gap-[1vw]">
        <div className="flex items-center gap-[0.9vw]">
          <div
            className={`w-[2.4vw] h-[2.4vw] rounded-[0.55vw] flex items-center justify-center shrink-0 shadow-xs border ${
              isRecommended ? 'bg-[#FFF8ED] border-[#FDE68A]/60 text-[#F59E0B]' : 'bg-white border-gray-200/80 text-gray-700'
            }`}
          >
            <KeyRound className="w-[1.05vw] h-[1.05vw]" />
          </div>
          <div>
            <div className="flex items-center gap-[0.5vw]">
              <span className="text-[0.85vw] font-semibold text-gray-800">Password</span>
              {isRecommended && (
                <span className="bg-[#FFF8ED] text-[#D97706] border border-[#FDE68A]/60 text-[0.68vw] font-medium px-[0.6vw] py-[0.15vw] rounded-full">
                  Action Needed
                </span>
              )}
            </div>
            <p className="text-[0.74vw] text-gray-500 mt-[0.1vw]">
              {isRecommended
                ? 'A new password is recommended for this account.'
                : 'Your account is secured with a password.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onChangePassword}
          className="shrink-0 flex items-center gap-[0.4vw] bg-[#EC5137] hover:bg-[#d94128] text-white text-[0.78vw] font-medium px-[1.1vw] py-[0.5vw] rounded-[0.5vw] shadow-xs transition-colors cursor-pointer active:scale-95"
        >
          <Repeat className="w-[0.85vw] h-[0.85vw]" />
          <span>Reset Password</span>
        </button>
      </div>
    </section>
  );
}
