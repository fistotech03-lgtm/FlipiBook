import React from 'react';
import {
  CreditCard,
  RotateCw,
  Receipt,
  ShieldCheck
} from 'lucide-react';

const PricingHero = ({
  setBillingCycle,
  isAnnual,
  openInvoiceForPlan,
  showSampleInvoice = false,
  maxAnnualSavings = 1988
}) => {
  const formattedMaxSavings = Number(maxAnnualSavings || 1988).toLocaleString('en-IN');
  return (
    <section className="pt-[3vw] pb-[2vw] px-[4vw] text-center max-w-[85vw] mx-auto">
      <div className="max-w-[65vw] mx-auto space-y-[0.8vw]">

        {/* Main Title */}
        <h1 className="text-[2.8vw] font-bold tracking-tight text-gray-800 leading-tight">
          Plans built for the way <span className="text-[#ec5137]">you work</span>
        </h1>

        {/* Subtitle */}
        <p className="text-gray-500 text-[0.9vw] font-medium max-w-[36vw] mx-auto leading-relaxed">
          Choose the right plan for your workflow and create stunning, interactive digital flipbooks and product catalogs with ease.
        </p>

        {/* Billing Switcher Toggle */}
        <div className="pt-[1.25vw] pb-[0.4vw] flex justify-center items-center">
          <div className="bg-[#f1f3f7] p-[0.25vw] rounded-[0.6vw] inline-flex items-center gap-[0.25vw] border border-gray-200/80 shadow-inner">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-[1.2vw] py-[0.42vw] rounded-[0.45vw] text-[0.78vw] font-medium transition-all duration-200 cursor-pointer ${
                !isAnnual
                  ? 'bg-white text-gray-900 shadow-xs'
                  : 'text-gray-500 hover:text-gray-800 bg-transparent'
              }`}
            >
              Monthly billing
            </button>

            <div className="relative">
              <span className="absolute -top-[0.9vw] left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#ec5137] text-white text-[0.58vw] font-semibold px-[0.5vw] py-[0.12vw] rounded-full uppercase tracking-wider shadow-xs pointer-events-none">
                Save up to ₹{formattedMaxSavings}
              </span>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`px-[1.2vw] py-[0.42vw] rounded-[0.45vw] text-[0.78vw] font-medium transition-all duration-200 cursor-pointer ${
                  isAnnual
                    ? 'bg-white text-gray-900 shadow-xs'
                    : 'text-gray-500 hover:text-gray-800 bg-transparent'
                }`}
              >
                <span>Annual billing</span>
              </button>
            </div>
          </div>
        </div>

        {/* Trust Badges & Quick Invoice Trigger */}
        <div className="pt-[0.6vw] flex flex-wrap items-center justify-center gap-[1.8vw] text-[0.78vw] font-medium text-gray-500">
          <div className="flex items-center gap-[0.4vw]">
            <div className="w-[1.6vw] h-[1.6vw] rounded-full bg-[#fff1ee] text-[#ec5137] border border-[#fecaca] flex items-center justify-center shrink-0">
              <CreditCard className="w-[0.85vw] h-[0.85vw]" />
            </div>
            <span>No credit card required</span>
          </div>

          <div className="flex items-center gap-[0.4vw]">
            <div className="w-[1.6vw] h-[1.6vw] rounded-full bg-[#fff1ee] text-[#ec5137] border border-[#fecaca] flex items-center justify-center shrink-0">
              <RotateCw className="w-[0.85vw] h-[0.85vw]" />
            </div>
            <span>Easy upgrade anytime</span>
          </div>

          <div className="flex items-center gap-[0.4vw]">
            <div className="w-[1.6vw] h-[1.6vw] rounded-full bg-[#fff1ee] text-[#ec5137] border border-[#fecaca] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-[0.85vw] h-[0.85vw]" />
            </div>
            <span>Secure 256-bit encryption</span>
          </div>

          {/* Hidden for now (kept in code) — set SHOW_SAMPLE_INVOICE = true to show it again */}
          {showSampleInvoice && (
            <button
              type="button"
              onClick={() => openInvoiceForPlan('standard')}
              className="flex items-center gap-[0.35vw] px-[0.85vw] py-[0.35vw] rounded-full bg-white border border-gray-300 text-gray-700 hover:border-[#ec5137] hover:text-[#ec5137] transition-all font-medium shadow-xs cursor-pointer group active:scale-[0.98]"
              title="Preview official FlipiBook invoice for your business"
            >
              <Receipt className="w-[0.8vw] h-[0.8vw] text-[#ec5137] transition-transform group-hover:scale-110" />
              <span>Preview Sample Invoice</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
};

export default PricingHero;
