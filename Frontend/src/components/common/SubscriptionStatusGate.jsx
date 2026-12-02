import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, ShieldAlert, Clock, ArrowRight, X, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { paymentApi } from '../../api/paymentApi';
import { syncLocalStorageQuota } from '../../utils/razorpayCheckout';

const SKIP_BANNER_PATHS = ['/pricing', '/share', '/preview'];

export default function SubscriptionStatusGate() {
  const { isAuthenticated, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [subscription, setSubscription] = useState(null);
  const [blockingModal, setBlockingModal] = useState(null); // { code, title, message, planName, isAccountBlocked }
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [isSwitchingFree, setIsSwitchingFree] = useState(false);

  const loadSubscriptionState = useCallback(async () => {
    if (!isAuthenticated) {
      setSubscription(null);
      setBlockingModal(null);
      return;
    }

    try {
      const res = await paymentApi.getMySubscription();
      if (res?.data?.success && res.data.subscription) {
        const sub = res.data.subscription;
        setSubscription(sub);

        if (sub.isAccountBlocked) {
          setBlockingModal({
            code: 'ACCOUNT_BLOCKED',
            isAccountBlocked: true,
            planName: sub.planName,
            title: 'Account Suspended or Blocked',
            message:
              sub.expiredMessage ||
              'Your FlipiBook account has been suspended by an administrator. Please contact support for assistance.'
          });
        } else if (!sub.isExpired && sub.status === 'active') {
          setBlockingModal(null);
        }
      }
    } catch (_) {
      // Non-blocking fallback if payment service is restarting
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadSubscriptionState();
  }, [loadSubscriptionState]);

  // Listen for purchase/plan-change completion events anywhere in the app
  useEffect(() => {
    const handleSubUpdated = () => {
      setBannerDismissed(false);
      setBlockingModal(null);
      loadSubscriptionState();
    };
    window.addEventListener('subscription-updated', handleSubUpdated);
    return () => window.removeEventListener('subscription-updated', handleSubUpdated);
  }, [loadSubscriptionState]);

  // Global Axios 403 interceptor for PLAN_EXPIRED / SUBSCRIPTION_BLOCKED / ACCOUNT_BLOCKED
  useEffect(() => {
    const interceptorId = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        const status = error?.response?.status;
        const data = error?.response?.data;
        const code = data?.code;

        if (
          status === 403 &&
          ['PLAN_EXPIRED', 'SUBSCRIPTION_BLOCKED', 'ACCOUNT_BLOCKED'].includes(code)
        ) {
          const isAccBlocked = code === 'ACCOUNT_BLOCKED';
          setBlockingModal({
            code,
            isAccountBlocked: isAccBlocked,
            planName: data?.planName || subscription?.planName || 'Paid',
            endDate: data?.endDate || subscription?.endDate || null,
            title: isAccBlocked
              ? 'Account Suspended or Blocked'
              : data?.expired
              ? `${data?.planName || 'Your'} Plan Has Expired`
              : 'Subscription Inactive',
            message:
              data?.message ||
              (isAccBlocked
                ? 'Your account has been suspended. Please contact support.'
                : 'Your subscription has expired. Please renew your plan or switch to Bronze (Free) to continue editing and publishing.')
          });
          loadSubscriptionState();
        }
        return Promise.reject(error);
      }
    );

    return () => {
      axios.interceptors.response.eject(interceptorId);
    };
  }, [loadSubscriptionState, subscription]);

  const handleSwitchToFree = async () => {
    setIsSwitchingFree(true);
    try {
      const res = await paymentApi.subscribeFreePlan('free');
      await syncLocalStorageQuota(res?.data?.subscription);
      setBlockingModal(null);
      setBannerDismissed(true);
      await loadSubscriptionState();
    } catch (_) {
      navigate('/pricing');
    } finally {
      setIsSwitchingFree(false);
    }
  };

  const shouldHideTopBanner =
    bannerDismissed ||
    !isAuthenticated ||
    !subscription ||
    SKIP_BANNER_PATHS.some((prefix) => location.pathname.startsWith(prefix));

  const showExpiredBanner =
    !shouldHideTopBanner &&
    (subscription?.isExpired || ['expired', 'canceled', 'past_due'].includes(subscription?.status)) &&
    !subscription?.isAccountBlocked;

  const showExpiringSoonBanner =
    !shouldHideTopBanner && !showExpiredBanner && subscription?.isExpiringSoon;

  return (
    <>
      {/* 1. Persistent Top Expiration / Expiring-Soon Banner */}
      {showExpiredBanner && (
        <div className="w-full bg-red-600 text-white px-4 py-2.5 shadow-sm z-[900] relative">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 text-red-100" />
              <span className="font-medium">
                {subscription.expiredMessage ||
                  `Your ${subscription.planName} plan has expired. Renew your plan or switch to Bronze (Free) to unlock editing & publishing.`}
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
              <span className="font-medium">{subscription.expiredMessage}</span>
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

      {/* 2. Blocking Modal when API rejects action (PLAN_EXPIRED / ACCOUNT_BLOCKED) */}
      {blockingModal && (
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

              {blockingModal.endDate && !blockingModal.isAccountBlocked && (
                <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-800">
                  <strong>Expired On:</strong>{' '}
                  {new Date(blockingModal.endDate).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric'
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
