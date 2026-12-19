import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import Footer from './Footer';
import InvoiceModal from './InvoiceModal';
import PricingHero from './Pricing/PricingHero';
import PricingCards from './Pricing/PricingCards';
import PricingComparisonTable from './Pricing/PricingComparisonTable';
import PricingFAQ from './Pricing/PricingFAQ';
import { paymentApi } from '../api/paymentApi';
import { useAuth } from '../store/hooks';
import { startRazorpayPlanCheckout } from '../utils/razorpayCheckout';

// "Preview Sample Invoice" button in the trust-badge row — hidden for now, flip to true to show it
const SHOW_SAMPLE_INVOICE = false;

const formatInr = (val) => Number(val || 0).toLocaleString('en-IN');

const Pricing = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated, openAuthModal } = useAuth();

  const [billingCycle, setBillingCycle] = useState('monthly'); // 'monthly' | 'annual'
  const isAnnual = billingCycle === 'annual';

  // Plans & comparison matrix fetched from MongoDB (/api/payment/plans)
  const [plans, setPlans] = useState([]);
  const [comparisonSections, setComparisonSections] = useState([]);
  const [maxAnnualSavings, setMaxAnnualSavings] = useState(1988);
  const [isLoadingPlans, setIsLoadingPlans] = useState(true);
  const [plansError, setPlansError] = useState('');

  // Razorpay / Sandbox checkout state
  const [checkoutConfig, setCheckoutConfig] = useState(null);
  const [currentPlanId, setCurrentPlanId] = useState(null);
  const [isProcessingPlanId, setIsProcessingPlanId] = useState(null);
  const [statusBanner, setStatusBanner] = useState(null);

  // Active highlighted column (opaque planId loaded dynamically from MongoDB)
  const [selectedCol, setSelectedCol] = useState(null);

  // Invoice modal state
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [invoicePlan, setInvoicePlan] = useState(null);

  const fetchPlansData = useCallback(async () => {
    setIsLoadingPlans(true);
    setPlansError('');
    try {
      const [plansRes, configRes] = await Promise.allSettled([
        paymentApi.getPlans(),
        paymentApi.getCheckoutConfig()
      ]);

      if (plansRes.status === 'fulfilled' && plansRes.value?.data?.success) {
        const data = plansRes.value.data;
        const dbPlans = data.plans || [];
        setPlans(dbPlans);
        setComparisonSections(data.comparisonSections || []);
        if (typeof data.maxAnnualSavings === 'number' && data.maxAnnualSavings > 0) {
          setMaxAnnualSavings(data.maxAnnualSavings);
        }
        const popularPlan = dbPlans.find((p) => p.isPopular) || dbPlans[0];
        if (popularPlan) {
          setSelectedCol((prev) =>
            dbPlans.some((p) => p.planId === prev) ? prev : popularPlan.planId
          );
        }
      } else {
        setPlansError('Unable to load subscription plans from the database.');
      }

      if (configRes.status === 'fulfilled' && configRes.value?.data?.success) {
        setCheckoutConfig(configRes.value.data);
      }
    } catch (err) {
      console.error('[Pricing] Error loading plans:', err);
      setPlansError('Unable to load subscription plans. Please try again.');
    } finally {
      setIsLoadingPlans(false);
    }
  }, []);

  useEffect(() => {
    const handleLiveSync = (e) => {
      const resource = e?.detail?.resource;
      if (resource === 'plan' || resource === 'focus') {
        fetchPlansData();
      }
    };
    window.addEventListener('flipibook:sync', handleLiveSync);
    return () => window.removeEventListener('flipibook:sync', handleLiveSync);
  }, [fetchPlansData]);

  useEffect(() => {
    fetchPlansData();
  }, [fetchPlansData]);

  useEffect(() => {
    if (!isAuthenticated) {
      setCurrentPlanId(null);
      return;
    }

    let cancelled = false;
    paymentApi
      .getMySubscription()
      .then((res) => {
        if (!cancelled && res?.data?.success && res.data.subscription?.planId) {
          setCurrentPlanId(res.data.subscription.planId);
        }
      })
      .catch(() => { });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const openInvoiceForPlan = (planKey) => {
    setInvoicePlan(planKey);
    setIsInvoiceOpen(true);
  };

  const handleSelectPlanCheckout = async (plan) => {
    if (!plan) return;
    setStatusBanner(null);

    const isFree = Number(plan.price) === 0 || plan.billingCycle === 'free';
    const cycle = isAnnual ? 'yearly' : 'monthly';

    if (!isAuthenticated) {
      if (!isFree) {
        try {
          sessionStorage.setItem(
            'flipibook_pending_payment_selection',
            JSON.stringify({ plan, plans, billingCycle: cycle })
          );
        } catch (_) {}
      }
      openAuthModal(
        'signin',
        isFree ? '/pricing' : `/payment?planId=${encodeURIComponent(plan.planId)}&cycle=${cycle}`
      );
      return;
    }

    if (!isFree) {
      try {
        sessionStorage.setItem(
          'flipibook_pending_payment_selection',
          JSON.stringify({ plan, plans, billingCycle: cycle })
        );
      } catch (_) {}
      navigate(`/payment?planId=${encodeURIComponent(plan.planId)}&cycle=${cycle}`, {
        state: { plan, plans, billingCycle: cycle }
      });
      return;
    }

    setIsProcessingPlanId(plan.planId);

    await startRazorpayPlanCheckout({
      plan,
      billingCycle: isAnnual ? 'yearly' : 'monthly',
      user,
      onSuccess: (result) => {
        setIsProcessingPlanId(null);
        const activatedPlanId = result?.subscription?.planId || plan.planId;
        setCurrentPlanId(activatedPlanId);
        setStatusBanner({
          type: 'success',
          title: `${plan.name} Plan Activated`,
          message:
            result?.message ||
            `Your ${plan.name} subscription is now active${result?.transaction?.invoiceNumber ? ` (Invoice ${result.transaction.invoiceNumber})` : ''}.`,
          showManageActions: true
        });
      },
      onAuthRequired: () => {
        setIsProcessingPlanId(null);
        openAuthModal('signin', '/pricing');
        setStatusBanner({
          type: 'info',
          title: 'Sign in to Continue Checkout',
          message: `Please sign in to your FlipiBook account to purchase the ${plan.name} plan.`,
          showLoginAction: true
        });
      },
      onNotConfigured: (payload) => {
        setIsProcessingPlanId(null);
        setStatusBanner({
          type: 'info',
          title: 'Razorpay Checkout Prepared (Awaiting Merchant Keys)',
          message:
            payload?.message ||
            'Razorpay credentials are not configured yet. Checkout will launch automatically once RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are added.',
          orderPreview: payload?.orderPreview || null
        });
      },
      onDismiss: () => {
        setIsProcessingPlanId(null);
      },
      onError: (message) => {
        setIsProcessingPlanId(null);
        setStatusBanner({
          type: 'error',
          title: 'Checkout Issue',
          message
        });
      }
    });
  };

  return (
    <div className="min-h-full overflow-x-clip bg-white text-gray-800 font-sans selection:bg-[#ec5137] selection:text-white w-full">
      {/* 1. HERO SECTION */}
      <PricingHero
        setBillingCycle={setBillingCycle}
        isAnnual={isAnnual}
        openInvoiceForPlan={openInvoiceForPlan}
        showSampleInvoice={SHOW_SAMPLE_INVOICE}
        maxAnnualSavings={maxAnnualSavings}
      />

      {/* Checkout / DB Status Banner */}
      {statusBanner && (
        <div className="max-w-[90vw] mx-auto px-[3vw] mb-[0.8vw]">
          <div
            className={`rounded-[0.7vw] border px-[1.2vw] py-[0.85vw] flex flex-wrap items-center justify-between gap-[1vw] shadow-xs ${statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : statusBanner.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-[#fffaf8] border-[#fcd5ce] text-gray-800'
              }`}
          >
            <div className="flex items-start gap-[0.65vw]">
              <Icon
                icon={
                  statusBanner.type === 'success'
                    ? 'solar:check-circle-bold'
                    : statusBanner.type === 'error'
                      ? 'solar:danger-circle-bold'
                      : 'solar:shield-keyhole-bold'
                }
                className={`w-[1.25vw] h-[1.25vw] shrink-0 mt-[0.1vw] ${statusBanner.type === 'success'
                  ? 'text-emerald-600'
                  : statusBanner.type === 'error'
                    ? 'text-red-600'
                    : 'text-[#ec5137]'
                  }`}
              />
              <div>
                <p className="text-[0.85vw] font-semibold">{statusBanner.title}</p>
                <p className="text-[0.75vw] opacity-85">{statusBanner.message}</p>
                {statusBanner.orderPreview && (
                  <p className="text-[0.72vw] font-mono mt-[0.25vw] text-gray-700">
                    Order Preview: {statusBanner.orderPreview.planName} ({statusBanner.orderPreview.billingCycle}) — ₹
                    {formatInr(statusBanner.orderPreview.amount)} ({statusBanner.orderPreview.amountPaise} paise)
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-[0.6vw]">
              {statusBanner.showManageActions && (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/settings/billing')}
                    className="px-[0.9vw] py-[0.4vw] rounded-[0.45vw] bg-emerald-600 hover:bg-emerald-700 text-white text-[0.75vw] font-semibold cursor-pointer transition-colors"
                  >
                    Manage Subscription &amp; Invoices
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/my-flipbooks')}
                    className="px-[0.9vw] py-[0.4vw] rounded-[0.45vw] border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 text-[0.75vw] font-semibold cursor-pointer transition-colors"
                  >
                    Go to My Flipbooks
                  </button>
                </>
              )}
              {statusBanner.showLoginAction && (
                <button
                  type="button"
                  onClick={() => openAuthModal('signin', '/pricing')}
                  className="px-[0.9vw] py-[0.4vw] rounded-[0.45vw] bg-[#ec5137] hover:bg-[#d94229] text-white text-[0.75vw] font-semibold cursor-pointer transition-colors"
                >
                  Sign In
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="text-[0.75vw] text-gray-500 hover:text-gray-800 font-medium px-[0.5vw] py-[0.25vw] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Database Load Error State */}
      {plansError && (
        <div className="max-w-[90vw] mx-auto px-[3vw] mb-[1vw]">
          <div className="rounded-[0.7vw] border border-red-200 bg-red-50 px-[1.2vw] py-[0.9vw] flex items-center justify-between text-red-800 text-[0.8vw]">
            <span>{plansError}</span>
            <button
              type="button"
              onClick={fetchPlansData}
              className="px-[0.85vw] py-[0.35vw] rounded-[0.45vw] bg-red-600 hover:bg-red-700 text-white font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {/* 2. PRICING CARDS SECTION (DB Driven) */}
      <PricingCards
        plans={plans}
        isLoading={isLoadingPlans}
        selectedCol={selectedCol}
        setSelectedCol={setSelectedCol}
        isAnnual={isAnnual}
        currentPlanId={currentPlanId}
        isProcessingPlanId={isProcessingPlanId}
        onSelectPlan={handleSelectPlanCheckout}
      />

      {checkoutConfig?.mode === 'sandbox' && (
        <p className="text-center text-[0.72vw] text-gray-400 -mt-[0.5vw] mb-[0.5vw]">
          Sandbox Checkout Mode Active (switches automatically to Live Razorpay once merchant API keys are configured)
        </p>
      )}

      {/* 3. FEATURE COMPARISON TABLE (DB Driven) */}
      <PricingComparisonTable
        plans={plans}
        comparisonSections={comparisonSections}
        isLoading={isLoadingPlans}
        selectedCol={selectedCol}
        setSelectedCol={setSelectedCol}
        isAnnual={isAnnual}
      />

      {/* 4. FREQUENTLY ASKED QUESTIONS SECTION */}
      <PricingFAQ plans={plans} />

      {/* 5. FOOTER */}
      <Footer />

      {/* INVOICE MODAL POPUP */}
      <InvoiceModal
        isOpen={isInvoiceOpen}
        onClose={() => setIsInvoiceOpen(false)}
        defaultPlan={invoicePlan}
        isAnnual={isAnnual}
        plans={plans}
      />
    </div>
  );
};

export default Pricing;
