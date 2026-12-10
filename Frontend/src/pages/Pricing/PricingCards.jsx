import React from 'react';
import { Icon } from '@iconify/react';

const formatInr = (value) => Number(value || 0).toLocaleString('en-IN');

const PLAN_ICON_THEME = {
  free: {
    icon: 'andrsrxn:medal'
  },
  basic: {
    icon: 'icon-park-outline:five-star-badge'
  },
  premium: {
    icon: 'la:crown'
  },
  pro: {
    icon: 'famicons:diamond-outline'
  }
};

const NAME_TO_TIER_KEY = {
  bronze: 'free',
  free: 'free',
  silver: 'basic',
  basic: 'basic',
  gold: 'premium',
  premium: 'premium',
  diamond: 'pro',
  pro: 'pro'
};

const INDEX_TO_TIER_KEY = ['free', 'basic', 'premium', 'pro'];

const PricingCards = ({
  plans = [],
  isLoading = false,
  selectedCol,
  setSelectedCol,
  isAnnual,
  currentPlanId = null,
  isProcessingPlanId = null,
  onSelectPlan
}) => {
  if (isLoading && plans.length === 0) {
    return (
      <section className="py-[1.5vw] px-[3vw] max-w-[90vw] mx-auto">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[1.2vw] items-stretch">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="border border-gray-200 rounded-[1vw] p-[1.5vw] bg-white animate-pulse min-h-[28vw] flex flex-col justify-between"
            >
              <div>
                <div className="w-[2.6vw] h-[2.6vw] rounded-[0.6vw] bg-gray-100 mb-[0.9vw]" />
                <div className="h-[1.4vw] w-1/2 bg-gray-100 rounded mb-[0.6vw]" />
                <div className="h-[2.4vw] w-full bg-gray-100 rounded mb-[1vw]" />
                <div className="h-[2.4vw] w-2/3 bg-gray-100 rounded mb-[1.2vw]" />
                <div className="h-[2.2vw] w-full bg-gray-100 rounded-[0.5vw] mb-[1.2vw]" />
                <div className="space-y-[0.5vw] pt-[0.6vw] border-t border-gray-100">
                  {[0, 1, 2, 3, 4].map((line) => (
                    <div key={line} className="h-[0.9vw] bg-gray-100 rounded w-5/6" />
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="py-[1.5vw] px-[3vw] max-w-[90vw] mx-auto">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[1.2vw] items-stretch">
        {plans.map((plan, planIdx) => {
          const isSelected = selectedCol === plan.planId;
          const isFree = Number(plan.price) === 0 || plan.billingCycle === 'free';
          const isCurrentPlan = currentPlanId && currentPlanId === plan.planId;
          const isProcessing = isProcessingPlanId === plan.planId;

          const pricing = plan.pricing || {};
          const currencySymbol = pricing.currencySymbol || '₹';
          const monthlyPrice = Number(pricing.monthlyPrice ?? plan.price ?? 0);
          const annualMonthlyPrice = Number(pricing.annualMonthlyPrice ?? monthlyPrice);
          const annualTotalPrice = Number(pricing.annualTotalPrice ?? monthlyPrice * 12);
          const annualSavings = Number(pricing.annualSavings ?? 0);
          const discountPercent = Number(pricing.discountPercent ?? 0);

          const displayPrice = isFree
            ? `${currencySymbol}0`
            : `${currencySymbol}${formatInr(isAnnual ? annualTotalPrice : monthlyPrice)}`;

          const buttonLabel = isCurrentPlan
            ? 'Current Plan'
            : plan.buttonText || `Choose ${plan.name}`;

          return (
            <div
              key={plan.planId}
              onClick={() => setSelectedCol(plan.planId)}
              className={`relative rounded-[0.9vw] p-[1.4vw] transition-all flex flex-col justify-between cursor-pointer ${
                isSelected
                  ? `bg-[#151822] text-white ${
                      isCurrentPlan
                        ? 'border-2 border-[#ec5137]/60'
                        : 'border border-[#2a2e3d]'
                    } shadow-[0_20px_45px_rgba(15,23,42,0.22)]`
                  : `bg-white text-gray-900 ${
                      isCurrentPlan
                        ? 'border-2 border-[#ec5137]/60'
                        : 'border border-gray-200'
                    } shadow-xs hover:shadow-md`
              }`}
            >
              {/* Dark card radial glow layer */}
              {isSelected && (
                <div
                  className="absolute inset-0 rounded-[0.9vw] overflow-hidden pointer-events-none"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 82% 14%, rgba(236, 81, 55, 0.36), transparent 52%), radial-gradient(circle at 18% 90%, rgba(59, 130, 246, 0.14), transparent 55%)'
                  }}
                />
              )}

              {/* Folded Ribbon Popular Badge */}
              {plan.isPopular && (
                <div className="absolute -top-[0.4vw] right-[1vw] z-20 flex items-start">
                  <div className="bg-[#2ea45c] text-white px-[0.9vw] py-[0.3vw] rounded-b-[0.75vw] shadow-md">
                    <span className="text-[0.68vw] font-semibold tracking-wide whitespace-nowrap">Most Popular</span>
                  </div>
                  <div className="w-0 h-0 border-b-[0.4vw] border-b-[#196839] border-r-[0.35vw] border-r-transparent" />
                </div>
              )}

              <div className="relative z-10">
                {/* Top Icon (above Title, matching reference UI) */}
                {(() => {
                  const normalizedName = String(plan.name || '').trim().toLowerCase();
                  const resolvedTierKey =
                    plan.tierKey ||
                    NAME_TO_TIER_KEY[normalizedName] ||
                    (isFree ? 'free' : INDEX_TO_TIER_KEY[planIdx]);
                  const iconTheme = PLAN_ICON_THEME[resolvedTierKey] || {};
                  const resolvedIcon = iconTheme.icon || plan.icon || 'lucide:award';
                  return (
                    <div className="mb-[0.75vw]">
                      <div
                        className={`w-[2.2vw] h-[2.2vw] rounded-full flex items-center justify-center mb-[0.75vw] ${
                          isSelected
                            ? 'bg-white text-[#ec5137] shadow-xs'
                            : 'bg-[#f8f9fa] text-gray-800 border border-gray-100'
                        }`}
                      >
                        <Icon
                          icon={resolvedIcon}
                          className="w-[1.25vw] h-[1.25vw]"
                        />
                      </div>

                      <h3 className={`text-[1.25vw] font-bold leading-tight ${isSelected ? 'text-white' : 'text-gray-900'}`}>
                        {plan.name}{' '}
                        {isFree ? (
                          <span className={`font-normal text-[0.95vw] ${isSelected ? 'text-gray-300' : 'text-gray-400'}`}>
                            {plan.subtitleName || '(Free)'}
                          </span>
                        ) : plan.subtitleName ? (
                          <span className={`font-normal text-[0.95vw] ${isSelected ? 'text-gray-300' : 'text-gray-400'}`}>
                            {plan.subtitleName}
                          </span>
                        ) : null}
                      </h3>
                    </div>
                  );
                })()}
                <p className={`text-[0.7vw] font-normal mb-[0.9vw] leading-relaxed min-h-[2.1vw] ${isSelected ? 'text-gray-300' : 'text-gray-500'}`}>
                  {plan.description}
                </p>

                {/* Price */}
                <div className="mb-[1vw]">
                  <div className="flex items-baseline gap-[0.35vw]">
                    <span className={`text-[2.1vw] font-bold tracking-tight leading-tight ${isSelected ? 'text-white' : 'text-gray-900'}`}>
                      {displayPrice}
                    </span>
                    <span className={`font-normal text-[0.72vw] ${isSelected ? 'text-gray-300' : 'text-gray-400'}`}>
                      {isFree ? '/ lifetime' : isAnnual ? '/ year' : '/ month'}
                    </span>
                  </div>
                  {!isFree && isAnnual && annualTotalPrice > 0 && (
                    <span className={`text-[0.64vw] font-medium block mt-[0.12vw] ${isSelected ? 'text-emerald-300' : 'text-emerald-600'}`}>
                      {currencySymbol}{formatInr(annualMonthlyPrice)}/mo equivalent
                      {annualSavings > 0 ? ` • Save ${currencySymbol}${formatInr(annualSavings)} (${discountPercent}%)` : ''}
                    </span>
                  )}
                </div>

                {/* Action Button */}
                <div className="space-y-[0.35vw] mb-[1.2vw]">
                  <button
                    type="button"
                    disabled={isProcessing || isCurrentPlan}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedCol(plan.planId);
                      onSelectPlan?.(plan);
                    }}
                    className={`w-full py-[0.52vw] px-[0.8vw] rounded-[0.45vw] font-semibold text-[0.78vw] text-center shadow-xs transition-all flex items-center justify-center gap-[0.35vw] ${
                      isCurrentPlan
                        ? isSelected
                          ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 cursor-default'
                          : 'bg-white border border-gray-300 text-gray-700 cursor-default'
                        : isSelected
                        ? 'bg-[#ec5137] hover:bg-[#d94229] text-white cursor-pointer'
                        : 'bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 cursor-pointer'
                    } ${isProcessing ? 'opacity-70 cursor-wait' : ''}`}
                  >
                    {isProcessing ? (
                      <>
                        <Icon icon="lucide:loader-2" className="w-[0.78vw] h-[0.78vw] animate-spin" />
                        <span>Preparing checkout...</span>
                      </>
                    ) : (
                      <>
                        <span>{buttonLabel}</span>
                        {!isCurrentPlan && !isFree && <Icon icon="lucide:arrow-right" className="w-[0.75vw] h-[0.75vw]" />}
                      </>
                    )}
                  </button>
                </div>

                {/* Features List */}
                <div
                  className={`space-y-[0.55vw] pt-[0.75vw] border-t ${
                    isSelected ? 'border-white/10' : 'border-gray-100'
                  }`}
                >
                  <p className={`text-[0.82vw] font-semibold ${isSelected ? 'text-white' : 'text-gray-900'}`}>
                    {plan.highlightsTitle || 'Included highlights'}
                  </p>
                  <ul className={`space-y-[0.48vw] text-[0.68vw] font-normal ${isSelected ? 'text-gray-200' : 'text-gray-600'}`}>
                    {(plan.highlights || []).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-[0.45vw]">
                        <Icon
                          icon={isSelected ? 'teenyicons:tick-circle-solid' : 'lucide:check-circle-2'}
                          className={`w-[0.88vw] h-[0.88vw] shrink-0 mt-[0.1vw] ${
                            isSelected ? 'text-[#ec5137]' : 'text-gray-400'
                          }`}
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Quote */}
      <p className="text-center text-[0.76vw] text-gray-500 max-w-[46vw] mx-auto mt-[2vw] leading-relaxed">
        “Every plan is designed to help you easily publish, customize, and share interactive flipbooks.
        <br />
        Choose the plan that fits your needs today, and upgrade anytime as your content and audience grow”
      </p>
    </section>
  );
};

export default PricingCards;
