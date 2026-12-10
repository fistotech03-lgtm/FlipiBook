import React, { useState } from 'react';
import { Icon } from '@iconify/react';

const PLAN_ICON_MAP = {
  free: 'lucide:award',
  basic: 'lucide:medal',
  premium: 'lucide:crown',
  pro: 'lucide:gem'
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

const formatInr = (value, allowDecimals = false) => {
  const num = Number(value || 0);
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: allowDecimals && num % 1 !== 0 ? 2 : 0,
    maximumFractionDigits: allowDecimals ? 2 : 0
  });
};

const resolvePlanIcon = (plan) => {
  if (!plan) return 'lucide:medal';
  const normalized = String(plan.name || '').trim().toLowerCase();
  const tierKey = plan.tierKey || NAME_TO_TIER_KEY[normalized];
  return PLAN_ICON_MAP[tierKey] || plan.icon || 'lucide:medal';
};

const OrderSummarySidebar = ({
  selectedPlan,
  setSelectedPlan,
  paidPlans,
  billingCycle,
  setBillingCycle,
  pricingSummary
}) => {
  const [showPlanPicker, setShowPlanPicker] = useState(false);
  const isAnnual = billingCycle === 'yearly';

  return (
    <div className="lg:col-span-5 space-y-5">
      {/* Order Summary Card */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-base font-bold text-gray-900">Order summary</h2>
          <div className="inline-flex items-center bg-gray-100/80 rounded-full p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                !isAnnual
                  ? 'bg-[#fff0ed] text-[#ec5137] font-semibold'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                isAnnual
                  ? 'bg-[#fff0ed] text-[#ec5137] font-semibold'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Annually
            </button>
          </div>
        </div>

        {/* Selected Plan Row */}
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#fff5f3] border border-[#fde2dc] flex items-center justify-center text-[#ec5137] shrink-0">
              <Icon icon={resolvePlanIcon(selectedPlan)} className="w-5 h-5" />
            </div>
            <div>
              <p className="text-base font-bold text-gray-900 leading-tight">
                {selectedPlan?.name || 'Plan'}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                {isAnnual ? 'Annual Subscription' : 'Monthly Subscription'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPlanPicker((prev) => !prev)}
            className="text-xs font-medium text-gray-600 hover:text-[#ec5137] cursor-pointer"
          >
            {showPlanPicker ? 'Close' : 'Change'}
          </button>
        </div>

        {/* Inline Plan Switcher */}
        {showPlanPicker && paidPlans.length > 0 && (
          <div className="py-3 border-b border-gray-100 grid grid-cols-3 gap-2">
            {paidPlans.map((p) => {
              const active = p.planId === selectedPlan?.planId;
              return (
                <button
                  key={p.planId}
                  type="button"
                  onClick={() => {
                    setSelectedPlan(p);
                    setShowPlanPicker(false);
                  }}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#fff5f3] border-[#ec5137] text-[#ec5137]'
                      : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300'
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Price Breakdown */}
        <div className="py-4 space-y-2.5 text-sm border-b border-gray-100">
          <div className="flex items-center justify-between text-gray-500">
            <span>Plan Price</span>
            <span className="font-medium text-gray-800">
              ₹{formatInr(pricingSummary.planPrice)}
            </span>
          </div>
          <div className="flex items-center justify-between text-gray-500">
            <span className="inline-flex items-center gap-1.5">
              <span>GST (18%)</span>
              <Icon
                icon="lucide:info"
                className="w-3.5 h-3.5 text-gray-400"
                title="18% GST applicable on digital subscriptions in India"
              />
            </span>
            <span className="font-medium text-[#2ea45c]">
              + ₹{formatInr(pricingSummary.gstAmount, true)}
            </span>
          </div>
        </div>

        {/* Total Payable */}
        <div className="pt-4 flex items-center justify-between">
          <span className="text-sm font-bold text-gray-900">Total Payable</span>
          <span className="text-lg font-bold text-[#ec5137]">
            ₹{formatInr(pricingSummary.totalPayable, true)}
          </span>
        </div>
      </div>

      {/* What You Get Card */}
      {selectedPlan && (
        <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-5">
          <h3 className="text-sm font-bold text-gray-900 mb-3.5">
            What You Get in {selectedPlan.name} ?
          </h3>
          <ul className="space-y-2.5">
            {(selectedPlan.highlights || []).map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-xs text-gray-600">
                <Icon
                  icon="lucide:check"
                  className="w-4 h-4 text-[#2ea45c] shrink-0 mt-0.5"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default OrderSummarySidebar;
