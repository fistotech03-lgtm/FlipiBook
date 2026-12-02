import React, { useState, useEffect } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Icon, addIcon } from '@iconify/react';
import { paymentApi } from '../../../api/paymentApi';

import CurrentSubscription from './CurrentSubscription';
import PaymentMethod from './PaymentMethod';
import BillingInformation from './BillingInformation';
import InvoiceHistory from './InvoiceHistory';
import RenewalSettings from './RenewalSettings';
import AddPaymentModal from './AddPaymentModal';
import EditBillingModal from './EditBillingModal';

// Register the exact UPI logo icon under 'thesvg-color:upi'
addIcon('thesvg-color:upi', {
  width: 32,
  height: 32,
  body: `
    <g transform="translate(6, 2) scale(0.68)">
      <!-- Green Chevron in the background -->
      <polygon points="17,3 27,21 11,32 16,21" fill="#0A7C3E"/>
      <!-- Orange Triangle in the foreground -->
      <polygon points="10,2 21,21 4,32" fill="#F46E27"/>
    </g>
  `,
});

const Billing = () => {
  const navigate = useNavigate();
  const context = useOutletContext();
  const user = context?.user || {};

  const userEmail = user?.emailId || user?.email || 'luffyonepiece@gmail.com';
  const userName = user?.displayName || user?.name || (userEmail ? userEmail.split('@')[0] : 'Luffy');
  const companyName = user?.companyName || 'EduVision Creatives';

  const fullAddress = [
    user?.address1 || '1/58 Sundram layout',
    user?.address2 || 'Ramanathapuram',
    `${user?.city || 'Coimbatore'}, ${user?.state || 'Tamil Nadu'} - ${user?.pincode || '645387'}`,
    user?.country || 'India.',
  ].filter(Boolean);

  const [defaultMethod, setDefaultMethod] = useState('visa');
  const [autoRenew, setAutoRenew] = useState(true);
  const [subscription, setSubscription] = useState(null);
  const [activePlanDoc, setActivePlanDoc] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [isLoadingBilling, setIsLoadingBilling] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const loadBillingData = async () => {
      setIsLoadingBilling(true);
      try {
        const [subRes, plansRes, txRes] = await Promise.allSettled([
          paymentApi.getMySubscription(),
          paymentApi.getPlans(),
          paymentApi.getMyTransactions()
        ]);

        if (cancelled) return;

        const sub = subRes.status === 'fulfilled' ? subRes.value?.data?.subscription : null;
        const dbPlans = plansRes.status === 'fulfilled' ? (plansRes.value?.data?.plans || []) : [];
        const txs = txRes.status === 'fulfilled' ? (txRes.value?.data?.transactions || []) : [];

        if (sub) {
          setSubscription(sub);
          setAutoRenew(Boolean(sub.autoRenew));
          const matchedPlan = dbPlans.find((p) => p.planId === sub.planId);
          setActivePlanDoc(matchedPlan || null);
        }

        if (Array.isArray(txs)) {
          setInvoices(
            txs.map((tx) => {
              const dt = tx.createdAt ? new Date(tx.createdAt) : null;
              const cycleLabel = tx.billingCycle === 'yearly' ? 'Yearly' : tx.billingCycle === 'free' ? 'Free' : 'Monthly';
              return {
                id: tx.invoiceNumber || tx.gatewayTransactionId || tx.gatewayOrderId || String(tx._id),
                date: dt ? dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—',
                plan: `${tx.planName || tx.planId} (${cycleLabel})`,
                amount: `₹ ${Number(tx.amount || 0).toLocaleString('en-IN')}`,
                status: tx.status || 'pending',
                raw: tx
              };
            })
          );
        }
      } catch (err) {
        console.warn('[Billing] Failed to load live subscription/invoices:', err);
      } finally {
        if (!cancelled) setIsLoadingBilling(false);
      }
    };

    loadBillingData();
    return () => {
      cancelled = true;
    };
  }, []);

  // Toast notification state
  const [notification, setNotification] = useState({ show: false, message: '', type: 'success' });
  const showToast = (message, type = 'success') => {
    setNotification({ show: true, message, type });
    setTimeout(() => {
      setNotification({ show: false, message: '', type: 'success' });
    }, 4000);
  };

  // Modals state
  const [isAddPaymentModalOpen, setIsAddPaymentModalOpen] = useState(false);
  const [isEditBillingModalOpen, setIsEditBillingModalOpen] = useState(false);

  // Billing information state
  const [billingInfo, setBillingInfo] = useState({
    billingName: userName || 'Luffy',
    billingCompany: companyName || 'EduVision Creatives',
    billingEmail: userEmail || 'luffyonepiece@gmail.com',
    billingAddress: '123, Anna Nagar',
    selectedCountryCode: 'IN',
    billingState: 'Tamil Nadu',
    billingCity: 'Madurai',
    billingPostalCode: '625020',
    billingGstin: 'luffy@okaxis',
    selectedCountryName: 'India',
  });

  const handleSavePaymentMethod = (paymentData) => {
    if (paymentData.setAsDefaultPayment) {
      setDefaultMethod(paymentData.paymentType === 'upi' ? 'upi' : 'visa');
    }
    setIsAddPaymentModalOpen(false);
    showToast('Payment method added successfully!');
  };

  const handleSaveBillingInfo = (updatedData) => {
    setBillingInfo((prev) => ({
      ...prev,
      ...updatedData,
    }));
    setIsEditBillingModalOpen(false);
    showToast('Billing information updated successfully!');
  };

  const handleSetDefaultMethod = (method) => {
    setDefaultMethod(method);
    showToast('Default payment method updated!');
  };

  const handleToggleAutoRenew = async () => {
    const nextVal = !autoRenew;
    try {
      const res = await paymentApi.toggleAutoRenew(nextVal);
      const persisted = typeof res?.data?.autoRenew === 'boolean' ? res.data.autoRenew : nextVal;
      setAutoRenew(persisted);
      showToast(persisted ? 'Auto-renewal enabled' : 'Auto-renewal disabled');
    } catch (err) {
      showToast(err?.response?.data?.message || 'Unable to update auto-renewal preference', 'error');
    }
  };

  return (
    <div className="w-full flex flex-col p-[1.5vw] font-sans relative">
      {/* Toast Notification (Matching Account/Account.jsx style) */}
      {notification.show && (
        <div
          className={`fixed top-[2vw] right-[2vw] z-50 flex items-center gap-[0.6vw] px-[1.1vw] py-[0.75vw] rounded-[0.6vw] shadow-lg border text-[0.8vw] font-medium transition-all animate-in fade-in slide-in-from-top-4 ${
            notification.type === 'error'
              ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#DC2626]'
              : 'bg-[#F0FDF4] border-[#86EFAC] text-[#15803D]'
          }`}
        >
          <Icon
            icon={notification.type === 'error' ? 'solar:danger-circle-bold' : 'solar:check-circle-bold'}
            className="w-[1.1vw] h-[1.1vw] shrink-0"
          />
          <span>{notification.message}</span>
        </div>
      )}

      {/* Page Title & Subtitle + Need Help Banner */}
      <div className="flex items-start justify-between gap-[2vw] mb-[1.6vw]">
        <div>
          <h1 className="text-[1.35vw] font-bold text-gray-900 tracking-tight leading-none">
            Billing and Invoice
          </h1>
          <p className="text-[0.78vw] text-gray-500 mt-[0.35vw] font-normal">
            Manage your subscription, payment methods, billing details and invoices.
          </p>
        </div>

        {/* Right: Need help with billing ? Box */}
        <div className="flex items-center gap-[0.85vw] bg-[#FDF2F0] border border-[#FDE5E1] rounded-[0.75vw] px-[1vw] py-[0.55vw] shadow-xs shrink-0">
          <div className="w-[2.15vw] h-[2.15vw] rounded-full bg-[#EC5137] flex items-center justify-center shrink-0 shadow-xs">
            <Icon icon="lucide:headphones" className="w-[1.1vw] h-[1.1vw] text-white" strokeWidth="2.2" />
          </div>

          <div className="flex flex-col pr-[0.6vw]">
            <h4 className="text-[0.85vw] font-semibold text-gray-900 leading-tight">
              Need help with billing ?
            </h4>
            <p className="text-[0.70vw] text-gray-500 mt-[0.15vw] leading-tight font-normal">
              Get support for payment, invoices or subscription.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/settings/support')}
            className="h-[2.15vw] flex items-center gap-[0.35vw] bg-[#EC5137] hover:bg-[#d9442b] active:scale-[0.98] text-white text-[0.78vw] font-semibold px-[0.95vw] rounded-[0.55vw] shadow-xs transition-all cursor-pointer whitespace-nowrap"
          >
            <span>Contact Support</span>
            <Icon icon="lucide:arrow-right" className="w-[0.85vw] h-[0.85vw]" strokeWidth="2.2" />
          </button>
        </div>
      </div>

      {/* 1. Current Subscription Card */}
      <CurrentSubscription
        planName={activePlanDoc?.name || subscription?.planName || 'Bronze'}
        status={subscription?.status || 'active'}
        isActive={(subscription?.status || 'active') === 'active' && !subscription?.isExpired}
        isExpired={Boolean(subscription?.isExpired || subscription?.status === 'expired')}
        expiredMessage={subscription?.expiredMessage || null}
        description={
          activePlanDoc?.description ||
          'Everything you need to explore and design your interactive digital flipbooks.'
        }
        nextBillingDate={
          subscription?.endDate
            ? new Date(subscription.endDate).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric'
              })
            : 'Lifetime / Free'
        }
        paymentStatus={
          subscription?.isExpired || subscription?.status === 'expired'
            ? 'Expired'
            : !subscription?.planId || subscription?.billingCycle === 'free' || Number(activePlanDoc?.price || 0) === 0
            ? 'Free Tier'
            : 'Paid'
        }
        currency="₹"
        price={(() => {
          if (!activePlanDoc || subscription?.billingCycle === 'free' || Number(activePlanDoc?.price || 0) === 0) return '0';
          const amt =
            subscription?.billingCycle === 'yearly'
              ? activePlanDoc?.pricing?.annualTotalPrice
              : activePlanDoc?.pricing?.monthlyPrice ?? activePlanDoc?.price;
          return Number(amt || 0).toLocaleString('en-IN');
        })()}
        interval={
          !subscription?.planId || subscription?.billingCycle === 'free' || Number(activePlanDoc?.price || 0) === 0
            ? '/ forever'
            : subscription?.billingCycle === 'yearly'
            ? '/ year'
            : '/ month'
        }
        onManagePlan={() => navigate('/pricing')}
        onViewAllPlans={() => navigate('/pricing')}
      />

      {/* 2. Two Column Grid: Payment Method & Billing Information */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[1.2vw] mb-[1.5vw] items-stretch">
        <PaymentMethod
          defaultMethod={defaultMethod}
          onSetDefault={handleSetDefaultMethod}
          onAddNew={() => setIsAddPaymentModalOpen(true)}
        />

        <BillingInformation
          billingName={billingInfo.billingName}
          billingCompany={billingInfo.billingCompany}
          billingEmail={billingInfo.billingEmail}
          billingAddress={billingInfo.billingAddress}
          billingCity={billingInfo.billingCity}
          billingState={billingInfo.billingState}
          billingPostalCode={billingInfo.billingPostalCode}
          selectedCountryName={billingInfo.selectedCountryName}
          billingGstin={billingInfo.billingGstin}
          fullAddress={fullAddress}
          onEdit={() => setIsEditBillingModalOpen(true)}
        />
      </div>

      {/* 3. Invoice History Section */}
      <InvoiceHistory
        invoices={invoices}
        isLoading={isLoadingBilling}
        onDownload={(invoice) => showToast(`Preparing receipt ${invoice.id}...`)}
        onViewAll={() => showToast(`Showing ${invoices.length} invoice(s)`)}
      />

      {/* 4. Renewal Settings Section */}
      <RenewalSettings
        autoRenew={autoRenew}
        onToggleAutoRenew={handleToggleAutoRenew}
        nextRenewalDate={
          subscription?.endDate
            ? new Date(subscription.endDate).toLocaleDateString('en-US', {
                month: 'short',
                day: '2-digit',
                year: 'numeric'
              })
            : 'No upcoming renewal (Free plan)'
        }
        currentPlan={`${activePlanDoc?.name || subscription?.planName || 'Bronze'} Plan (${
          subscription?.billingCycle === 'yearly'
            ? 'Yearly'
            : subscription?.billingCycle === 'monthly'
            ? 'Monthly'
            : 'Free'
        })`}
      />

      {/* 5. Add Payment Method Modal */}
      <AddPaymentModal
        isOpen={isAddPaymentModalOpen}
        onClose={() => setIsAddPaymentModalOpen(false)}
        onSave={handleSavePaymentMethod}
        userName={userName}
      />

      {/* 6. Edit Billing Information Modal */}
      <EditBillingModal
        isOpen={isEditBillingModalOpen}
        onClose={() => setIsEditBillingModalOpen(false)}
        onSave={handleSaveBillingInfo}
        initialData={billingInfo}
      />
    </div>
  );
};

export default Billing;

