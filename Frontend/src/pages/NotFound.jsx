import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';

export default function NotFound() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-white text-slate-950 font-sans relative px-6 py-12">
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:40px_40px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)]" />

      <div className="relative z-10 max-w-md w-full text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 mb-6 rounded-2xl bg-[#FFF1EE] border border-[#FECACA] text-[#EC5137] shadow-sm">
          <Icon icon="lucide:file-question" className="w-8 h-8" />
        </div>

        <p className="text-xs font-bold tracking-[0.2em] uppercase text-slate-400 mb-2">
          Error 404
        </p>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 mb-3">
          Page not found
        </h1>
        <p className="text-sm sm:text-base text-slate-500 leading-relaxed mb-8">
          The page you&apos;re looking for doesn&apos;t exist or may have been moved.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-[#EC5137] hover:bg-[#d94229] text-white font-semibold rounded-full transition-colors text-sm"
          >
            <Icon icon="lucide:home" className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-full transition-colors text-sm cursor-pointer"
          >
            <Icon icon="lucide:arrow-left" className="w-4 h-4" />
            <span>Go Back</span>
          </button>
        </div>
      </div>

      <footer className="relative z-10 mt-12 text-xs text-slate-400">
        &copy; {new Date().getFullYear()} Fisto IDC. All rights reserved.
      </footer>
    </div>
  );
}
