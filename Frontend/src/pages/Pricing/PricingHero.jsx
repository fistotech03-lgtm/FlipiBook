import React from 'react';

const PricingHero = ({
  setBillingCycle,
  isAnnual,
}) => {
  return (
    <section className="pt-[2.8vw] pb-[1.6vw] px-[4vw] text-center max-w-[85vw] mx-auto">
      <div className="max-w-[56vw] mx-auto space-y-[0.75vw]">
        {/* Main Title */}
        <h1 className="text-[2.6vw] font-bold tracking-tight text-[#111827] leading-[1.15]">
          Choose the Plan
          <br />
          <span className="text-[#ec5137]">That Fits Your Needs</span>
        </h1>

        {/* Subtitle */}
        <p className="text-gray-500 text-[0.86vw] font-normal max-w-[34vw] mx-auto leading-relaxed">
          Choose the right plan for your workflow and create stunning, interactive digital flipbooks and product catalogs with ease.
        </p>

        {/* Billing Switcher Toggle */}
        <div className="pt-[1vw] pb-[0.25vw] flex justify-center items-center">
          <div className="bg-white p-[0.28vw] rounded-full inline-flex items-center gap-[0.3vw] border border-gray-200 shadow-xs">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-[1.15vw] py-[0.38vw] rounded-full text-[0.78vw] font-semibold transition-all duration-200 cursor-pointer ${
                !isAnnual
                  ? 'bg-[#f3f4f6] text-gray-900 shadow-2xs'
                  : 'text-gray-500 hover:text-gray-800 bg-transparent'
              }`}
            >
              Monthly
            </button>

            <button
              type="button"
              onClick={() => setBillingCycle('annual')}
              className={`px-[1.1vw] py-[0.38vw] rounded-full text-[0.78vw] font-semibold transition-all duration-200 cursor-pointer inline-flex items-center gap-[0.45vw] ${
                isAnnual
                  ? 'bg-[#f3f4f6] text-gray-900 shadow-2xs'
                  : 'text-gray-500 hover:text-gray-800 bg-transparent'
              }`}
            >
              <span>Annually</span>
              <span className="bg-[#22a06b] text-white text-[0.62vw] font-semibold px-[0.5vw] py-[0.12vw] rounded-full leading-none">
                Save 20%
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default PricingHero;
