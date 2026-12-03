import React, { useLayoutEffect, useRef, useState } from 'react';
import { Check, Minus } from 'lucide-react';

const formatInr = (value) => Number(value || 0).toLocaleString('en-IN');


const PricingComparisonTable = ({
  plans = [],
  comparisonSections = [],
  isLoading = false,
  selectedCol,
  setSelectedCol,
  isAnnual
}) => {
  // The sticky header lets go as soon as the table's last row is on screen, so from then on the
  // whole table (header included) scrolls away together. Release distance = viewport height minus
  // header height, kept below the body height so the header still sticks for the rest of the table.
  const headerRef = useRef(null);
  const bodyRef = useRef(null);
  const [release, setRelease] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      const header = headerRef.current;
      const headerH = header?.offsetHeight || 0;
      const bodyH = bodyRef.current?.offsetHeight || 0;
      // Visible part of the scrolling ancestor (the page scrolls inside a container below the navbar)
      let scroller = header?.parentElement;
      while (scroller && scroller !== document.body) {
        const oy = getComputedStyle(scroller).overflowY;
        if (oy === 'auto' || oy === 'scroll') break;
        scroller = scroller.parentElement;
      }
      const winH = window.innerHeight || 0;
      const sRect = scroller && scroller !== document.body
        ? scroller.getBoundingClientRect()
        : { top: 0, bottom: winH };
      const visibleTop = Math.max(0, sRect.top);
      const visibleBottom = Math.min(winH, sRect.bottom);
      const stickTop = header ? parseFloat(getComputedStyle(header).top) || 0 : 0;
      // Header lets go exactly when the table's bottom edge reaches the bottom of the visible area
      const next = Math.max(0, Math.min(visibleBottom - visibleTop - stickTop - headerH, bodyH - 1));
      setRelease((prev) => (Math.abs(prev - next) < 1 ? prev : next));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) {
      if (headerRef.current) ro.observe(headerRef.current);
      if (bodyRef.current) ro.observe(bodyRef.current);
    }
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  });

  const getColBg = (colKey, isHeader = false) => {
    if (selectedCol === colKey) {
      return 'bg-[#fff0ed] border-b border-[#fcd5ce] transition-colors duration-200';
    }
    return isHeader
      ? 'bg-[#f8f9fa] border-b border-gray-200 transition-colors duration-200'
      : 'border-b border-gray-200 transition-colors duration-200';
  };

  const renderCellValue = (val, colIdx, totalCols) => {
    if (val && typeof val === 'object') {
      if (val.type === 'check') {
        return <Check className="w-[1vw] h-[1vw] text-[#16A34A] mx-auto stroke-[2.5]" />;
      }
      if (val.type === 'dash') {
        return <Minus className="w-[0.9vw] h-[0.9vw] text-gray-300 mx-auto" />;
      }
    }
    const textTone =
      colIdx === 0
        ? 'text-gray-600'
        : colIdx === totalCols - 1
          ? 'font-semibold text-gray-900'
          : 'font-medium text-gray-800';
    return <span className={textTone}>{val}</span>;
  };

  if (isLoading && comparisonSections.length === 0) {
    return (
      <section className="py-[3vw] px-[3vw] max-w-[92vw] mx-auto">
        <div className="rounded-[0.8vw] border border-gray-200 shadow-sm bg-white p-[2vw] animate-pulse">
          <div className="h-[2vw] w-1/3 bg-gray-100 rounded mx-auto mb-[1.5vw]" />
          <div className="space-y-[0.8vw]">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-[2.4vw] bg-gray-100 rounded" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="py-[3vw] px-[3vw] max-w-[92vw] mx-auto">
      {/* Header + body share one wrapper so the sticky header is released before the last row */}
      {/* flow-root: stops the body's negative margin from collapsing through this wrapper */}
      <div className="relative flow-root">
      {/* Sticky Section Header + Table Header (bleeds sideways to hide the body's border/shadow while scrolling) */}
      <div ref={headerRef} className="sticky top-0 z-30 bg-white pt-[1vw] -mx-[0.6vw] px-[0.6vw]">
        <div className="text-center pb-[1.4vw]">
          <h2 className="text-[1.5vw] font-bold text-gray-800 tracking-tight leading-tight">
            Compare Plans &amp; <span className="text-[#ec5137]">Features</span>
          </h2>
          <p className="text-gray-500 mt-[0.25vw] text-[0.78vw] font-normal max-w-[40vw] mx-auto">
            Explore what each plan includes and find the one that fits your publication needs.
          </p>
        </div>

        {/* Sticky Table Header Bar */}
        <div className="rounded-t-[0.8vw] border border-b-0 border-gray-200 overflow-clip bg-[#333333] border-b border-[#222222] flex w-full divide-x divide-[#444444]">
          <div className="w-[32%] shrink-0 bg-[#333333] text-white font-bold py-[1.1vw] px-[1.5vw] text-[1vw] flex items-center">
            Features
          </div>
          {plans.map((plan) => {
            const isSelected = selectedCol === plan.planId;

            return (
              <div
                key={plan.planId}
                onClick={() => setSelectedCol(plan.planId)}
                className={`w-[17%] shrink-0 text-center py-[1.1vw] px-[1.2vw] cursor-pointer select-none transition-colors duration-200 flex items-center justify-center ${isSelected ? 'bg-[#444444] text-white' : 'bg-[#333333] text-white hover:bg-[#3d3d3d]'
                  }`}
              >
                <div className="font-bold text-[0.98vw] text-white">{plan.name}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Comparison Table Body Container */}
      <div
        ref={bodyRef}
        className="rounded-b-[0.8vw] border border-t-0 border-gray-200 shadow-sm bg-white overflow-clip"
        style={{ marginBottom: -release }}
      >
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[32%]" />
            {plans.map((plan) => (
              <col key={plan.planId} className="w-[17%]" />
            ))}
          </colgroup>

          {/* Table Body */}
          <tbody className="divide-y divide-gray-100 text-[0.86vw] text-gray-600 font-normal">
            {comparisonSections.map((section) => (
              <React.Fragment key={section.title}>
                <tr className="text-gray-800">
                  <td className="py-[0.85vw] px-[1.5vw] font-bold text-[0.95vw] tracking-wide bg-[#eeeeee]">
                    {section.title}
                  </td>
                  {plans.map((plan) => (
                    <td key={plan.planId} className="bg-[#eeeeee]" />
                  ))}
                </tr>

                {(section.rows || []).map((row) => (
                  <tr key={row.key || row.label} className="hover:bg-transparent transition-colors divide-x divide-gray-100">
                    <td className="py-[0.85vw] px-[1.5vw] font-medium text-gray-800 border-b border-gray-100 text-[0.86vw]">
                      <div className="flex items-center justify-between gap-[0.5vw] group relative">
                        <span>{row.label}</span>
                        <div className="relative inline-flex items-center shrink-0 group/tip">
                          <span className="w-[1.05vw] h-[1.05vw] rounded-full bg-gray-100 border border-gray-200 text-gray-400 group-hover/tip:bg-gray-200 group-hover/tip:text-gray-600 flex items-center justify-center text-[0.65vw] font-medium italic cursor-default transition-colors select-none">
                            i
                          </span>
                          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-[0.4vw] hidden group-hover/tip:flex flex-col z-50 pointer-events-none">
                            <div className="bg-[#222222] text-white text-[0.72vw] font-normal px-[0.75vw] py-[0.45vw] rounded-[0.35vw] shadow-xl whitespace-normal w-max max-w-[18vw] leading-relaxed text-left">
                              Detailed feature specifications and usage limits for {row.label}.
                            </div>
                            <div className="w-0 h-0 border-x-[0.35vw] border-x-transparent border-t-[0.35vw] border-t-[#222222] self-center" />
                          </div>
                        </div>
                      </div>
                    </td>

                    {(row.values || []).map((val, colIdx) => {
                      const colKey = plans[colIdx]?.planId || String(colIdx);
                      return (
                        <td
                          key={colKey}
                          onClick={() => setSelectedCol(colKey)}
                          className={`py-[0.85vw] px-[1.2vw] text-center cursor-pointer ${getColBg(colKey)}`}
                        >
                          {renderCellValue(val, colIdx, plans.length)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      </div>
      {/* Gives back the space pulled up by the negative margin above */}
      <div aria-hidden="true" style={{ height: release }} />
    </section>
  );
};

export default PricingComparisonTable;
