import React from 'react';
import { Lock } from 'lucide-react';
import { useEntitlements } from '../../store/hooks';

/**
 * Reusable Fail-Closed Feature Gate wrapper.
 * Keeps children locked until server entitlements resolve and verify the required feature.
 */
export default function EntitlementGate({
  feature,
  requiredPlan = 'Silver',
  featureLabel,
  children,
  fallback = null,
}) {
  const { isLoaded, isLoading, canUse, planName } = useEntitlements();

  if (!isLoaded || isLoading) {
    return fallback || (
      <div className="opacity-50 pointer-events-none select-none">
        {children}
      </div>
    );
  }

  if (!canUse(feature)) {
    if (fallback) return fallback;

    return (
      <button
        type="button"
        onClick={() =>
          window.dispatchEvent(
            new CustomEvent('entitlement-upgrade-prompt', {
              detail: {
                featureLabel: featureLabel || feature,
                requiredPlan,
                message: `${featureLabel || 'This feature'} requires the ${requiredPlan} plan or higher (current plan: ${planName}).`,
              },
            })
          )
        }
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-orange-50 border border-gray-200 hover:border-[#ec5137]/40 text-gray-600 hover:text-[#ec5137] text-xs font-medium transition cursor-pointer"
        title={`Upgrade to ${requiredPlan} to unlock`}
      >
        <Lock className="w-3.5 h-3.5" />
        <span>{requiredPlan}+ Plan</span>
      </button>
    );
  }

  return <>{children}</>;
}
