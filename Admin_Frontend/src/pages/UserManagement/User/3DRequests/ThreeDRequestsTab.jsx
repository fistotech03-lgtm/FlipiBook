import React from 'react';
import { Box, Sparkles, Clock } from 'lucide-react';

export default function ThreeDRequestsTab({ user }) {
  return (
    <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[2.8vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] text-center space-y-[1.2vw]">
      {/* Icon Badge */}
      <div className="relative inline-flex items-center justify-center">
        <div className="w-[4.2vw] h-[4.2vw] rounded-[0.9vw] bg-amber-50 border border-amber-200/70 flex items-center justify-center text-amber-500 shadow-xs">
          <Box size="2.1vw" className="stroke-[1.6]" />
        </div>
        <div className="absolute -top-[0.3vw] -right-[0.3vw] w-[1.5vw] h-[1.5vw] rounded-full bg-[#F05338] text-white flex items-center justify-center shadow-xs">
          <Sparkles size="0.8vw" />
        </div>
      </div>

      {/* Heading & Description */}
      <div className="space-y-[0.4vw] max-w-[28vw] mx-auto">
        <div className="inline-flex items-center gap-[0.3vw] text-[0.68vw] font-semibold text-amber-700 bg-amber-50 border border-amber-200/70 px-[0.7vw] py-[0.2vw] rounded-full uppercase tracking-wider">
          <Clock size="0.7vw" />
          <span>Under Development</span>
        </div>

        <h3 className="text-[1vw] font-semibold text-slate-900 tracking-tight pt-[0.2vw]">
          3D Requests Feature is Coming Soon
        </h3>

        <p className="text-[0.78vw] text-slate-500 leading-relaxed">
          Custom 3D model asset generation, 3D interactive viewer customization, and request tracking for users will be available here soon.
        </p>
      </div>

      {/* Decorative Status Card */}
      <div className="inline-block bg-slate-50 border border-dashed border-slate-200 rounded-[0.55vw] px-[1.4vw] py-[0.65vw]">
        <span className="text-[0.72vw] text-slate-500 font-medium">
          Stay tuned! 3D model requests module will launch in an upcoming release.
        </span>
      </div>
    </div>
  );
}
