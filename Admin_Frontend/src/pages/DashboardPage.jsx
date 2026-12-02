import React from 'react';
import AdminHeaderActions from '../components/AdminHeaderActions';

export default function DashboardPage() {
  return (
    <div className="w-full space-y-[1.1vw] font-sans pb-[2vw] text-slate-800 antialiased">
      {/* Top Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            Dashboard
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Overview of platform activity, statistics, and system health.
          </p>
        </div>

        <AdminHeaderActions />
      </div>

      <div className="w-full min-h-[40vh] bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-col items-center justify-center text-center p-[2vw]">
        <div className="w-[3vw] h-[3vw] rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-[0.8vw]">
          <svg className="w-[1.5vw] h-[1.5vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="7" height="7"></rect>
            <rect x="14" y="3" width="7" height="7"></rect>
            <rect x="14" y="14" width="7" height="7"></rect>
            <rect x="3" y="14" width="7" height="7"></rect>
          </svg>
        </div>
        <h2 className="text-[1vw] font-semibold text-slate-900">Dashboard</h2>
        <p className="text-[0.76vw] text-slate-500 font-normal mt-[0.15vw]">
          This section is currently empty.
        </p>
      </div>
    </div>
  );
}
