import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { ShieldCheck, X, Loader2, CheckCircle2, CreditCard, Smartphone, Landmark } from 'lucide-react';
import Footer from './Footer';
import InvoiceModal from './InvoiceModal';
import PricingHero from './Pricing/PricingHero';
import PricingCards from './Pricing/PricingCards';
import PricingComparisonTable from './Pricing/PricingComparisonTable';
import PricingFAQ from './Pricing/PricingFAQ';
import { paymentApi } from '../api/paymentApi';
import { useAuth } from '../context/AuthContext';
import { startRazorpayPlanCheckout, syncLocalStorageQuota } from '../utils/razorpayCheckout';

// "Preview Sample Invoice" button in the trust-badge row — hidden for now, flip to true to show it
const SHOW_SAMPLE_INVOICE = false;

const formatInr = (val) => Number(val || 0).toLocaleString('en-IN');

const Pricing = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();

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

  // Sandbox Checkout Modal state (used cleanly until live Razorpay kit is attached)
  const [sandboxOrder, setSandboxOrder] = useState(null);
  const [sandboxMethod, setSandboxMethod] = useState('UPI (Sandbox)');
  const [isCompletingSandbox, setIsCompletingSandbox] = useState(false);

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
      onSandboxCheckout: (orderData) => {
        setIsProcessingPlanId(null);
        setSandboxMethod('UPI (Sandbox)');
        setSandboxOrder(orderData);
      },
      onAuthRequired: () => {
        setIsProcessingPlanId(null);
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

  const handleConfirmSandboxPurchase = async () => {
    if (!sandboxOrder) return;
    setIsCompletingSandbox(true);
    try {
      const { data } = await paymentApi.verifySandboxPayment({
        orderId: sandboxOrder.order?.id,
        transactionId: sandboxOrder.transactionId,
        paymentMethod: sandboxMethod
      });

      await syncLocalStorageQuota(data?.subscription);
      const activatedPlanId = data?.subscription?.planId || sandboxOrder.plan?.planId;
      setCurrentPlanId(activatedPlanId);
      setSandboxOrder(null);
      setStatusBanner({
        type: 'success',
        title: `${sandboxOrder.plan?.name || 'Plan'} Purchased & Activated!`,
        message:
          data?.message ||
          `Subscription is live in MongoDB with updated storage quota (${sandboxOrder.plan?.storageFormatted || 'upgraded'}).`,
        showManageActions: true
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        title: 'Purchase Failed',
        message: err?.response?.data?.message || err.message || 'Unable to verify sandbox purchase.'
      });
      setSandboxOrder(null);
    } finally {
      setIsCompletingSandbox(false);
    }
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
                  onClick={() => navigate('/')}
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
      <PricingFAQ />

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

      {/* SANDBOX CHECKOUT MODAL (when Razorpay keys are not attached yet) */}
      {sandboxOrder && (
        <div className="fixed inset-0 z-[1000] bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-md overflow-hidden">
            {/* Header */}
            <div className="bg-[#1e2229] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#ec5137] flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold">FlipiBook Checkout</h3>
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
                      Sandbox Test
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">Order {sandboxOrder.order?.id}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isCompletingSandbox}
                onClick={() => setSandboxOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Plan & Breakdown */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-900 text-sm">
                    {sandboxOrder.plan?.name} Plan ({sandboxOrder.billingCycle === 'yearly' ? 'Annual' : 'Monthly'})
                  </span>
                  <span className="font-mono font-semibold text-slate-800">
                    ₹{formatInr(sandboxOrder.pricingBreakdown?.subtotalAmount)}
                  </span>
                </div>
                {sandboxOrder.pricingBreakdown?.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Annual Prepay Savings</span>
                    <span className="font-mono">-₹{formatInr(sandboxOrder.pricingBreakdown.discountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-500">
                  <span>GST ({sandboxOrder.pricingBreakdown?.gstRate || 18}%)</span>
                  <span className="font-mono">₹{formatInr(sandboxOrder.pricingBreakdown?.gstAmount)}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                  <span className="font-bold text-slate-900 text-sm">Total Payable</span>
                  <span className="font-mono font-bold text-lg text-[#ec5137]">
                    ₹{formatInr(sandboxOrder.pricingBreakdown?.amountINR || sandboxOrder.plan?.amount)} INR
                  </span>
                </div>
              </div>

              {/* Payment Method Selector */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-gray-700">Select Test Payment Method</p>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'UPI (Sandbox)', label: 'UPI', IconComp: Smartphone },
                    { id: 'Card (Sandbox)', label: 'Card', IconComp: CreditCard },
                    { id: 'NetBanking (Sandbox)', label: 'NetBanking', IconComp: Landmark }
                  ].map(({ id: methodId, label, IconComp }) => {
                    const active = sandboxMethod === methodId;
                    return (
                      <button
                        key={methodId}
                        type="button"
                        onClick={() => setSandboxMethod(methodId)}
                        className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-lg border text-xs font-medium transition-all cursor-pointer ${active
                          ? 'bg-[#fff5f3] border-[#ec5137] text-[#ec5137] ring-1 ring-[#ec5137]/20'
                          : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'
                          }`}
                      >
                        <IconComp className="w-4 h-4" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-[11px] text-gray-500 leading-relaxed">
                This sandbox flow simulates Razorpay verification using full server-side DB order, GST invoice, subscription activation, quota provisioning, and audit logging.
              </p>

              <button
                type="button"
                disabled={isCompletingSandbox}
                onClick={handleConfirmSandboxPurchase}
                className="w-full py-2.5 px-4 rounded-xl bg-[#ec5137] hover:bg-[#d94229] text-white font-semibold text-sm shadow-md shadow-[#ec5137]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
              >
                {isCompletingSandbox ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Activating Plan...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Complete Test Purchase (₹{formatInr(sandboxOrder.pricingBreakdown?.amountINR || sandboxOrder.plan?.amount)})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Pricing;
