import React from "react";
import { Lock, ArrowUpRight } from "lucide-react";
import { useNavigate } from "react-router-dom";

export default function PlanLockBanner({
  featureName = "This feature",
  requiredPlan = "Gold",
  currentPlan = "Bronze",
  message,
  compact = false
}) {
  const navigate = useNavigate();

  const handleUpgrade = () => {
    window.dispatchEvent(
      new CustomEvent("entitlement-upgrade-prompt", {
        detail: {
          featureLabel: featureName,
          requiredPlan,
          message:
            message ||
            `${featureName} requires the ${requiredPlan} plan or higher (current plan: ${currentPlan}).`
        }
      })
    );
    navigate("/pricing");
  };

  if (compact) {
    return (
      <div className="flex items-center justify-between gap-[0.4vw] px-[0.55vw] py-[0.35vw] rounded-[0.4vw] bg-amber-50 border border-amber-200 text-amber-900 text-[0.66vw]">
        <div className="flex items-center gap-[0.3vw] min-w-0">
          <Lock className="w-[0.75vw] h-[0.75vw] text-[#ea543a] shrink-0" />
          <span className="truncate font-medium">
            {featureName} ({requiredPlan}+)
          </span>
        </div>
        <button
          type="button"
          onClick={handleUpgrade}
          className="text-[#ea543a] font-semibold hover:underline shrink-0 cursor-pointer"
        >
          Upgrade
        </button>
      </div>
    );
  }

  return (
    <div className="w-full h-full min-h-[14vw] flex flex-col items-center justify-center text-center p-[1.2vw] bg-gray-50/70 rounded-[0.6vw] border border-dashed border-gray-200">
      <div className="w-[2.4vw] h-[2.4vw] rounded-full bg-orange-50 border border-orange-200/70 flex items-center justify-center mb-[0.6vw] text-[#ea543a]">
        <Lock className="w-[1.1vw] h-[1.1vw]" />
      </div>
      <h4 className="text-[0.82vw] font-bold text-gray-800">{featureName} Locked</h4>
      <p className="text-[0.7vw] text-gray-500 mt-[0.25vw] max-w-[16vw] leading-relaxed">
        {message ||
          `Included on the ${requiredPlan} plan and above (current: ${currentPlan}).`}
      </p>
      <button
        type="button"
        onClick={handleUpgrade}
        className="mt-[0.8vw] inline-flex items-center gap-[0.3vw] px-[0.85vw] py-[0.4vw] rounded-[0.45vw] bg-[#ea543a] hover:bg-[#d4432c] text-white text-[0.72vw] font-semibold shadow-xs transition cursor-pointer"
      >
        <span>Upgrade to {requiredPlan}</span>
        <ArrowUpRight className="w-[0.8vw] h-[0.8vw]" />
      </button>
    </div>
  );
}
