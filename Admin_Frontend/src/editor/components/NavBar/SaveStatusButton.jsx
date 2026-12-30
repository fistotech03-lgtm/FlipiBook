import React from "react";
import { Icon } from "@iconify/react";
import { AlertCircle, Loader2, Save } from "lucide-react";

const LOOKS = {
  saving: "bg-gray-100 border-gray-200 text-gray-500 cursor-not-allowed",
  failed: "bg-red-50 hover:bg-red-100 border-red-300 text-red-600 cursor-pointer active:scale-[0.98]",
  unsaved: "bg-[#EC5137] hover:bg-[#d9482f] border-[#EC5137] text-white shadow-xs cursor-pointer active:scale-[0.98]",
  saved: "bg-white hover:bg-gray-50 border-gray-200 text-gray-600 cursor-pointer",
};

const ICON_SIZE = "w-[1vw] h-[1vw]";

/** Save button that always shows where the last save stands, with auto-save on or off. */
export default function SaveStatusButton({
  isSaving,
  hasUnsavedChanges,
  saveError,
  isAutoSaveEnabled,
  savedLabel,
  onSave,
  shapeClass = "rounded-[0.5vw]",
}) {
  const status = isSaving ? "saving" : saveError ? "failed" : hasUnsavedChanges ? "unsaved" : "saved";

  const view = {
    saving: {
      label: "Saving...",
      icon: <Loader2 className={`${ICON_SIZE} animate-spin text-[#EC5137]`} />,
      hint: "Saving changes...",
    },
    failed: {
      label: "Retry",
      icon: <AlertCircle className={ICON_SIZE} />,
      hint: `${saveError?.message || ""}${saveError?.isRetrying ? " Trying again soon." : ""}`,
    },
    unsaved: {
      label: "Save",
      icon: <Save className={ICON_SIZE} />,
      hint: isAutoSaveEnabled ? "Saves by itself in a moment" : "Save pending changes",
    },
    saved: {
      label: "Saved",
      icon: <Icon icon="reicon:tick-circle-filled" className={`${ICON_SIZE} text-[#22c55e]`} />,
      hint: `All changes saved · ${savedLabel}`,
    },
  }[status];

  return (
    <div className="relative group/tooltip flex items-center gap-[0.45vw]">
      <span role="status" className="text-[0.75vw] font-medium text-red-600 whitespace-nowrap empty:hidden">
        {status === "failed" ? "Not saved" : ""}
      </span>
      <button
        type="button"
        onClick={() => onSave?.(true)}
        disabled={isSaving}
        className={`h-[2.3vw] min-w-[5.4vw] border transition-colors flex items-center justify-center gap-[0.35vw] px-[0.85vw] flex-shrink-0 ${shapeClass} ${LOOKS[status]}`}
      >
        {view.icon}
        <span className="font-medium text-[0.8vw]">{view.label}</span>
      </button>
      <div className="absolute right-0 top-full mt-[0.4vw] hidden group-hover/tooltip:block pointer-events-none z-50 w-max max-w-[18vw] bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md">
        {view.hint}
      </div>
    </div>
  );
}
