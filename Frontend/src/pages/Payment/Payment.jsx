import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { paymentApi } from '../../api/paymentApi';
import { useAuth } from '../../context/AuthContext';
import { startRazorpayPlanCheckout, syncLocalStorageQuota } from '../../utils/razorpayCheckout';
import PaymentMethodSelector from './PaymentMethodSelector';
import AddressDetailsForm from './AddressDetailsForm';
import OrderSummarySidebar from './OrderSummarySidebar';
import PaymentSuccessView from './PaymentSuccessView';

const STORAGE_KEY = 'flipibook_pending_payment_selection';

const Payment = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { user, isAuthenticated, openAuthModal } = useAuth();

  const initialSelection = useMemo(() => {
    if (location.state?.plan) {
      return {
        plan: location.state.plan,
        plans: location.state.plans || [],
        billingCycle: location.state.billingCycle || 'monthly'
      };
    }
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return {
      plan: null,
      plans: [],
      billingCycle: searchParams.get('cycle') === 'yearly' ? 'yearly' : 'monthly'
    };
  }, [location.state, searchParams]);

  const [plans, setPlans] = useState(initialSelection.plans || []);
  const [selectedPlan, setSelectedPlan] = useState(initialSelection.plan || null);
  const [billingCycle, setBillingCycle] = useState(
    initialSelection.billingCycle === 'yearly' ? 'yearly' : 'monthly'
  );
  const [isLoadingPlan, setIsLoadingPlan] = useState(!initialSelection.plan);

  // Payment method state
  const [paymentMethod, setPaymentMethod] = useState('upi'); // 'upi' | 'card' | 'netbanking'
  const [upiMode, setUpiMode] = useState('qr'); // 'qr' | 'id'
  const [upiId, setUpiId] = useState('');
  const [cardDetails, setCardDetails] = useState({
    number: '',
    expiry: '',
    cvv: '',
    holderName: ''
  });
  const [selectedBank, setSelectedBank] = useState('State Bank of India');

  // Billing & Address form state
  const [billingName, setBillingName] = useState(
    user?.fullName || user?.name || user?.username || ''
  );
  const [address, setAddress] = useState({
    country: 'India',
    addressLine1: '',
    addressLine2: '',
    city: '',
    pinCode: '',
    stateName: '',
    businessName: '',
    taxIdType: 'India (IN GST)',
    taxId: ''
  });

  // Checkout execution state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);
  const [paymentSuccessResult, setPaymentSuccessResult] = useState(null);

  useEffect(() => {
    const fallbackName = user?.fullName || user?.name || user?.username || '';
    if (!billingName && fallbackName) {
      setBillingName(fallbackName);
    }
  }, [user, billingName]);

  useEffect(() => {
    if (selectedPlan) {
      try {
        sessionStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ plan: selectedPlan, plans, billingCycle })
        );
      } catch (_) {}
    }
  }, [selectedPlan, plans, billingCycle]);

  useEffect(() => {
    let cancelled = false;
    const queryPlanId = searchParams.get('planId');

    paymentApi
      .getPlans()
      .then((res) => {
        if (cancelled || !res?.data?.success) return;
        const dbPlans = res.data.plans || [];
        setPlans(dbPlans);

        const targetId = queryPlanId || selectedPlan?.planId;
        const matched =
          (targetId && dbPlans.find((p) => p.planId === targetId)) ||
          dbPlans.find((p) => p.isPopular) ||
          dbPlans.find((p) => Number(p.price) > 0) ||
          dbPlans[0];

        if (matched) setSelectedPlan(matched);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingPlan(false);
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  const isAnnual = billingCycle === 'yearly';

  const pricingSummary = useMemo(() => {
    if (!selectedPlan) return { planPrice: 0, gstAmount: 0, totalPayable: 0 };
    const pricing = selectedPlan.pricing || {};
    const monthlyPrice = Number(pricing.monthlyPrice ?? selectedPlan.price ?? 0);
    const annualTotalPrice = Number(pricing.annualTotalPrice ?? monthlyPrice * 12);
    const planPrice = isAnnual ? annualTotalPrice : monthlyPrice;
    const gstAmount = Math.round(planPrice * 0.18 * 100) / 100;
    const totalPayable = Math.round((planPrice + gstAmount) * 100) / 100;
    return { planPrice, gstAmount, totalPayable };
  }, [selectedPlan, isAnnual]);

  const paidPlans = useMemo(
    () => plans.filter((p) => Number(p.price) > 0 && p.billingCycle !== 'free'),
    [plans]
  );

  const methodLabelForBackend = () => {
    if (paymentMethod === 'upi') {
      return upiMode === 'id' && upiId.trim() ? `UPI (${upiId.trim()})` : 'UPI QR (Sandbox)';
    }
    if (paymentMethod === 'card') {
      const last4 = cardDetails.number.replace(/\D/g, '').slice(-4);
      return last4 ? `Card •••• ${last4} (Sandbox)` : 'Card (Sandbox)';
    }
    return `NetBanking - ${selectedBank} (Sandbox)`;
  };

  const handleSubscribe = async (e) => {
    e.preventDefault();
    if (!selectedPlan) return;

    if (!isAuthenticated) {
      setStatusMessage({
        type: 'info',
        title: 'Sign in required',
        text: 'Please sign in to complete your subscription payment.'
      });
      openAuthModal?.('signin', '/payment');
      return;
    }

    if (paymentMethod === 'upi' && upiMode === 'id' && !upiId.trim()) {
      setStatusMessage({
        type: 'error',
        title: 'Enter UPI ID',
        text: 'Please enter a valid UPI ID (for example, name@upi) or switch to UPI QR Code.'
      });
      return;
    }

    if (paymentMethod === 'card') {
      const digits = cardDetails.number.replace(/\D/g, '');
      if (digits.length < 12 || cardDetails.expiry.length < 7 || cardDetails.cvv.length < 3 || !cardDetails.holderName.trim()) {
        setStatusMessage({
          type: 'error',
          title: 'Complete Card Details',
          text: 'Please fill in a valid card number, expiry date, CVV, and cardholder name.'
        });
        return;
      }
    }

    setStatusMessage(null);
    setIsSubmitting(true);

    await startRazorpayPlanCheckout({
      plan: selectedPlan,
      billingCycle,
      user: {
        ...user,
        fullName: billingName || user?.fullName || user?.name
      },
      onSuccess: (result) => {
        setIsSubmitting(false);
        try {
          sessionStorage.removeItem(STORAGE_KEY);
        } catch (_) {}
        setPaymentSuccessResult(result || { success: true });
      },
      onSandboxCheckout: async (orderData) => {
        try {
          const { data } = await paymentApi.verifySandboxPayment({
            orderId: orderData.order?.id,
            transactionId: orderData.transactionId,
            paymentMethod: methodLabelForBackend()
          });
          await syncLocalStorageQuota(data?.subscription);
          try {
            sessionStorage.removeItem(STORAGE_KEY);
          } catch (_) {}
          setPaymentSuccessResult(data || { success: true });
        } catch (err) {
          setStatusMessage({
            type: 'error',
            title: 'Payment Failed',
            text: err?.response?.data?.message || err.message || 'Unable to complete payment.'
          });
        } finally {
          setIsSubmitting(false);
        }
      },
      onAuthRequired: () => {
        setIsSubmitting(false);
        openAuthModal?.('signin', '/payment');
      },
      onNotConfigured: (payload) => {
        setIsSubmitting(false);
        setStatusMessage({
          type: 'info',
          title: 'Razorpay Not Configured',
          text: payload?.message || 'Razorpay merchant keys are awaiting configuration.'
        });
      },
      onDismiss: () => setIsSubmitting(false),
      onError: (msg) => {
        setIsSubmitting(false);
        setStatusMessage({
          type: 'error',
          title: 'Checkout Issue',
          text: msg
        });
      }
    });
  };

  if (paymentSuccessResult) {
    return (
      <PaymentSuccessView
        plan={selectedPlan}
        plans={plans}
        billingCycle={billingCycle}
        pricingSummary={pricingSummary}
        paymentResult={paymentSuccessResult}
        userEmail={user?.emailId || user?.email || ''}
      />
    );
  }

  if (isLoadingPlan && !selectedPlan) {
    return (
      <div className="min-h-full bg-[#f8fafc] py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto animate-pulse space-y-6">
          <div className="h-8 w-64 bg-gray-200 rounded" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 h-[520px] bg-white rounded-2xl border border-gray-200" />
            <div className="lg:col-span-5 h-[380px] bg-white rounded-2xl border border-gray-200" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[#f8fafc] text-gray-800 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto">
        {/* Page Header */}
        <div className="mb-6">
          <h1 className="text-2xl sm:text-[26px] font-bold text-gray-900 tracking-tight">
            Complete your payment
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Choose your preferred payment method to continue.
          </p>
        </div>

        {/* Status Banner */}
        {statusMessage && (
          <div
            className={`mb-5 rounded-xl border px-4 py-3 flex items-center justify-between gap-3 ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : statusMessage.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-[#fffaf8] border-[#fcd5ce] text-gray-800'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Icon
                icon={
                  statusMessage.type === 'success'
                    ? 'lucide:check-circle-2'
                    : statusMessage.type === 'error'
                    ? 'lucide:alert-circle'
                    : 'lucide:info'
                }
                className="w-5 h-5 shrink-0"
              />
              <div>
                <p className="text-sm font-semibold">{statusMessage.title}</p>
                <p className="text-xs opacity-90">{statusMessage.text}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="text-xs font-medium opacity-70 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main 2-Column Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN */}
          <form
            onSubmit={handleSubscribe}
            className="lg:col-span-7 bg-white rounded-2xl border border-gray-200 shadow-xs p-5 sm:p-6 space-y-5"
          >
            <div>
              <label className="block text-sm font-semibold text-gray-800 mb-2">
                Billing To <span className="text-[#ec5137]">*</span>
              </label>
              <input
                type="text"
                value={billingName}
                onChange={(e) => setBillingName(e.target.value)}
                placeholder="Full name"
                className="w-full rounded-lg border border-gray-200 px-3.5 py-2.5 text-sm text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-[#ec5137] transition-colors"
              />
            </div>

            <PaymentMethodSelector
              paymentMethod={paymentMethod}
              setPaymentMethod={setPaymentMethod}
              upiMode={upiMode}
              setUpiMode={setUpiMode}
              upiId={upiId}
              setUpiId={setUpiId}
              cardDetails={cardDetails}
              setCardDetails={setCardDetails}
              selectedBank={selectedBank}
              setSelectedBank={setSelectedBank}
            />

            <AddressDetailsForm address={address} onChange={setAddress} />

            {/* Action Buttons */}
            <div className="grid grid-cols-12 gap-3 pt-1">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => navigate('/pricing')}
                className="col-span-4 py-2.5 px-4 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-sm font-semibold text-gray-800 transition-colors cursor-pointer disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !selectedPlan}
                className="col-span-8 py-2.5 px-4 rounded-lg bg-[#ec5137] hover:bg-[#d94229] text-white text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
              >
                {isSubmitting ? (
                  <>
                    <Icon icon="lucide:loader-2" className="w-4 h-4 animate-spin" />
                    <span>Processing Payment...</span>
                  </>
                ) : (
                  <span>Subscribe Now</span>
                )}
              </button>
            </div>

            {/* Secure Payment & Razorpay Footer */}
            <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-gray-600">
                <Icon icon="lucide:shield-check" className="w-4 h-4 text-gray-700 shrink-0" />
                <div>
                  <p className="font-semibold text-gray-800 leading-tight">100% Secure Payment</p>
                  <p className="text-[11px] text-gray-400">
                    Powered by Razorpay | Your payment is encrypted and safe
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-[#072654] font-bold text-sm tracking-tight">
                <Icon icon="simple-icons:razorpay" className="w-4 h-4 text-[#3395FF]" />
                <span>Razorpay</span>
              </div>
            </div>
          </form>

          {/* RIGHT COLUMN */}
          <OrderSummarySidebar
            selectedPlan={selectedPlan}
            setSelectedPlan={setSelectedPlan}
            paidPlans={paidPlans}
            billingCycle={billingCycle}
            setBillingCycle={setBillingCycle}
            pricingSummary={pricingSummary}
          />
        </div>
      </div>
    </div>
  );
};

export default Payment;
