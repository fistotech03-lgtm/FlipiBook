import React, { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  X,
  BookOpen,
  ChevronRight,
  Settings,
  LogOut,
  Database,
} from "lucide-react";
import { useAuth } from "../../store/hooks";
import { clearSession } from "../../utils/auth/authUtils";
import { resolveUploadsPath } from "../../utils/assets/assetUtils";
import { ProfileAvatarImage } from './ProfileMedia';
import { formatStorageSize } from "../../utils/storage/storageValidation";
import { getAvatarColor, getUserAvatarColor } from '../../utils/profile/profileMedia';



export default function ProfileModal({
  isOpen,
  onClose,
  isAutoSaveEnabled,
  onToggleAutoSave,
}) {
  const { user: authUser, logout } = useAuth();

  const [user, setUser] = useState({
    name:
      authUser?.name ||
      (authUser?.emailId
        ? authUser.emailId.split("@")[0]
        : authUser?.email
          ? authUser.email.split("@")[0]
          : "User"),
    email: authUser?.emailId || authUser?.email || "No Email",
    picture: authUser?.picture || null,
    avatarBgColor: authUser?.avatarBgColor || "#E8D4C8",
  });

  const [storage, setStorage] = useState({ used: 0, total: 100 * 1024 * 1024 });
  const getPlanCacheKey = (email) =>
    email && email !== "No Email" && email !== "guest@example.com"
      ? `flipibook_plan_${email.toLowerCase()}`
      : null;

  const [livePlanName, setLivePlanName] = useState(() => {
    try {
      const email = authUser?.emailId || authUser?.email || "";
      const key = getPlanCacheKey(email);
      return key ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  });
  const [hasResolvedPlan, setHasResolvedPlan] = useState(false);
  const [isLoadingStorage, setIsLoadingStorage] = useState(false);
  const [autoSave, setAutoSave] = useState(() => {
    const saved = localStorage.getItem("isAutoSaveEnabled");
    return saved !== null
      ? JSON.parse(saved)
      : isAutoSaveEnabled !== undefined
        ? isAutoSaveEnabled
        : true;
  });

  const navigate = useNavigate();
  const location = useLocation();
  const isMyFlipbooksPage = location.pathname.startsWith("/my-flipbooks");

  const handleLogout = async () => {
    try {
      await logout();
    } catch (e) {
      console.warn("Logout error:", e);
    }
    clearSession();
    sessionStorage.clear();
    try {
      const key = getPlanCacheKey(authUser?.emailId || authUser?.email || "");
      if (key) localStorage.removeItem(key);
    } catch {}

    if (window.google?.accounts?.id) {
      window.google.accounts.id.disableAutoSelect();
    }
    onClose();
    navigate("/home");
  };

  useEffect(() => {
    if (isAutoSaveEnabled !== undefined) {
      setAutoSave(isAutoSaveEnabled);
    }
  }, [isAutoSaveEnabled]);


  // Sync local user state whenever authUser changes
  useEffect(() => {
    if (authUser) {
      const email = authUser.emailId || authUser.email || "";
      setUser((prev) => ({
        ...prev,
        name:
          authUser.name || (email ? email.split("@")[0] : prev.name || "User"),
        email: email || prev.email || "No Email",
        picture: authUser.picture || prev.picture || null,
        pictureCrop: authUser.pictureCrop !== undefined ? authUser.pictureCrop : (prev.pictureCrop || null),
        avatarBgColor:
          authUser.avatarBgColor || prev.avatarBgColor || "#E8D4C8",
      }));
    }
  }, [authUser]);

  useEffect(() => {
    if (!isOpen) return;

    const targetEmail = authUser?.emailId || authUser?.email || "";
    const backendUrl = import.meta.env.VITE_BACKEND_URL || "";

    // Check backend auth verify if picture or email is missing
    const checkVerifySession = async () => {
      try {
        const res = await fetch(`${backendUrl}/api/auth/verify`, {
          credentials: "include",
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.user) {
            setUser((prev) => ({
              ...prev,
              name: data.user.name || prev.name,
              email: data.user.emailId || data.user.email || prev.email,
              picture: data.user.picture || prev.picture,
            }));
          }
        }
      } catch (e) {}
    };

    // Fetch latest profile info (name, picture, avatarBgColor)
    const fetchLatestProfile = async (emailToFetch) => {
      if (
        !emailToFetch ||
        emailToFetch === "No Email" ||
        emailToFetch === "guest@example.com"
      )
        return;
      try {
        const res = await fetch(`${backendUrl}/api/profile`, {
          credentials: 'include'
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.success && data?.profile) {
            const p = data.profile;
            setUser((prev) => ({
              ...prev,
              name:
                p.name ||
                prev.name ||
                (emailToFetch ? emailToFetch.split("@")[0] : "User"),
              email: p.emailId || emailToFetch,
              picture: p.picture || prev.picture || null,
              pictureCrop: p.pictureCrop !== undefined ? p.pictureCrop : (prev.pictureCrop || null),
              avatarBgColor: p.avatarBgColor || prev.avatarBgColor || "#E8D4C8",
            }));
          }
        }
      } catch (err) {
        console.error("Error fetching live profile in ProfileModal:", err);
      }
    };

    checkVerifySession();

    const fetchLiveStorageSettings = async (emailToFetch) => {
      if (
        !emailToFetch ||
        emailToFetch === "No Email" ||
        emailToFetch === "guest@example.com"
      )
        return;

      setIsLoadingStorage(true);
      try {
        const response = await fetch(`${backendUrl}/api/usersetting/get-settings`, {
          credentials: 'include'
        });
        if (response.ok) {
          const data = await response.json();
          if (data) {
            setStorage({
              used: typeof data.usedStorage === "number" ? data.usedStorage : 0,
              total:
                typeof data.maxStorage === "number"
                  ? data.maxStorage
                  : 100 * 1024 * 1024,
            });
            if (data.planName) {
              setLivePlanName(data.planName);
              try {
                const key = getPlanCacheKey(emailToFetch);
                if (key) localStorage.setItem(key, data.planName);
              } catch {}
            } else {
              setLivePlanName(null);
            }
            if (data.isAutoSaveEnabled !== undefined) {
              setAutoSave(data.isAutoSaveEnabled);
            }
          }
        }
      } catch (error) {
        console.error("Error fetching live storage settings:", error);
      } finally {
        setHasResolvedPlan(true);
        setIsLoadingStorage(false);
      }
    };

    if (targetEmail) {
      fetchLatestProfile(targetEmail);
      fetchLiveStorageSettings(targetEmail);
    }

    const handleLiveUpdate = (e) => {
      if (e?.type === 'flipibook:sync') {
        const res = e?.detail?.resource;
        if (res && !['plan', 'storage', 'user', 'focus'].includes(res)) return;
      }
      if (targetEmail) {
        fetchLiveStorageSettings(targetEmail);
      }
    };

    window.addEventListener('flipibook_storage_updated', handleLiveUpdate);
    window.addEventListener('flipibook:sync', handleLiveUpdate);
    return () => {
      window.removeEventListener('flipibook_storage_updated', handleLiveUpdate);
      window.removeEventListener('flipibook:sync', handleLiveUpdate);
    };
  }, [isOpen, authUser]);

  const usedFormatted = formatStorageSize(storage.used);
  const totalFormatted = formatStorageSize(storage.total);
  const rawPercentage =
    storage.total > 0
      ? Math.min(100, (storage.used / storage.total) * 100)
      : 0;
  const percentage =
    rawPercentage === 0
      ? 0
      : rawPercentage < 0.01
        ? '< 0.01'
        : rawPercentage < 10
          ? Number(rawPercentage.toFixed(2))
          : Number(rawPercentage.toFixed(1));
  const barWidth = rawPercentage > 0 ? Math.max(rawPercentage, 1.5) : 0;

  if (!isOpen) return null;

  return (
    <>
      {/* Light Backdrop */}
      <div
        className="fixed inset-0 z-[150] cursor-default bg-black/15 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
      />

      {/* Popup Modal Card */}
      <div className="fixed top-[4.5vw] right-[2vw] z-[160] w-[21vw] min-w-[300px] max-w-[360px] bg-white rounded-[1.2vw] shadow-[0_20px_50px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.06)] border border-gray-100 overflow-hidden p-[1.1vw] animate-in fade-in zoom-in-95 duration-150 select-none">
        {/* Header */}
        <div className="flex items-center justify-between mb-[0.9vw]">
          <div className="flex items-center gap-[0.5vw] flex-1 mr-[0.5vw]">
            <span className="text-[1.05vw] font-bold text-gray-900 tracking-tight">Profile</span>
            <div className="flex-1 h-[1px] bg-gray-100" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile modal"
            className="w-[1.6vw] h-[1.6vw] rounded-[0.4vw] text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center transition-colors cursor-pointer"
            title="Close"
          >
            <X size="0.95vw" strokeWidth={2} />
          </button>
        </div>

        {/* User Info Card with Old Badge Ribbon */}
        <div
          onClick={() => {
            navigate("/settings/profile");
            onClose();
          }}
          className="relative bg-gradient-to-b from-gray-50/70 to-white border border-gray-100 hover:border-indigo-100 rounded-[0.9vw] p-[0.85vw] mb-[0.85vw] flex items-center gap-[0.85vw] cursor-pointer transition-all hover:shadow-xs group overflow-hidden"
        >
          {/* Plan Badge Ribbon */}
          {(() => {
            const activePlan = livePlanName || authUser?.plan || (hasResolvedPlan ? "Free" : null);
            if (!activePlan) {
              return (
                <div className="absolute top-0 right-0 bg-gray-200 animate-pulse text-transparent text-[0.62vw] font-bold px-[0.75vw] py-[0.2vw] rounded-bl-[0.9vw] rounded-tr-[0.9vw] select-none min-w-[3.4vw]">
                  &nbsp;
                </div>
              );
            }
            const planLower = String(activePlan).trim().toLowerCase();
            const badgeBgClass = planLower.includes("diamond")
              ? "bg-gradient-to-r from-[#6366f1] to-[#8b5cf6]"
              : planLower.includes("gold")
                ? "bg-gradient-to-r from-[#f59e0b] to-[#d97706]"
                : planLower.includes("silver")
                  ? "bg-gradient-to-r from-[#64748b] to-[#475569]"
                  : planLower.includes("bronze")
                    ? "bg-gradient-to-r from-[#b45309] to-[#92400e]"
                    : "bg-[#22a06b]";
            return (
              <div className={`absolute top-0 right-0 ${badgeBgClass} text-white text-[0.62vw] font-bold px-[0.75vw] py-[0.2vw] rounded-bl-[0.9vw] rounded-tr-[0.9vw] shadow-sm select-none`}>
                {activePlan}
              </div>
            );
          })()}

          {/* Avatar */}
          <div
            className="w-[3.1vw] h-[3.1vw] rounded-full overflow-hidden ring-2 ring-white shadow-xs flex-shrink-0 flex items-center justify-center transition-transform group-hover:scale-105"
            style={{
              backgroundColor:
                user.picture && user.picture !== "color_only"
                  ? "#ffffff"
                  : getUserAvatarColor(user),
            }}
          >
            {user.picture && user.picture !== "color_only" ? (
              <ProfileAvatarImage picture={user.picture} crop={user.pictureCrop} alt={user.name} />
            ) : (
              <span className="text-[1.15vw] font-bold text-white drop-shadow-sm select-none">
                {(user.name || user.fullName || user.displayName) ? (user.name || user.fullName || user.displayName).trim().charAt(0).toUpperCase() : "U"}
              </span>
            )}
          </div>

          {/* User Details */}
          <div className="flex flex-col min-w-0 pr-[3.5vw]">
            <h3 className="text-[0.88vw] font-bold text-gray-900 truncate leading-snug group-hover:text-indigo-600 transition-colors">
              {user.name || user.fullName || user.displayName || "User"}
            </h3>
            <p className="text-[0.68vw] text-gray-500 font-normal truncate mt-[0.05vw]">
              {user.email}
            </p>
            <span className="text-[0.62vw] text-indigo-600/80 font-medium mt-[0.2vw] flex items-center gap-[0.15vw]">
              <span>Manage profile</span>
              <ChevronRight size="0.6vw" />
            </span>
          </div>
        </div>

        {/* Storage Progress Section */}
        <div
          onClick={() => {
            navigate("/settings/storage");
            onClose();
          }}
          className="bg-gray-50/70 hover:bg-gray-100/80 border border-gray-100 hover:border-gray-200 rounded-[0.85vw] p-[0.75vw] mb-[0.85vw] cursor-pointer transition-colors"
        >
          <div className="flex justify-between items-center mb-[0.35vw]">
            <div className="flex items-center gap-[0.35vw]">
              <Database size="0.75vw" className="text-gray-500" />
              <span className="text-[0.76vw] font-semibold text-gray-800">Book Assets</span>
            </div>
            <span className="text-[0.68vw] font-medium text-gray-500">
              {isLoadingStorage
                ? "Calculating..."
                : `${usedFormatted} / ${totalFormatted}`}
            </span>
          </div>
          <div className="w-full h-[0.35vw] bg-gray-200/70 rounded-full overflow-hidden mb-[0.25vw]">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-[#4c5add] transition-all duration-500 ease-out rounded-full"
              style={{ width: `${barWidth}%` }}
            />
          </div>
          <div className="flex justify-between items-center text-[0.62vw] text-gray-400 font-medium">
            <span>{percentage}% used</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate("/settings/billing");
                onClose();
              }}
              className="text-indigo-600 hover:text-indigo-700 font-semibold cursor-pointer hover:underline"
            >
              Upgrade Storage
            </button>
          </div>
        </div>

        {/* Navigation List */}
        <div className="flex flex-col gap-[0.2vw]">
          {/* My Flipbooks - shown if not already on /my-flipbooks */}
          {!isMyFlipbooksPage && (
            <button
              type="button"
              onClick={() => {
                navigate("/my-flipbooks");
                onClose();
              }}
              className="w-full flex items-center justify-between py-[0.55vw] px-[0.6vw] hover:bg-gray-50/90 rounded-[0.6vw] cursor-pointer transition-colors group text-left"
            >
              <div className="flex items-center gap-[0.65vw]">
                <div className="w-[1.8vw] h-[1.8vw] rounded-[0.45vw] bg-indigo-50 text-indigo-600 flex items-center justify-center transition-colors group-hover:bg-indigo-100">
                  <BookOpen size="0.9vw" />
                </div>
                <span className="text-[0.78vw] font-medium text-gray-700 group-hover:text-gray-900 transition-colors">
                  My Flipbooks
                </span>
              </div>
              <ChevronRight
                size="0.8vw"
                className="text-gray-400 group-hover:text-gray-600 transition-colors"
              />
            </button>
          )}

          {/* Settings */}
          <button
            type="button"
            onClick={() => {
              navigate("/settings/profile");
              onClose();
            }}
            className="w-full flex items-center justify-between py-[0.55vw] px-[0.6vw] hover:bg-gray-50/90 rounded-[0.6vw] cursor-pointer transition-colors group text-left"
          >
            <div className="flex items-center gap-[0.65vw]">
              <div className="w-[1.8vw] h-[1.8vw] rounded-[0.45vw] bg-gray-100 text-gray-600 flex items-center justify-center transition-colors group-hover:bg-gray-200">
                <Settings size="0.9vw" />
              </div>
              <span className="text-[0.78vw] font-medium text-gray-700 group-hover:text-gray-900 transition-colors">
                Settings
              </span>
            </div>
            <ChevronRight
              size="0.8vw"
              className="text-gray-400 group-hover:text-gray-600 transition-colors"
            />
          </button>
        </div>

        {/* Divider */}
        <div className="h-[1px] bg-gray-100 my-[0.4vw]" />

        {/* Log Out Button */}
        <button
          type="button"
          onClick={handleLogout}
          className="w-full py-[0.5vw] px-[0.6vw] rounded-[0.6vw] text-red-600 hover:bg-red-50/70 text-[0.78vw] font-medium flex items-center justify-between transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-[0.65vw]">
            <div className="w-[1.8vw] h-[1.8vw] rounded-[0.45vw] bg-red-50 text-red-500 flex items-center justify-center transition-colors group-hover:bg-red-100">
              <LogOut size="0.85vw" />
            </div>
            <span>Log Out</span>
          </div>
          <ChevronRight size="0.8vw" className="text-red-300 group-hover:text-red-500 transition-colors" />
        </button>
      </div>
    </>
  );
}
