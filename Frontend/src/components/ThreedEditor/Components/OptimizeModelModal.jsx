import React from "react";
import { Icon } from "@iconify/react";

export default function OptimizeModelModal({
  isOpen,
  meshCount = 0,
  modelName = "3D Model",
  isOptimizing = false,
  onOptimize,
  onKeepOriginal
}) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-[1vw]">
      <div className="w-full max-w-[30vw] min-w-[26vw] rounded-[1vw] bg-white shadow-2xl border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center gap-[0.8vw] px-[1.5vw] pt-[1.5vw] pb-[0.8vw]">
          <div className="w-[2.6vw] h-[2.6vw] rounded-[0.7vw] bg-[#ea543a]/10 text-[#ea543a] flex items-center justify-center shrink-0">
            <Icon icon="solar:bolt-circle-bold-duotone" className="w-[1.5vw] h-[1.5vw]" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[1.05vw] font-semibold text-gray-900 leading-tight">
              Large 3D Model Detected
            </h3>
            <p className="text-[0.78vw] text-gray-500 truncate mt-[0.15vw]">
              {modelName} •{" "}
              <span className="font-semibold text-[#ea543a]">
                {meshCount.toLocaleString()} meshes
              </span>
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="px-[1.5vw] py-[0.7vw] space-y-[0.8vw]">
          <p className="text-[0.82vw] text-gray-600 leading-relaxed">
            This model contains more than <strong>1,000 meshes</strong>, which can cause lag and slow rendering in the browser. Optimizing merges parts that share the same material for much smoother performance — visuals stay identical, but individual parts won&apos;t be selectable separately.
          </p>

          <div className="flex items-start gap-[0.6vw] rounded-[0.7vw] bg-amber-50 border border-amber-200/80 px-[0.9vw] py-[0.7vw]">
            <Icon
              icon="solar:star-shine-bold-duotone"
              className="w-[1.1vw] h-[1.1vw] text-amber-600 shrink-0 mt-[0.1vw]"
            />
            <p className="text-[0.76vw] text-amber-900 leading-snug">
              <strong>Recommended:</strong> For smooth operation, we recommend you use{" "}
              <strong>Optimize for Performance</strong>.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-[0.65vw] px-[1.5vw] pt-[0.8vw] pb-[1.5vw]">
          <button
            type="button"
            disabled={isOptimizing}
            onClick={onKeepOriginal}
            className="px-[1vw] py-[0.5vw] rounded-[0.6vw] text-[0.8vw] font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors cursor-pointer disabled:opacity-50"
          >
            Keep Original
          </button>
          <button
            type="button"
            disabled={isOptimizing}
            onClick={onOptimize}
            className="px-[1.1vw] py-[0.5vw] rounded-[0.6vw] text-[0.8vw] font-semibold text-white bg-[#ea543a] hover:bg-[#d6452d] transition-colors cursor-pointer flex items-center gap-[0.45vw] disabled:opacity-70 shadow-sm"
          >
            {isOptimizing ? (
              <>
                <Icon icon="svg-spinners:ring-resize" className="w-[1vw] h-[1vw]" />
                Optimizing...
              </>
            ) : (
              <>
                <Icon icon="solar:magic-stick-3-bold-duotone" className="w-[1vw] h-[1vw]" />
                Optimize for Performance
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
