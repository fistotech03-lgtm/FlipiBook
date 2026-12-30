import React from 'react';

/** One white card on the Settings page. */
export default function SettingsSection({ icon: Icon, title, description, action, children }) {
  return (
    <section className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
      <div className="flex items-center justify-between gap-[1vw] px-[1.25vw] py-[0.9vw] border-b border-slate-100">
        <div>
          <div className="flex items-center gap-[0.55vw]">
            <Icon className="w-[1.1vw] h-[1.1vw] text-[#4b5563] shrink-0" />
            <h2 className="text-[1vw] font-semibold text-slate-900">{title}</h2>
          </div>
          <p className="text-[0.76vw] text-slate-500 mt-[0.1vw] pl-[1.65vw]">{description}</p>
        </div>
        {action}
      </div>
      <div className="p-[1.25vw]">{children}</div>
    </section>
  );
}
