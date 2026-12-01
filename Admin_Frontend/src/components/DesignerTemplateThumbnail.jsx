import React from 'react';

/**
 * Renders an uploaded template cover image or a styled angled dual-book mockup
 * matching the Designer My Templates card preview.
 */
export default function DesignerTemplateThumbnail({
  title = 'Product Catalogue',
  accentColor = '#EC5137',
  thumbnailUrl = '',
  className = 'w-[6.2vw] h-[4.1vw]',
}) {
  if (thumbnailUrl) {
    return (
      <div
        className={`${className} rounded-[0.45vw] overflow-hidden border border-gray-200/80 bg-[#f6ebe3] shrink-0`}
      >
        <img src={thumbnailUrl} alt={title} className="w-full h-full object-cover" />
      </div>
    );
  }

  return (
    <div
      className={`${className} rounded-[0.45vw] overflow-hidden border border-gray-200/70 bg-gradient-to-br from-[#f9ebe2] via-[#f4dfd3] to-[#ebd0c1] shrink-0 relative flex items-center justify-center p-[0.35vw]`}
    >
      {/* Left angled booklet */}
      <div
        className="w-[44%] h-[82%] rounded-[0.2vw] shadow-md flex flex-col justify-between p-[0.28vw] -rotate-6 -mr-[0.25vw] relative z-10 border border-white/40"
        style={{ backgroundColor: accentColor }}
      >
        <div className="space-y-[0.12vw]">
          <div className="w-[80%] h-[0.16vw] bg-white/85 rounded-full" />
          <div className="w-[55%] h-[0.14vw] bg-white/60 rounded-full" />
        </div>
        <div className="w-[65%] h-[0.28vw] bg-black/20 rounded-[0.08vw]" />
      </div>

      {/* Right angled booklet */}
      <div className="w-[46%] h-[84%] rounded-[0.2vw] bg-white shadow-md flex flex-col justify-between p-[0.28vw] rotate-6 border border-gray-200/80">
        <div
          className="w-full h-[45%] rounded-[0.12vw] opacity-85"
          style={{ backgroundColor: accentColor }}
        />
        <div className="space-y-[0.12vw]">
          <div className="w-[90%] h-[0.14vw] bg-gray-300 rounded-full" />
          <div className="w-[60%] h-[0.14vw] bg-gray-200 rounded-full" />
        </div>
      </div>
    </div>
  );
}
