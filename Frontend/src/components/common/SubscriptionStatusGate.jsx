import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { AlertTriangle, ShieldAlert, Clock, ArrowRight, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { useEntitlements, HOLD_PLAN_RESTRICTIONS } from '../../store/hooks';
import { setBlockedFromGatewayError } from '../../store/slices/subscriptionSlice';
import { paymentApi } from '../../api/paymentApi';
import { syncLocalStorageQuota } from '../../utils/razorpayCheckout';
import PremiumUpgradeModal from './PremiumUpgradeModal';

const SKIP_BANNER_PATHS = ['/pricing', '/share', '/preview'];
const FOCUS_REFETCH_THROTTLE_MS = 5000;
const LIVE_POLL_INTERVAL_MS = 300000; // 5-minute safety poll (SSE + focus + BroadcastChannel handle live updates)
const SYNC_CHANNEL_NAME = 'flipibook_subscription_sync';

export default function SubscriptionStatusGate() {
  const { isAuthenticated, logout } = useAuth();
  const entitlements = useEntitlements();
  const dispatch = useDispatch();
  const location = useLocation();
  const navigate = useNavigate();

  const {
    isLoaded,
    isLoading,
    planName,
    subscriptionStatus,
    isExpired,
    isBlocked,
    isAccountBlocked,
    isExpiringSoon,
    expiredMessage,
    lastFetchedAt,
    refreshEntitlements,
  } = entitlements;

  const [blockingModal, setBlockingModal] = useState(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [isSwitchingFree, setIsSwitchingFree] = useState(false);

  const loadSubscriptionState = useCallback(() => {
    if (!isAuthenticated) {
      setBlockingModal(null);
      return;
    }
    refreshEntitlements();
  }, [isAuthenticated, refreshEntitlements]);

  // Initial load on auth confirmation
  useEffect(() => {
    if (isAuthenticated && !isLoaded && !isLoading) {
      loadSubscriptionState();
    } else if (!isAuthenticated) {
      setBlockingModal(null);
    }
  }, [isAuthenticated, isLoaded, isLoading, loadSubscriptionState]);

  // Open account-blocked modal automatically if backend flags account suspended
  useEffect(() => {
    if (isAuthenticated && isLoaded && isAccountBlocked) {
      setBlockingModal({
        code: 'ACCOUNT_BLOCKED',
        isAccountBlocked: true,
        isUpgradeOnly: false,
        planName,
        title: 'Account Suspended or Blocked',
        message:
          expiredMessage ||
          'Your FlipiBook account has been suspended by an administrator. Please contact support for assistance.',
      });
    } else if (isAuthenticated && isLoaded && !isBlocked && !isExpired && !isAccountBlocked) {
      setBlockingModal((prev) => (prev?.isUpgradeOnly ? prev : null));
    }
  }, [isAuthenticated, isLoaded, isAccountBlocked, isBlocked, isExpired, planName, expiredMessage]);

  // Live sync: tab focus, network reconnect, periodic polling, exact expiry timer & cross-tab BroadcastChannel
  useEffect(() => {
    if (!isAuthenticated) return undefined;

    const triggerThrottledRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      const age = Date.now() - Number(lastFetchedAt || 0);
      if (age > FOCUS_REFETCH_THROTTLE_MS) {
        refreshEntitlements();
      }
    };

    const handleVisibilityChange = () => triggerThrottledRefresh();
    const handleFocus = () => triggerThrottledRefresh();
    const handleOnline = () => refreshEntitlements();

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    const pollId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshEntitlements();
      }
    }, LIVE_POLL_INTERVAL_MS);

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
        bc.onmessage = (ev) => {
          if (ev?.data?.type === 'ENTITLEMENTS_UPDATED') {
            refreshEntitlements();
          }
        };
      }
    } catch (_) {}

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      clearInterval(pollId);
      if (bc) bc.close();
    };
  }, [isAuthenticated, lastFetchedAt, refreshEntitlements]);

  // Exact-time expiry wakeup if subscription endDate is within the next hour
  useEffect(() => {
    const endDate = entitlements?.endDate ? new Date(entitlements.endDate).getTime() : null;
    if (!isAuthenticated || !endDate || isExpired) return undefined;
    const msLeft = endDate - Date.now();
    if (msLeft <= 0 || msLeft > 3600000) return undefined;
    const timer = setTimeout(() => {
      refreshEntitlements();
    }, msLeft + 500);
    return () => clearTimeout(timer);
  }, [isAuthenticated, entitlements?.endDate, isExpired, refreshEntitlements]);

  // Listen for purchase / plan-change / upgrade-prompt events anywhere in the app
  useEffect(() => {
    const handleSubUpdated = () => {
      setBannerDismissed(false);
      setBlockingModal(null);
      refreshEntitlements();
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel(SYNC_CHANNEL_NAME);
          bc.postMessage({ type: 'ENTITLEMENTS_UPDATED' });
          bc.close();
        }
      } catch (_) {}
    };
    const handleUpgradePrompt = (e) => {
      const detail = e?.detail || {};
      setBlockingModal({
        code: 'FEATURE_LOCKED',
        isAccountBlocked: false,
        isUpgradeOnly: true,
        requiredPlan: detail.requiredPlan || 'Silver',
        planName,
        title: detail.title || `${detail.requiredPlan || 'Paid'} Plan Feature`,
        message:
          detail.message ||
          `${detail.featureLabel || 'This feature'} requires the ${detail.requiredPlan || 'Silver'} plan or higher.`,
      });
    };

    window.addEventListener('subscription-updated', handleSubUpdated);
    window.addEventListener('entitlement-upgrade-prompt', handleUpgradePrompt);
    return () => {
      window.removeEventListener('subscription-updated', handleSubUpdated);
      window.removeEventListener('entitlement-upgrade-prompt', handleUpgradePrompt);
    };
  }, [refreshEntitlements, planName]);

  // Global Axios 403 interceptor for PLAN_EXPIRED / FEATURE_LOCKED / FLIPBOOK_LIMIT_REACHED / ACCOUNT_BLOCKED
  useEffect(() => {
    const interceptorId = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        const status = error?.response?.status;
        const data = error?.response?.data;
        const code = data?.code;

        if (
          !HOLD_PLAN_RESTRICTIONS &&
          status === 403 &&
          ['PLAN_EXPIRED', 'SUBSCRIPTION_BLOCKED', 'ACCOUNT_BLOCKED'].includes(code)
        ) {
          const isAccBlocked = code === 'ACCOUNT_BLOCKED';
          dispatch(setBlockedFromGatewayError(data));
          setBlockingModal({
            code,
            isAccountBlocked: isAccBlocked,
            isUpgradeOnly: false,
            planName: data?.planName || planName || 'Paid',
            endDate: data?.endDate || null,
            title: isAccBlocked
              ? 'Account Suspended or Blocked'
              : data?.expired
              ? `${data?.planName || 'Your'} Plan Has Expired`
              : 'Subscription Inactive',
            message:
              data?.message ||
              (isAccBlocked
                ? 'Your account has been suspended. Please contact support.'
                : 'Your subscription has expired. Please renew your plan or switch to Bronze (Free) to continue editing and publishing.'),
          });
          refreshEntitlements();
        } else if (
          !HOLD_PLAN_RESTRICTIONS &&
          status === 403 &&
          ['FEATURE_LOCKED', 'FLIPBOOK_LIMIT_REACHED'].includes(code)
        ) {
          setBlockingModal({
            code,
            isAccountBlocked: false,
            isUpgradeOnly: true,
            requiredPlan: data?.requiredPlan || 'Silver',
            planName: data?.currentPlan || planName || 'Bronze',
            title:
              code === 'FLIPBOOK_LIMIT_REACHED'
                ? 'Flipbook Limit Reached'
                : `${data?.requiredPlan || 'Paid'} Plan Feature`,
            message:
              data?.message ||
              'Upgrade your FlipiBook plan to unlock this feature and higher limits.',
          });
        }
        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.response.eject(interceptorId);
    };
  }, [dispatch, refreshEntitlements, planName]);

  const handleSwitchToFree = async () => {
    setIsSwitchingFree(true);
    try {
      const res = await paymentApi.subscribeFreePlan();
      await syncLocalStorageQuota(res?.data?.subscription);
      setBlockingModal(null);
      setBannerDismissed(true);
      await refreshEntitlements();
      toast.success('Switched to Free plan. Existing books and files are preserved; paid features and excess slots are locked until upgrade.');
    } catch (_) {
      navigate('/pricing');
    } finally {
      setIsSwitchingFree(false);
    }
  };

  const shouldHideTopBanner =
    bannerDismissed ||
    !isAuthenticated ||
    !isLoaded ||
    SKIP_BANNER_PATHS.some((prefix) => location.pathname.startsWith(prefix));

  const showExpiredBanner =
    !HOLD_PLAN_RESTRICTIONS &&
    !shouldHideTopBanner &&
    (isExpired || ['expired', 'canceled', 'past_due'].includes(subscriptionStatus)) &&
    !isAccountBlocked;

  const showExpiringSoonBanner =
    !HOLD_PLAN_RESTRICTIONS && !shouldHideTopBanner && !showExpiredBanner && isExpiringSoon;

  if (HOLD_PLAN_RESTRICTIONS && !blockingModal) {
    return null;
  }

  return (
    <>
      {/* 1. Persistent Top Expiration / Expiring-Soon Banner */}
      {showExpiredBanner && (
        <div className="w-full bg-red-600 text-white px-4 py-2.5 shadow-sm z-[900] relative">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 text-red-100" />
              <span className="font-medium">
                {expiredMessage ||
                  `Your ${planName} plan has expired. Renew your plan or switch to Bronze (Free) to unlock editing & publishing.`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/pricing')}
                className="px-3 py-1 rounded-md bg-white text-red-700 font-semibold hover:bg-red-50 transition cursor-pointer inline-flex items-center gap-1"
              >
                <span>Renew Plan</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={isSwitchingFree}
                onClick={handleSwitchToFree}
                className="px-3 py-1 rounded-md bg-red-700 hover:bg-red-800 border border-red-400/50 text-white font-medium transition cursor-pointer"
              >
                {isSwitchingFree ? 'Switching...' : 'Use Bronze (Free)'}
              </button>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                className="p-1 text-red-200 hover:text-white cursor-pointer"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {showExpiringSoonBanner && (
        <div className="w-full bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 z-[900] relative">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0 text-amber-600" />
              <span className="font-medium">{expiredMessage}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('/pricing')}
                className="px-3 py-1 rounded-md bg-[#ec5137] hover:bg-[#d94229] text-white font-semibold transition cursor-pointer"
              >
                Renew Early
              </button>
              <button
                type="button"
                onClick={() => setBannerDismissed(true)}
                className="p-1 text-amber-600 hover:text-amber-900 cursor-pointer"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Premium Feature Upgrade Modal */}
      <PremiumUpgradeModal
        isOpen={Boolean(blockingModal && blockingModal.isUpgradeOnly)}
        onClose={() => setBlockingModal(null)}
        title={blockingModal?.title}
        message={blockingModal?.message}
        requiredPlan={blockingModal?.requiredPlan}
        onUpgrade={() => {
          setBlockingModal(null);
          navigate('/pricing');
        }}
      />

      {/* 3. Account Blocked / Plan Expired Modal */}
      {blockingModal && !blockingModal.isUpgradeOnly && (
        <div className="fixed inset-0 z-[1100] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div
              className={`px-5 py-4 flex items-center justify-between text-white ${
                blockingModal.isAccountBlocked ? 'bg-slate-900' : 'bg-[#ec5137]'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {blockingModal.isAccountBlocked ? (
                  <ShieldAlert className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
                <h3 className="text-base font-bold">{blockingModal.title}</h3>
              </div>
              {!blockingModal.isAccountBlocked && (
                <button
                  type="button"
                  onClick={() => setBlockingModal(null)}
                  className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="p-5 space-y-4">
              <p className="text-sm text-gray-700 leading-relaxed">{blockingModal.message}</p>

              {blockingModal.endDate && !blockingModal.isAccountBlocked && !blockingModal.isUpgradeOnly && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800">
                  <strong>Expired On:</strong>{' '}
                  {new Date(blockingModal.endDate).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </div>
              )}

              <div className="flex flex-col gap-2.5 pt-1">
                {blockingModal.isAccountBlocked ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setBlockingModal(null);
                        navigate('/settings/support');
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#ec5137] hover:bg-[#d94229] text-white font-semibold text-sm cursor-pointer"
                    >
                      Contact Support
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setBlockingModal(null);
                        await logout?.();
                        navigate('/');
                      }}
                      className="w-full py-2.5 px-4 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 font-medium text-sm cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </>
                ) : blockingModal.isUpgradeOnly ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setBlockingModal(null);
                        navigate('/pricing');
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#ec5137] hover:bg-[#d94229] text-white font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>View Upgrade Plans</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setBlockingModal(null)}
                      className="w-full py-2.5 px-4 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-700 font-medium text-sm cursor-pointer"
                    >
                      Maybe Later
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setBlockingModal(null);
                        navigate('/pricing');
                      }}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#ec5137] hover:bg-[#d94229] text-white font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Renew or Upgrade Plan</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isSwitchingFree}
                      onClick={handleSwitchToFree}
                      className="w-full py-2.5 px-4 rounded-xl border border-gray-300 hover:bg-gray-50 text-gray-800 font-medium text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {isSwitchingFree && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>Downgrade to Bronze (Free)</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
