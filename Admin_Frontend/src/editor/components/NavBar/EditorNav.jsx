// src/components/Navbar.jsx
import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
// import logo from '../assets/logo/Flipibook_logo.svg';
const logo = "/Login/logo.svg";
import {
  User,
  Share2,
  Save,
  Download,
  Loader2,
  Eye,
  ChevronDown,
  Monitor,
  Tablet,
  Smartphone,
  CloudOff,
  Bell,
  Languages,
  FileText,
  FileUp,
} from "lucide-react";
import { Icon } from "@iconify/react";

import { useAuth, useActiveBook, useUIModals } from "../../store/hooks";
import { ProfileAvatarImage } from "../../../components/profile/ProfileMedia";
import { useConfirm } from "../../context/ConfirmationContext";

const EditorNavbar = ({
  onExport: onExportProp,
  onSave: onSaveProp,
  onPreview: onPreviewProp,
  onPublish: onPublishProp,
  onClearFlipbook,
  onDeleteFlipbook,
  hasUnsavedChanges: hasUnsavedChangesProp,
  saveSuccessInfo: saveSuccessInfoProp,
  isAutoSaveEnabled: isAutoSaveEnabledProp,
  onToggleAutoSave: onToggleAutoSaveProp,
  isSaving: isSavingProp,
  isSubmitting = false,
  activeDevice: activeDeviceProp,
  setActiveDevice: setActiveDeviceProp,
  currentBook: currentBookProp,
  customRightActions = null,
  designerMode = null,
}) => {
  const {
    currentBook: currentBookRedux,
    hasUnsavedChanges: hasUnsavedChangesRedux,
    isSaving: isSavingRedux,
    isAutoSaveEnabled: isAutoSaveEnabledRedux,
    toggleAutoSave: toggleAutoSaveRedux,
    activeDevice: activeDeviceRedux,
    setActiveDevice: setActiveDeviceRedux,
    saveSuccessInfo: saveSuccessInfoRedux,
    triggerSave,
    triggerExport,
    triggerPreview,
  } = useActiveBook();

  const { openModal, setModalOpen } = useUIModals();

  const currentBook = currentBookProp ?? currentBookRedux;
  const hasUnsavedChanges = hasUnsavedChangesProp ?? hasUnsavedChangesRedux;
  const isSaving = isSavingProp ?? isSavingRedux;
  const isAutoSaveEnabled = isAutoSaveEnabledProp ?? isAutoSaveEnabledRedux;
  const activeDevice = activeDeviceProp ?? activeDeviceRedux ?? "Desktop";
  const setActiveDevice = setActiveDeviceProp ?? setActiveDeviceRedux;
  const saveSuccessInfo = saveSuccessInfoProp ?? saveSuccessInfoRedux;

  const onSave = onSaveProp || triggerSave;
  const onExport = onExportProp || (() => {
    setModalOpen('isExportModalOpen', true);
    triggerExport();
  });
  const onPreview = onPreviewProp || triggerPreview;
  const onPublish = onPublishProp || (() => {
    const isBookPublished = Boolean(
      currentBook?.isPublished || 
      currentBook?.published || 
      currentBook?.is_published || 
      currentBook?.status === 'publish' ||
      currentBook?.status === 'published' ||
      currentBook?.meta?.isPublished
    );
    if (isBookPublished) {
      setModalOpen('isUnpublishWarningOpen', true);
    } else {
      setModalOpen('isPublishModalOpen', true);
    }
  });
  const onToggleAutoSave = onToggleAutoSaveProp || toggleAutoSaveRedux;

  const [secondsSinceSave, setSecondsSinceSave] = useState(0);
  const { user } = useAuth();
  const userProfile = {
    name: user?.name || "User",
    picture: user?.picture || null,
    pictureCrop: user?.pictureCrop || null,
    avatarBgColor: "#f97316",
  };
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isPublishMenuOpen, setIsPublishMenuOpen] = useState(false);
  const [isSaveMenuOpen, setIsSaveMenuOpen] = useState(false);
  const deviceMenuRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const isDesignerEditor = Boolean(designerMode) || location.pathname.startsWith("/designer/editor");
  const designerHomePath = designerMode?.backTo || "/designer/my-templates";
  useEffect(() => {
    if (
      location.pathname.startsWith("/editor") &&
      !location.pathname.includes("threed_editor") &&
      !location.pathname.includes("customized_editor")
    ) {
      localStorage.setItem("lastEditorPath", location.pathname);
    }
    if (location.pathname.includes("customized_editor")) {
      localStorage.setItem("lastCustomizedPath", location.pathname);
    }
  }, [location]);

  // Helper to determine if a link is active
  const isActive = (path) => {
    if (path === "/editor") {
      return (
        location.pathname.startsWith("/editor") &&
        !location.pathname.includes("threed_editor") &&
        !location.pathname.includes("customized_editor")
      );
    }
    if (path === "/editor/threed_editor")
      return location.pathname.includes("threed_editor");
    if (path === "/editor/customized_editor")
      return location.pathname.includes("customized_editor");
    return location.pathname === path;
  };

  // Timer: count seconds since last successful save
  useEffect(() => {
    const interval = setInterval(() => {
      setSecondsSinceSave((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // When save completes or no unsaved changes exist, reset seconds counter to 0
  useEffect(() => {
    if (saveSuccessInfo || (!hasUnsavedChanges && !isSaving)) {
      setSecondsSinceSave(0);
    }
  }, [saveSuccessInfo, hasUnsavedChanges, isSaving]);

  // Online / Offline Detection
  const [isOnline, setIsOnline] = useState(() => typeof navigator !== "undefined" ? navigator.onLine : true);
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const formatTime = (totalSeconds) => {
    if (totalSeconds < 5) return "Just now";
    if (totalSeconds < 60) return `${totalSeconds}s ago`;
    const mins = Math.floor(totalSeconds / 60);
    return `${mins}m ago`;
  };

  // Check if we are in 3D Editor, Customized Editor, or editing a PDF project
  const isThreedEditor = location.pathname.includes("threed_editor");
  const isCustomizedEditor = location.pathname.includes("customized_editor");
  const isPdfBook = Boolean(
    currentBook?.isPdfProject ||
    String(currentBook?.bookType || currentBook?.meta?.bookType || "").toLowerCase() === "pdf" ||
    (Array.isArray(currentBook?.pages) &&
      currentBook.pages.some((p) => {
        const content = p?.html || p?.content || "";
        return (
          typeof content === "string" &&
          (content.includes('data-name="PDF Background"') ||
            content.includes('data-type="pdf-vector-layer"') ||
            content.includes("Document Shield"))
        );
      }))
  );

  const confirm = useConfirm();

  const handleNavigateWithConfirm = async (to) => {
    if (isDesignerEditor) {
      if (hasUnsavedChanges) {
        const result = await confirm({
          title: "Leave Editor?",
          message: "Return to My Templates?",
          confirmText: "Leave",
          cancelText: "Stay",
          type: "danger",
        });
        if (!result) return;
      }
      navigate(to);
      return;
    }

    if (hasUnsavedChanges) {
      if (!isAutoSaveEnabled) {
        const result = await confirm({
          title: "Leave Site?",
          message: "Changes you made may not be saved.",
          confirmText: "Leave",
          cancelText: "Stay",
          type: "danger",
          showSave: isThreedEditor,
          saveText: "Save and exit",
        });

        if (!result) {
          // Clicked Stay / backdrop
          return;
        }

        if (result === 'save') {
          try {
            if (onSave) {
              await onSave(true);
            }
          } catch (err) {
            console.error("[EditorNav] Error saving before navigation:", err);
          }
        }
      } else {
        try {
          if (onSave) {
            await onSave();
          }
        } catch (err) {
          console.warn("[EditorNav] Auto-save before navigation error:", err);
        }
      }
    }
    navigate(to);
  };

  return (
    <>
      <nav data-editor-navbar
        className="bg-white border-b border-gray-200/90 flex items-center justify-between px-[1.25vw] shadow-xs z-[9999] relative select-none"
        style={{ height: "7vh" }}
      >
        {/* Left Section - Logo & Workspace Switcher */}
        <div className="flex items-center gap-[0.9vw] min-w-0">
          <Link
            to={isDesignerEditor ? designerHomePath : "/"}
            className="flex-shrink-0"
            onClick={(e) => {
              e.preventDefault();
              handleNavigateWithConfirm(isDesignerEditor ? designerHomePath : "/");
            }}
          >
            <img
              className="h-[4.1vh] w-auto object-contain"
              src={logo}
              alt="Flipibook"
            />
          </Link>

          {isDesignerEditor ? (
            <Link
              to={designerHomePath}
              onClick={(e) => {
                e.preventDefault();
                handleNavigateWithConfirm(designerHomePath);
              }}
              className="h-[2.3vw] flex items-center gap-[0.45vw] px-[0.95vw] rounded-[0.5vw] bg-white border border-gray-200 hover:bg-gray-50 hover:border-gray-300 text-gray-700 hover:text-gray-900 transition-all shadow-2xs flex-shrink-0"
            >
              <FileText className="w-[0.95vw] h-[0.95vw] text-[#EC5137] flex-shrink-0" />
              <span className="font-medium text-[0.78vw] whitespace-nowrap">
                {designerMode?.backLabel || "Go back to Templates"}
              </span>
            </Link>
          ) : (
            <>
              <div className="w-[1px] h-[1.6vw] bg-gray-200 flex-shrink-0" />

              {/* Meaningful Compact Workspace Navigation */}
              <div className="flex items-center bg-gray-100/80 p-[0.2vw] rounded-[0.55vw] border border-gray-200/70 gap-[0.2vw]">
                <div className="relative group/tooltip flex items-center">
                  <Link
                    to="/my-flipbooks"
                    onClick={(e) => {
                      e.preventDefault();
                      handleNavigateWithConfirm("/my-flipbooks");
                    }}
                    className="h-[2vw] flex items-center gap-[0.35vw] px-[0.7vw] rounded-[0.42vw] text-gray-700 hover:bg-white hover:text-gray-900 hover:shadow-xs transition-all"
                  >
                    <Icon
                      icon="boxicons:home-alt"
                      className="w-[1vw] h-[1vw] text-[#EC5137] flex-shrink-0"
                    />
                    <span className="font-medium text-[0.78vw] whitespace-nowrap">
                      My Flipbooks
                    </span>
                  </Link>
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-[0.4vw] hidden group-hover/tooltip:flex flex-col items-center pointer-events-none z-50 whitespace-nowrap">
                    <div className="w-0 h-0 border-x-[0.3vw] border-x-transparent border-b-[0.3vw] border-b-gray-900/90" />
                    <div className="bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md backdrop-blur-xs">
                      Go to My Flipbooks
                    </div>
                  </div>
                </div>

                <div className="relative group/tooltip flex items-center">
                  <button
                    onClick={() => {
                      handleNavigateWithConfirm(
                        isThreedEditor
                          ? localStorage.getItem("lastEditorPath") || "/editor"
                          : "/editor/threed_editor"
                      );
                    }}
                    className="h-[2vw] flex items-center gap-[0.35vw] px-[0.7vw] rounded-[0.42vw] text-gray-700 hover:bg-white hover:text-gray-900 hover:shadow-xs transition-all cursor-pointer"
                  >
                    {isThreedEditor ? (
                      <Icon
                        icon="lucide:layout"
                        className="w-[1vw] h-[1vw] text-[#4A3AFF] flex-shrink-0"
                      />
                    ) : (
                      <svg
                        className="w-[1vw] h-[1vw] flex-shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path d="M12 2L21.5 7.5L12 13L2.5 7.5L12 2Z" fill="#EC5137" />
                        <path d="M2.5 7.5L12 13V24L2.5 18.5V7.5Z" fill="#4A3AFF" />
                        <path d="M21.5 7.5L12 13V24L21.5 18.5V7.5Z" fill="#22C55E" />
                      </svg>
                    )}
                    <span className="font-medium text-[0.78vw] whitespace-nowrap">
                      {isThreedEditor ? "Page Editor" : "3D Editor"}
                    </span>
                  </button>
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-[0.4vw] hidden group-hover/tooltip:flex flex-col items-center pointer-events-none z-50 whitespace-nowrap">
                    <div className="w-0 h-0 border-x-[0.3vw] border-x-transparent border-b-[0.3vw] border-b-gray-900/90" />
                    <div className="bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md backdrop-blur-xs">
                      {isThreedEditor ? "Switch to Page Editor" : "Switch to 3D Editor"}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Center Section - Device Switcher (Customized Editor) or Book Name Badge */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center">
          {isCustomizedEditor ? (
            <div
              className="flex items-center bg-gray-100/80 p-[0.2vw] rounded-[0.55vw] border border-gray-200/70 gap-[0.15vw]"
              ref={deviceMenuRef}
            >
              {[
                { key: "Desktop", label: "Desktop", IconComp: Monitor },
                { key: "Tablet", label: "Tablet", IconComp: Tablet },
                { key: "Mobile", label: "Mobile", IconComp: Smartphone },
              ].map(({ key, label, IconComp }) => {
                const active = activeDevice === key;
                return (
                  <div key={key} className="relative group/tooltip flex items-center">
                    <button
                      onClick={() => setActiveDevice(key)}
                      className={`h-[2vw] flex items-center gap-[0.35vw] px-[0.65vw] rounded-[0.42vw] text-[0.76vw] font-medium transition-all cursor-pointer ${
                        active
                          ? "bg-white text-[#EC5137] shadow-xs"
                          : "text-gray-600 hover:text-gray-900 hover:bg-white/60"
                      }`}
                    >
                      <IconComp className="w-[0.95vw] h-[0.95vw]" strokeWidth={1.8} />
                      <span>{label}</span>
                    </button>
                    <div className="absolute left-1/2 -translate-x-1/2 top-full mt-[0.4vw] hidden group-hover/tooltip:flex flex-col items-center pointer-events-none z-50 whitespace-nowrap">
                      <div className="w-0 h-0 border-x-[0.3vw] border-x-transparent border-b-[0.3vw] border-b-gray-900/90" />
                      <div className="bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md backdrop-blur-xs">
                        {label} View
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Right Section - Primary Book Actions & Account Utilities */}
        <div className="flex items-center gap-[0.5vw] justify-end relative">
          {/* Save & Sync Status Area: Hidden in Customized Editor (always auto-save) and when AutoSave is enabled */}
          {!isAutoSaveEnabled && !isCustomizedEditor && (
            <div className="relative flex items-center">
              {isThreedEditor ? (
                /* 3D Editor Save Split Dropdown Button */
                <div className="relative flex items-center">
                  <div className="h-[2.3vw] flex items-center rounded-[0.5vw] overflow-hidden shadow-xs border border-[#EC5137] bg-[#EC5137]">
                    <button
                      onClick={() => onSave && onSave(true)}
                      disabled={isSaving}
                      className="h-full flex items-center gap-[0.35vw] pl-[0.8vw] pr-[0.5vw] text-white hover:bg-[#d9482f] transition-all cursor-pointer disabled:cursor-not-allowed active:scale-[0.98]"
                      title="Save"
                    >
                      {isSaving ? (
                        <>
                          <Loader2 className="w-[1vw] h-[1vw] animate-spin text-white" />
                          <span className="font-medium text-[0.8vw]">Saving...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-[1vw] h-[1vw] text-white" />
                          <span className="font-medium text-[0.8vw]">Save</span>
                        </>
                      )}
                    </button>
                    <div className="w-[1px] h-[1.2vw] bg-white/30" />
                    <button
                      onClick={() => setIsSaveMenuOpen(!isSaveMenuOpen)}
                      className="h-full px-[0.4vw] text-white hover:bg-[#d9482f] transition-all cursor-pointer flex items-center justify-center"
                      title="More save options"
                    >
                      <ChevronDown
                        size="1vw"
                        className={`transition-transform duration-200 ${isSaveMenuOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                  </div>

                  {isSaveMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setIsSaveMenuOpen(false)}
                      />
                      <div className="absolute left-0 top-full mt-[0.5vw] bg-white border border-gray-200 shadow-xl rounded-[0.8vw] w-[10.5vw] min-w-[10vw] z-50 overflow-hidden py-[0.3vw] animate-in fade-in slide-in-from-top-2 duration-150">
                        <button
                          onClick={() => {
                            setIsSaveMenuOpen(false);
                            window.dispatchEvent(new CustomEvent('editor-save-as'));
                          }}
                          className="w-full px-[0.8vw] py-[0.5vw] flex items-center gap-[0.5vw] text-gray-700 hover:bg-gray-50 hover:text-[#EC5137] transition-colors font-normal text-[0.82vw] cursor-pointer text-left whitespace-nowrap"
                        >
                          <Icon icon="material-symbols:save-as-outline" className="w-[1.05vw] h-[1.05vw] text-gray-500" />
                          <span>Save as Copy</span>
                        </button>
                        <div className="h-[1px] bg-gray-100 my-[0.2vw]" />
                        <button
                          onClick={() => {
                            setIsSaveMenuOpen(false);
                            window.dispatchEvent(new CustomEvent('editor-export-3d'));
                          }}
                          className="w-full px-[0.8vw] py-[0.5vw] flex items-center gap-[0.5vw] text-gray-700 hover:bg-gray-50 hover:text-[#EC5137] transition-colors font-normal text-[0.82vw] cursor-pointer text-left whitespace-nowrap"
                        >
                          <Download size="1vw" className="text-gray-500" />
                          <span>Export as Glb</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="relative group/tooltip flex items-center">
                  <button
                    onClick={() => onSave && onSave(true)}
                    disabled={isSaving || !hasUnsavedChanges}
                    className={`h-[2.3vw] min-w-[5.2vw] transition-colors relative flex items-center justify-center gap-[0.35vw] px-[0.85vw] flex-shrink-0 ${
                      "rounded-[0.5vw]"
                    } ${
                      isSaving
                        ? "bg-gray-100 border border-gray-200 text-gray-500 cursor-not-allowed"
                        : hasUnsavedChanges
                        ? "bg-[#EC5137] hover:bg-[#d9482f] border border-[#EC5137] text-white shadow-xs cursor-pointer active:scale-[0.98]"
                        : "bg-white border border-gray-200 text-gray-600 cursor-default"
                    }`}
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-[1vw] h-[1vw] animate-spin text-[#EC5137]" />
                        <span className="font-medium text-[0.8vw]">Saving...</span>
                      </>
                    ) : hasUnsavedChanges ? (
                      <>
                        <Save className="w-[1vw] h-[1vw] text-white" />
                        <span className="font-medium text-[0.8vw]">Save</span>
                      </>
                    ) : (
                      <>
                        <Icon
                          icon="reicon:tick-circle-filled"
                          className="w-[1vw] h-[1vw] text-[#22c55e]"
                        />
                        <span className="font-medium text-[0.8vw] text-gray-600">Saved</span>
                      </>
                    )}
                  </button>
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-[0.4vw] hidden group-hover/tooltip:flex flex-col items-center pointer-events-none z-50 whitespace-nowrap">
                    <div className="w-0 h-0 border-x-[0.3vw] border-x-transparent border-b-[0.3vw] border-b-gray-900/90" />
                    <div className="bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md backdrop-blur-xs">
                      {hasUnsavedChanges
                        ? "Save pending changes"
                        : isSaving
                        ? "Saving changes..."
                        : "All changes saved"}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Preview Button - Hidden on 3D Editor */}
          {!isThreedEditor && (
            <div className="relative group/tooltip flex items-center">
              <button
                onClick={onPreview}
                className={`h-[2.3vw] flex items-center gap-[0.35vw] px-[0.95vw] bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-gray-300 transition-colors flex-shrink-0 cursor-pointer ${
                  "rounded-[0.5vw]"
                }`}
              >
                <Icon icon="carbon:view" className="w-[1.05vw] h-[1.05vw]" />
                <span className="font-medium text-[0.8vw]">Preview</span>
              </button>
              <div className="absolute left-1/2 -translate-x-1/2 top-full mt-[0.4vw] hidden group-hover/tooltip:flex flex-col items-center pointer-events-none z-50 whitespace-nowrap">
                <div className="w-0 h-0 border-x-[0.3vw] border-x-transparent border-b-[0.3vw] border-b-gray-900/90" />
                <div className="bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md backdrop-blur-xs">
                  Preview Flipbook
                </div>
              </div>
            </div>
          )}

          {/* Publish / Submit For Review Split Button - Hidden inside 3D Editor */}
          {!isThreedEditor && (() => {
            const isStatusLoading = isDesignerEditor && Boolean(designerMode?.isStatusLoading);
            const templateStatus = designerMode?.templateStatus || "Draft";
            const isUnderReviewNoChanges =
              isDesignerEditor &&
              !isStatusLoading &&
              templateStatus === "Under Review" &&
              !isSubmitting;
            const isAdminApprovedNoChanges =
              isDesignerEditor &&
              !isStatusLoading &&
              templateStatus === "Admin Approved" &&
              !isSubmitting;
            const isApprovedNoChanges =
              isDesignerEditor &&
              !isStatusLoading &&
              templateStatus === "Approved" &&
              !designerMode?.editedAfterApproval &&
              !hasUnsavedChanges &&
              !isSubmitting;
            const isResubmitMode =
              isDesignerEditor &&
              !isStatusLoading &&
              (templateStatus === "Rejected" ||
                (templateStatus === "Approved" &&
                  (Boolean(designerMode?.editedAfterApproval) || hasUnsavedChanges))) &&
              !isSubmitting;
            const isSubmitDisabled =
              isDesignerEditor && (isStatusLoading || isSubmitting || isUnderReviewNoChanges || isAdminApprovedNoChanges || isApprovedNoChanges);
            const designerSubmitLabel = isStatusLoading
              ? "Loading..."
              : isSubmitting
              ? "Submitting..."
              : isUnderReviewNoChanges
              ? "Under Review"
              : isAdminApprovedNoChanges
              ? "Under Review By Super Admin"
              : isApprovedNoChanges
              ? "Approved"
              : designerMode?.hasCorrections
              ? "Submit Correction"
              : isResubmitMode
              ? "ReSubmit"
              : "Submit For Review";
            const designerSubmitTooltip = isSubmitting
              ? "Submitting template for review..."
              : isUnderReviewNoChanges
              ? "Template submitted and awaiting Admin review"
              : isAdminApprovedNoChanges
              ? "Approved by Admin, awaiting Super Admin review"
              : isApprovedNoChanges
              ? "Template approved by Admin and Super Admin"
              : designerMode?.hasCorrections
              ? "Submit updated corrections for review"
              : isResubmitMode
              ? "Resubmit updated template for review"
              : "Submit Template For Review";

            return (
            <div className="relative flex items-center">
              <div
                className={`h-[2.3vw] flex items-center text-white shadow-xs ${
                  "rounded-[0.5vw]"
                } ${
                  isUnderReviewNoChanges || isAdminApprovedNoChanges || isApprovedNoChanges
                    ? "bg-emerald-600"
                    : "bg-[#EC5137]"
                }`}
              >
                <div className="relative group/publish-tooltip flex items-center h-full">
                  <button
                    onClick={onPublish}
                    disabled={isSubmitDisabled}
                    className={`h-full flex items-center gap-[0.4vw] px-[0.95vw] transition-all duration-200 ${
                      (isAdminApprovedNoChanges || (isDesignerEditor && templateStatus === "Approved")) ? "rounded-[0.5vw]" : "rounded-l-[0.5vw]"
                    } ${
                      isSubmitDisabled
                        ? "opacity-90 cursor-not-allowed"
                        : "hover:bg-[#D5452E] active:scale-95 cursor-pointer"
                    }`}
                  >
                    {isDesignerEditor ? (
                      (isSubmitting || isStatusLoading) ? (
                        <Loader2 className="w-[0.95vw] h-[0.95vw] animate-spin" />
                      ) : isUnderReviewNoChanges ? (
                        <Icon icon="reicon:tick-circle-filled" className="w-[0.95vw] h-[0.95vw] text-white" />
                      ) : (
                        <FileUp className="w-[0.95vw] h-[0.95vw]" />
                      )
                    ) : (
                      <Icon icon="entypo:publish" className="w-[1vw] h-[1vw]" />
                    )}
                    <span className="font-medium text-[0.8vw] whitespace-nowrap">
                      {isDesignerEditor
                        ? designerSubmitLabel
                        : currentBook?.isPublished ||
                          currentBook?.published ||
                          currentBook?.is_published ||
                          currentBook?.status === "publish" ||
                          currentBook?.status === "published" ||
                          currentBook?.meta?.isPublished
                          ? "Unpublish"
                          : "Publish"}
                    </span>
                  </button>
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-[0.4vw] hidden group-hover/publish-tooltip:flex flex-col items-center pointer-events-none z-50 whitespace-nowrap">
                    <div className="w-0 h-0 border-x-[0.3vw] border-x-transparent border-b-[0.3vw] border-b-gray-900/90" />
                    <div className="bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md backdrop-blur-xs">
                      {isDesignerEditor
                        ? designerSubmitTooltip
                        : currentBook?.isPublished ||
                          currentBook?.published ||
                          currentBook?.is_published ||
                          currentBook?.status === "publish" ||
                          currentBook?.status === "published" ||
                          currentBook?.meta?.isPublished
                          ? "Unpublish Project"
                          : "Publish Project"}
                    </div>
                  </div>
                </div>

                {!isAdminApprovedNoChanges && !(isDesignerEditor && templateStatus === "Approved") && (
                  <>
                    <div className="w-[1px] h-[1.2vw] bg-white/35"></div>

                    <div className="relative group/chevron-tooltip flex items-center h-full">
                      <button
                        onClick={() => setIsPublishMenuOpen(!isPublishMenuOpen)}
                        className={`h-full px-[0.5vw] transition-all duration-200 active:scale-95 flex items-center justify-center cursor-pointer ${
                          "rounded-r-[0.5vw]"
                        } ${
                          isUnderReviewNoChanges
                            ? "hover:bg-emerald-700"
                            : "hover:bg-[#D5452E]"
                        }`}
                      >
                        <ChevronDown
                          size="1vw"
                          className={`transition-transform duration-300 ${isPublishMenuOpen ? "rotate-180" : ""}`}
                        />
                      </button>
                      {!isPublishMenuOpen && (
                        <div className="absolute right-0 top-full mt-[0.4vw] hidden group-hover/chevron-tooltip:flex flex-col items-end pointer-events-none z-50 whitespace-nowrap">
                          <div className="w-0 h-0 border-x-[0.3vw] border-x-transparent border-b-[0.3vw] border-b-gray-900/90 mr-[0.4vw]" />
                          <div className="bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md backdrop-blur-xs">
                            {isDesignerEditor ? "Manage Template" : "Share, Export & Manage"}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {isPublishMenuOpen && !isAdminApprovedNoChanges && !(isDesignerEditor && templateStatus === "Approved") && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setIsPublishMenuOpen(false)}
                  />
                  <div className="absolute right-0 top-full mt-[0.6vw] bg-white border-[0.12vw] border-[#EC5137] shadow-xl rounded-[0.8vw] w-[11vw] z-50 overflow-hidden py-[0.4vw] animate-in fade-in slide-in-from-top-2 duration-200">
                    {!isDesignerEditor && (
                      <>
                        <button
                          onClick={() => {
                            setIsPublishMenuOpen(false);
                            setIsShareOpen(true);
                          }}
                          disabled={isThreedEditor}
                          className={`w-full px-[1vw] py-[0.6vw] flex items-center justify-center gap-[0.5vw] text-gray-700 hover:bg-gray-50 transition-colors font-medium text-[0.8vw] cursor-pointer ${isThreedEditor ? "opacity-50 cursor-not-allowed" : ""}`}
                        >
                          <Share2 size="1vw" />
                          <span>Share</span>
                        </button>
                        <button
                          onClick={() => {
                            setIsPublishMenuOpen(false);
                            if (onExport) onExport();
                          }}
                          disabled={isThreedEditor}
                          className={`w-full px-[1vw] py-[0.6vw] flex items-center justify-center gap-[0.5vw] text-gray-700 hover:bg-gray-50 transition-colors font-medium text-[0.8vw] cursor-pointer ${isThreedEditor ? "opacity-50 cursor-not-allowed" : ""}`}
                        >
                          <Download size="1vw" />
                          <span>Export</span>
                        </button>
                      </>
                    )}
                    {isDesignerEditor && templateStatus === 'Under Review' ? (
                      designerMode?.onRevokeSubmit && (
                        <button
                          onClick={async () => {
                            setIsPublishMenuOpen(false);
                            await designerMode.onRevokeSubmit();
                          }}
                          className="w-full px-[1vw] py-[0.6vw] text-center text-amber-600 hover:bg-amber-50 transition-colors font-semibold text-[0.8vw] cursor-pointer"
                        >
                          Revoke Submit
                        </button>
                      )
                    ) : (
                      <>
                        <button
                          onClick={() => {
                            setIsPublishMenuOpen(false);
                            if (onClearFlipbook) onClearFlipbook();
                          }}
                          className="w-full px-[1vw] py-[0.6vw] text-center text-gray-700 hover:bg-gray-50 transition-colors font-medium text-[0.8vw] cursor-pointer"
                        >
                          {isDesignerEditor ? "Clear Template" : "Clear Flipbook"}
                        </button>
                        <button
                          onClick={() => {
                            setIsPublishMenuOpen(false);
                            if (onDeleteFlipbook) onDeleteFlipbook();
                          }}
                          className="w-full px-[1vw] py-[0.6vw] text-center text-red-500 hover:bg-red-50 transition-colors font-bold text-[0.8vw] cursor-pointer"
                        >
                          {isDesignerEditor ? "Delete Template" : "Delete Flipbook"}
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
            );
          })()}

          {/* Separator & Account/Settings Utilities */}
          {(customRightActions || !isDesignerEditor) && (
            <>
              <div className="w-[1px] h-[1.5vw] bg-gray-200 mx-[0.2vw] flex-shrink-0" />

              {customRightActions ? (
                customRightActions
              ) : (
            <>
              {/* Notification Button */}
              <div className="relative group/tooltip flex items-center">
                <button
                  onClick={() => setIsNotificationOpen((prev) => !prev)}
                  aria-label="Notifications"
                  className={`w-[2.3vw] h-[2.3vw] rounded-full border transition-all duration-200 flex items-center justify-center cursor-pointer flex-shrink-0 relative ${
                    isNotificationOpen
                      ? "bg-[#EC5137] border-[#EC5137] text-white shadow-sm ring-2 ring-[#EC5137]/20"
                      : "bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-600 hover:text-gray-900"
                  }`}
                >
                  <Bell
                    className={`w-[1.05vw] h-[1.05vw] transition-colors ${
                      isNotificationOpen ? "text-white" : "text-gray-600"
                    }`}
                  />
                  {unreadNotifCount > 0 && !isNotificationOpen && (
                    <span className="absolute top-1.5 right-1.5 w-[0.45vw] h-[0.45vw] min-w-[7px] min-h-[7px] rounded-full bg-[#EC5137] ring-2 ring-white" />
                  )}
                </button>
                {!isNotificationOpen && (
                  <div className="absolute left-1/2 -translate-x-1/2 top-full mt-[0.4vw] hidden group-hover/tooltip:flex flex-col items-center pointer-events-none z-50 whitespace-nowrap">
                    <div className="w-0 h-0 border-x-[0.3vw] border-x-transparent border-b-[0.3vw] border-b-gray-900/90" />
                    <div className="bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md backdrop-blur-xs">
                      Notifications
                    </div>
                  </div>
                )}
              </div>

              {/* Profile Avatar */}
              <div className="relative group/tooltip flex items-center">
                <button
                  onClick={() => setIsProfileOpen(true)}
                  aria-label="Profile"
                  className="w-[2.3vw] h-[2.3vw] rounded-full overflow-hidden border border-gray-200 hover:border-gray-300 transition-colors flex items-center justify-center cursor-pointer flex-shrink-0 relative"
                  style={{
                    backgroundColor: !user
                      ? "#f3f4f6"
                      : userProfile.picture
                        ? "transparent"
                        : userProfile.avatarBgColor,
                  }}
                >
                  {!user ? (
                    <div className="w-full h-full rounded-full flex items-center justify-center bg-gray-100 animate-pulse">
                      <div className="w-[1.1vw] h-[1.1vw] rounded-full bg-gray-300/80" />
                    </div>
                  ) : userProfile.picture ? (
                    <ProfileAvatarImage picture={userProfile.picture} crop={userProfile.pictureCrop} alt="Profile" />
                  ) : (
                    <span className="text-white font-semibold text-[1vw] transition-all duration-300">
                      {userProfile.name
                        ? userProfile.name.charAt(0).toUpperCase()
                        : ""}
                    </span>
                  )}
                </button>
                <div className="absolute left-1/2 -translate-x-1/2 top-full mt-[0.4vw] hidden group-hover/tooltip:flex flex-col items-center pointer-events-none z-50 whitespace-nowrap">
                  <div className="w-0 h-0 border-x-[0.3vw] border-x-transparent border-b-[0.3vw] border-b-gray-900/90" />
                  <div className="bg-gray-900/90 text-white text-[0.65vw] font-medium px-[0.5vw] py-[0.25vw] rounded-[0.3vw] shadow-md backdrop-blur-xs">
                    Profile & Auto-Save
                  </div>
                </div>
              </div>
            </>
          )}
            </>
          )}
        </div>
      </nav>
    </>
  );
};

export default EditorNavbar;
