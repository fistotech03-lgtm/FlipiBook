import React from 'react';
import { Icon } from '@iconify/react';
import { ArrowRight, Loader2 } from 'lucide-react';

const formatInr = (value) => Number(value || 0).toLocaleString('en-IN');

const PLAN_ICON_THEME = {
  free: {
    icon: 'fa6-solid:medal',
    color: '#cd7f32',
    boxStyle: { backgroundColor: '#fdf4ed', borderColor: '#f3d4bc' }
  },
  basic: {
    icon: 'fa6-solid:medal',
    color: '#94a3b8',
    boxStyle: { backgroundColor: '#f8fafc', borderColor: '#e2e8f0' }
  },
  premium: {
    icon: 'fa6-solid:medal',
    color: '#eab308',
    boxStyle: { backgroundColor: '#fefce8', borderColor: '#fde68a' }
  },
  pro: {
    icon: 'crown-diamond',
    color: '#0ea5e9',
    boxStyle: { backgroundColor: '#f0f9ff', borderColor: '#bae6fd' }
  }
};

const CrownDiamondIcon = ({ className = 'w-[1.35vw] h-[1.35vw]', color = '#0ea5e9' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Crown body */}
    <path
      d="M3.5 17.5L2.2 8.2C2.1 7.5 2.9 7.1 3.4 7.5L7.6 11L11.3 5.3C11.6 4.8 12.4 4.8 12.7 5.3L16.4 11L20.6 7.5C21.1 7.1 21.9 7.5 21.8 8.2L20.5 17.5H3.5Z"
      fill={color}
      fillOpacity="0.18"
      stroke={color}
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    {/* Crown base band */}
    <rect x="4" y="18.2" width="16" height="2" rx="1" fill={color} />
    {/* Faceted diamond centerpiece */}
    <path
      d="M12 9.4L14.5 12.1L12 15.6L9.5 12.1L12 9.4Z"
      fill={color}
      stroke="#ffffff"
      strokeWidth="0.9"
      strokeLinejoin="round"
    />
    {/* Crown tip jewels */}
    <circle cx="12" cy="4.3" r="1.15" fill={color} />
    <circle cx="2.5" cy="6.8" r="0.95" fill={color} />
    <circle cx="21.5" cy="6.8" r="0.95" fill={color} />
  </svg>
);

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
        {plans.map((plan) => {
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
              className={`relative border rounded-[1vw] p-[1.5vw] shadow-sm hover:shadow-md transition-all flex flex-col justify-between cursor-pointer ${
                isSelected
                  ? 'bg-gradient-to-b from-[#fffaf8] to-white border-2 border-[#ec5137] ring-2 ring-[#ec5137]/10'
                  : 'bg-white border-gray-200'
              }`}
            >
              {/* Popular Badge */}
              {plan.isPopular && isSelected && (
                <div className="absolute top-[0.9vw] right-[0.9vw] bg-[#ec5137] text-white px-[0.55vw] py-[0.16vw] rounded-full flex items-center gap-[0.25vw] shadow-xs">
                  <Icon icon="fa6-solid:crown" className="w-[0.65vw] h-[0.65vw]" />
                  <span className="text-[0.62vw] font-medium tracking-wide">Most Popular</span>
                </div>
              )}

              <div>
                {/* Top Icon (left) & Title (right) */}
                {(() => {
                  const iconTheme = PLAN_ICON_THEME[plan.tierKey] || {};
                  const resolvedIcon = iconTheme.icon || plan.icon || 'fa6-solid:medal';
                  const resolvedColor = iconTheme.color || plan.iconColor;
                  return (
                    <div className="flex items-center gap-[0.75vw] mb-[0.7vw]">
                      <div
                        className="w-[2.5vw] h-[2.5vw] rounded-[0.6vw] border flex items-center justify-center shrink-0"
                        style={
                          iconTheme.boxStyle || {
                            backgroundColor: isSelected ? '#fff5f2' : '#f9fafb',
                            borderColor: isSelected ? '#fed7cc' : '#e5e7eb'
                          }
                        }
                      >
                        {resolvedIcon === 'crown-diamond' ? (
                          <CrownDiamondIcon
                            className="w-[1.4vw] h-[1.4vw]"
                            color={resolvedColor || '#0ea5e9'}
                          />
                        ) : (
                          <Icon
                            icon={resolvedIcon}
                            className="w-[1.3vw] h-[1.3vw]"
                            style={resolvedColor ? { color: resolvedColor } : undefined}
                          />
                        )}
                      </div>

                      <h3 className="text-[1.2vw] font-semibold text-gray-800 leading-tight">
                        {plan.name}{' '}
                        {plan.subtitleName ? (
                          <span className="text-gray-400 font-medium text-[0.95vw]">{plan.subtitleName}</span>
                        ) : null}
                      </h3>
                    </div>
                  );
                })()}
                <p className="text-gray-500 text-[0.72vw] font-normal mb-[0.9vw] leading-relaxed">
                  {plan.description}
                </p>

                {/* Price */}
                <div className="mb-[1.1vw]">
                  <div className="flex items-baseline gap-[0.3vw]">
                    <span className="text-[2vw] font-bold text-gray-800 tracking-tight leading-tight">
                      {displayPrice}
                    </span>
                    <span className="text-gray-400 font-normal text-[0.75vw]">
                      {isFree ? '/ forever' : isAnnual ? '/ year' : '/ month'}
                    </span>
                  </div>
                  {!isFree && isAnnual && annualTotalPrice > 0 && (
                    <span className="text-[0.64vw] text-emerald-600 font-medium block mt-[0.12vw]">
                      {currencySymbol}{formatInr(annualMonthlyPrice)}/mo equivalent
                      {annualSavings > 0 ? ` • Save ${currencySymbol}${formatInr(annualSavings)} (${discountPercent}%)` : ''}
                    </span>
                  )}
                </div>

                {/* Action Button */}
                <div className="space-y-[0.35vw] mb-[1.3vw]">
                  <button
                    type="button"
                    disabled={isProcessing || isCurrentPlan}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedCol(plan.planId);
                      onSelectPlan?.(plan);
                    }}
                    className={`w-full py-[0.5vw] px-[0.8vw] rounded-[0.5vw] font-medium text-[0.8vw] text-center shadow-xs transition-all flex items-center justify-center gap-[0.3vw] ${
                      isCurrentPlan
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-700 cursor-default'
                        : isSelected
                        ? 'bg-[#ec5137] hover:bg-[#d94229] text-white cursor-pointer'
                        : 'border border-gray-300 hover:bg-gray-50 text-gray-700 cursor-pointer'
                    } ${isProcessing ? 'opacity-70 cursor-wait' : ''}`}
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-[0.78vw] h-[0.78vw] animate-spin" />
                        <span>Preparing checkout...</span>
                      </>
                    ) : (
                      <>
                        <span>{buttonLabel}</span>
                        {!isCurrentPlan && plan.tier >= 3 && <ArrowRight className="w-[0.75vw] h-[0.75vw]" />}
                      </>
                    )}
                  </button>
                </div>

                {/* Features List */}
                <div
                  className={`space-y-[0.55vw] pt-[0.6vw] border-t ${
                    plan.isPopular ? 'border-orange-100' : 'border-gray-100'
                  }`}
                >
                  <p className="text-[0.86vw] font-semibold text-gray-900">
                    {plan.highlightsTitle || 'Included highlights'}
                  </p>
                  <ul className="space-y-[0.5vw] text-[0.72vw] text-gray-700 font-normal">
                    {(plan.highlights || []).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-[0.45vw]">
                        <Icon
                          icon="teenyicons:tick-circle-solid"
                          className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${
                            isSelected ? 'text-[#ec5137]' : 'text-gray-600'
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
    </section>
  );
};

export default PricingCards;
