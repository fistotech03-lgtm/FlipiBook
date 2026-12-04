import React, { useState, useEffect, useCallback } from 'react';
import {
  Images,
  BookOpen,
  RefreshCw,
  Loader2,
  Save,
  ChevronRight,
  IndianRupee
} from 'lucide-react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import { useToast } from '../../components/CustomToast';
import { getAdminPlans, updateAdminPlan } from '../../services/adminApi';

const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

const bytesToInputParts = (bytes) => {
  const b = Math.max(0, Number(bytes) || 0);
  if (b >= GB && b % GB === 0) {
    return { value: String(b / GB), unit: 'GB' };
  }
  if (b >= GB && b / GB >= 1) {
    const gbVal = b / GB;
    if (Math.abs(gbVal - Math.round(gbVal * 100) / 100) < 0.01 && b >= 1024 * MB) {
      return { value: String(Number(gbVal.toFixed(2))), unit: 'GB' };
    }
  }
  const mbVal = b / MB;
  return { value: String(Number(mbVal.toFixed(2))), unit: 'MB' };
};

const partsToBytes = (value, unit) => {
  const num = Math.max(0, parseFloat(value) || 0);
  return unit === 'GB' ? Math.round(num * GB) : Math.round(num * MB);
};

const formatBytesHuman = (bytes, isUnlimited = false) => {
  if (isUnlimited) return 'Unlimited';
  const b = Math.max(0, Number(bytes) || 0);
  if (b >= GB) {
    const val = b / GB;
    return `${Number.isInteger(val) ? val : val.toFixed(2)} GB`;
  }
  const mb = b / MB;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
};

const parseMaxPagesInput = (raw) => {
  if (raw === undefined || raw === null) return '12';
  const str = String(raw).trim();
  if (!str || str.toLowerCase().includes('unlimited') || str === '-1') return '-1';
  const matches = str.match(/\d+/g);
  if (!matches || matches.length === 0) return '12';
  return String(matches[matches.length - 1]);
};

export default function UserPricingPage() {
  const { showToast } = useToast();
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);

  // Selected plan for detail view (null = cards list view)
  const [selectedPlan, setSelectedPlan] = useState(null);

  // Form states for selected plan
  const [monthlyPrice, setMonthlyPrice] = useState('0');
  const [annualMonthlyPrice, setAnnualMonthlyPrice] = useState('0');
  const [maxFlipbooks, setMaxFlipbooks] = useState('1');
  const [maxPagesPerBook, setMaxPagesPerBook] = useState('12');
  const [maxDevices, setMaxDevices] = useState('1');
  const [isActive, setIsActive] = useState(true);

  const [bookVal, setBookVal] = useState('100');
  const [bookUnit, setBookUnit] = useState('MB');
  const [bookUnlimited, setBookUnlimited] = useState(false);
  const [mediaVal, setMediaVal] = useState('100');
  const [mediaUnit, setMediaUnit] = useState('MB');

  const [saving, setSaving] = useState(false);

  const populateForm = (plan) => {
    const bookParts = bytesToInputParts(plan?.storage?.maxStorage ?? 100 * MB);
    const mediaParts = bytesToInputParts(plan?.limits?.maxMediaStorage ?? 100 * MB);

    setMonthlyPrice(String(plan?.pricing?.monthlyPrice ?? plan?.price ?? 0));
    setAnnualMonthlyPrice(String(plan?.pricing?.annualMonthlyPrice ?? 0));
    setMaxFlipbooks(String(plan?.limits?.maxFlipbooks ?? 1));
    setMaxPagesPerBook(parseMaxPagesInput(plan?.limits?.maxPagesPerBook));
    setMaxDevices(String(plan?.limits?.maxDevices ?? 1));
    setIsActive(plan?.isActive !== false);

    setBookVal(bookParts.value);
    setBookUnit(bookParts.unit);
    setBookUnlimited(Boolean(plan?.storage?.isUnlimited));
    setMediaVal(mediaParts.value);
    setMediaUnit(mediaParts.unit);
  };

  const fetchPlans = useCallback(async (keepSelectedId = null) => {
    setLoading(true);
    try {
      const res = await getAdminPlans();
      if (res?.success) {
        const list = Array.isArray(res.plans) ? res.plans : [];
        setPlans(list);
        if (keepSelectedId) {
          const updated = list.find((p) => p.planId === keepSelectedId);
          if (updated) {
            setSelectedPlan(updated);
            populateForm(updated);
          }
        }
      } else {
        showToast(res?.message || 'Failed to load plans', 'error');
      }
    } catch (err) {
      console.error('[UserPricingPage] Error fetching plans:', err);
      showToast(err?.response?.data?.message || 'Failed to load pricing plans', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const handleOpenPlan = (plan) => {
    setSelectedPlan(plan);
    populateForm(plan);
  };

  const isFreePlan =
    selectedPlan?.billingCycle === 'free' ||
    Number(selectedPlan?.tier) === 1 ||
    String(selectedPlan?.name || '').toLowerCase() === 'bronze';

  const handleMonthlyPriceChange = (rawVal) => {
    setMonthlyPrice(rawVal);
    if (isFreePlan) {
      setAnnualMonthlyPrice('0');
      return;
    }
    const num = Math.max(0, parseFloat(rawVal) || 0);
    setAnnualMonthlyPrice(String(Math.round(num * 0.98)));
  };

  const handleSavePlan = async (e) => {
    e.preventDefault();
    if (!selectedPlan) return;

    setSaving(true);
    try {
      const nextBookBytes = bookUnlimited
        ? Number(selectedPlan?.storage?.maxStorage || 100 * MB)
        : partsToBytes(bookVal, bookUnit);
      const nextMediaBytes = partsToBytes(mediaVal, mediaUnit);

      const payload = {
        pricing: {
          monthlyPrice: isFreePlan ? 0 : (Number(monthlyPrice) || 0),
          annualMonthlyPrice: isFreePlan ? 0 : (Number(annualMonthlyPrice) || 0)
        },
        limits: {
          maxMediaStorage: nextMediaBytes,
          formattedMediaStorage: formatBytesHuman(nextMediaBytes, false),
          maxFlipbooks: Number(maxFlipbooks),
          maxPagesPerBook: Number(maxPagesPerBook),
          maxDevices: Number(maxDevices)
        },
        storage: {
          maxStorage: nextBookBytes,
          formattedStorage: formatBytesHuman(nextBookBytes, bookUnlimited),
          isUnlimited: bookUnlimited
        },
        isActive
      };

      const res = await updateAdminPlan(selectedPlan.planId, payload);
      if (res?.success) {
        showToast(`${selectedPlan.name} plan updated successfully`, 'success');
        await fetchPlans(selectedPlan.planId);
      } else {
        showToast(res?.message || 'Failed to update plan', 'error');
      }
    } catch (err) {
      console.error('[UserPricingPage] Error updating plan:', err);
      showToast(err?.response?.data?.message || 'Failed to update plan', 'error');
    } finally {
      setSaving(false);
    }
  };

  // =========================================================================
  // VIEW 1: PLAN CARDS LIST (Matched to TemplateManagementPage.jsx)
  // =========================================================================
  const renderPlansList = () => (
    <div className="w-full flex flex-col gap-[1vw] font-sans text-slate-800 antialiased">
      {/* Top Header */}
      <div className="flex items-start justify-between shrink-0">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            User Pricing
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Select a subscription plan to manage its pricing, storage quotas, and features.
          </p>
        </div>

        <div className="flex items-center gap-[0.7vw]">
          <button
            type="button"
            onClick={() => fetchPlans()}
            disabled={loading}
            className="inline-flex items-center gap-[0.4vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50 rounded-[0.55vw] shadow-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-[0.85vw] h-[0.85vw] ${loading ? 'animate-spin text-[#F05338]' : 'text-slate-500'}`} />
            <span>Refresh</span>
          </button>
          <AdminHeaderActions />
        </div>
      </div>

      {loading && plans.length === 0 ? (
        <div className="py-[6vw] flex flex-col items-center justify-center text-slate-400">
          <Loader2 className="w-[1.8vw] h-[1.8vw] animate-spin text-[#F05338] mb-[0.5vw]" />
          <span className="text-[0.78vw] font-medium">Loading plans...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[0.95vw] mt-[0.4vw]">
          {plans.map((plan) => {
            const sym = plan?.pricing?.currencySymbol || '₹';
            const mPrice = plan?.pricing?.monthlyPrice ?? plan?.price ?? 0;
            const aPrice = plan?.pricing?.annualMonthlyPrice ?? 0;
            const isUnlim = Boolean(plan?.storage?.isUnlimited);
            const bookBytes = plan?.storage?.maxStorage ?? 0;
            const mediaBytes = plan?.limits?.maxMediaStorage ?? 0;

            return (
              <button
                key={plan.planId}
                type="button"
                onClick={() => handleOpenPlan(plan)}
                className="group text-left bg-white rounded-[0.75vw] p-[1.15vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md hover:border-slate-300 transition-all cursor-pointer flex flex-col justify-between"
              >
                <div>
                  {/* Top Row: Plan Color + Name + Status */}
                  <div className="flex items-center justify-between gap-[0.5vw] mb-[0.85vw]">
                    <div className="flex items-center gap-[0.5vw]">
                      <span
                        className="w-[0.65vw] h-[0.65vw] rounded-full shrink-0"
                        style={{ backgroundColor: plan.iconColor || '#F05338' }}
                      />
                      <h2 className="text-[1vw] font-semibold text-slate-900 leading-tight">
                        {plan.name}
                      </h2>
                    </div>
                    <span
                      className={`inline-block px-[0.7vw] py-[0.18vw] rounded-full text-[0.7vw] font-medium ${
                        plan.isActive !== false
                          ? 'bg-[#e6f9ed] text-[#1fb155]'
                          : 'bg-[#f3f4f6] text-[#6b7280]'
                      }`}
                    >
                      {plan.isActive !== false ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  {/* Price */}
                  <div className="mb-[0.95vw]">
                    {mPrice === 0 && aPrice === 0 ? (
                      <div>
                        <div className="text-[1.45vw] font-semibold text-[#1fb155] leading-tight tracking-tight">
                          Free
                        </div>
                        <p className="text-[0.72vw] text-slate-500 font-normal mt-[0.15vw] tabular-nums">
                          {sym}0 / month
                        </p>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-baseline gap-[0.25vw]">
                          <span className="text-[1.45vw] font-semibold text-slate-950 tabular-nums leading-tight tracking-tight">
                            {sym}{mPrice}
                          </span>
                          <span className="text-[0.74vw] text-slate-500 font-normal">/ month</span>
                        </div>
                        <p className="text-[0.72vw] text-slate-500 font-normal mt-[0.15vw] tabular-nums">
                          {sym}{aPrice}/mo billed annually
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Storage Summary */}
                  <div className="space-y-[0.35vw] pt-[0.75vw] border-t border-slate-100 text-[0.74vw]">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-normal">Book Assets</span>
                      <span className="font-medium text-slate-800 tabular-nums">
                        {formatBytesHuman(bookBytes, isUnlim)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-normal">Media Gallery</span>
                      <span className="font-medium text-slate-800 tabular-nums">
                        {formatBytesHuman(mediaBytes, false)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer Action */}
                <div className="mt-[0.95vw] pt-[0.7vw] border-t border-slate-100 flex items-center justify-between text-[0.74vw] font-medium text-[#F05338] group-hover:text-[#d94127]">
                  <span>Configure Plan</span>
                  <ChevronRight className="w-[0.9vw] h-[0.9vw] transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  // =========================================================================
  // VIEW 2: INSIDE PLAN DETAIL (Matched to TemplateDetails.jsx)
  // =========================================================================
  const renderPlanDetail = () => {
    const sym = selectedPlan?.pricing?.currencySymbol || '₹';
    return (
      <form onSubmit={handleSavePlan} className="w-full space-y-[1.1vw] font-sans pb-[3vw] text-slate-800 antialiased">
        {/* Top Navigation & Header Row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-[0.65vw] text-[0.76vw]">
            <button
              type="button"
              onClick={() => setSelectedPlan(null)}
              className="flex items-center gap-[0.35vw] text-slate-700 hover:text-slate-950 font-medium transition cursor-pointer"
            >
              <svg
                className="w-[0.95vw] h-[0.95vw]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
              <span>Back to User Pricing</span>
            </button>
            <span className="text-slate-300">|</span>
            <span className="text-slate-500 font-normal">{selectedPlan.name} Plan</span>
          </div>

          <AdminHeaderActions />
        </div>

        {/* Main White Card Wrapper (matching TemplateDetails card) */}
        <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-[1.4vw] space-y-[1.6vw]">
          {/* Title Header with Status Badge & Save Button */}
          <div className="flex items-start justify-between pb-[1.1vw] border-b border-slate-100">
            <div>
              <div className="flex items-center gap-[0.55vw]">
                <span
                  className="w-[0.65vw] h-[0.65vw] rounded-full shrink-0"
                  style={{ backgroundColor: selectedPlan.iconColor || '#F05338' }}
                />
                <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
                  {selectedPlan.name} Plan
                </h1>
                <span className="inline-block px-[0.7vw] py-[0.18vw] rounded-full text-[0.7vw] font-medium bg-slate-100 text-slate-600">
                  Tier {selectedPlan.tier}
                </span>
              </div>
              <p className="text-[0.76vw] text-slate-500 font-normal mt-[0.15vw]">
                Update pricing, storage quotas, and plan limits. Changes reflect immediately for users.
              </p>
            </div>

            <div className="flex items-center gap-[0.7vw]">
              <label className="inline-flex items-center gap-[0.4vw] px-[0.8vw] py-[0.42vw] rounded-[0.55vw] bg-white border-[1.5px] border-slate-300 text-[0.76vw] font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-slate-300 text-[#F05338] focus:ring-[#F05338]"
                />
                <span>Active</span>
              </label>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-[0.4vw] px-[0.95vw] py-[0.45vw] bg-[#F05338] hover:bg-[#d94127] text-white rounded-[0.55vw] text-[0.76vw] font-medium shadow-xs transition-all cursor-pointer active:scale-95 disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-[0.85vw] h-[0.85vw] animate-spin" /> : <Save className="w-[0.85vw] h-[0.85vw]" />}
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>

          {/* Section 01: Pricing & Plan Limits */}
          <div>
            <div className="flex items-center gap-[0.45vw] mb-[0.85vw]">
              <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">
                01
              </span>
              <h2 className="text-[0.95vw] font-semibold text-slate-900">
                Pricing &amp; Plan Limits
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-[1vw]">
              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Monthly Price ({sym})
                </label>
                <div className="relative">
                  <IndianRupee className="w-[0.85vw] h-[0.85vw] text-slate-400 absolute left-[0.7vw] top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    min="0"
                    disabled={isFreePlan}
                    value={isFreePlan ? '0' : monthlyPrice}
                    onChange={(e) => handleMonthlyPriceChange(e.target.value)}
                    className="w-full pl-[2vw] pr-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed"
                  />
                </div>
                {isFreePlan && (
                  <p className="text-[0.68vw] text-slate-400 font-normal mt-[0.25vw]">
                    Free plan amount is always {sym}0
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Annual Price / Month ({sym}) {!isFreePlan && <span className="text-[0.68vw] text-slate-400 font-normal">(2% off)</span>}
                </label>
                <div className="relative">
                  <IndianRupee className="w-[0.85vw] h-[0.85vw] text-slate-400 absolute left-[0.7vw] top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="number"
                    min="0"
                    disabled
                    value={isFreePlan ? '0' : annualMonthlyPrice}
                    readOnly
                    className="w-full pl-[2vw] pr-[0.75vw] py-[0.45vw] bg-slate-100 border-[1.5px] border-slate-200 rounded-[0.55vw] text-[0.78vw] text-slate-500 cursor-not-allowed font-normal shadow-xs"
                  />
                </div>
                <p className="text-[0.68vw] text-slate-500 font-normal mt-[0.25vw] tabular-nums">
                  Billed {sym}{isFreePlan ? 0 : (Number(annualMonthlyPrice) || 0) * 12} / year
                </p>
              </div>
            </div>

            {/* Flipbook Count, Page Count & Device Count in same row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-[1vw] mt-[1vw]">
              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Max Flipbooks (-1 = Unlimited)
                </label>
                <input
                  type="number"
                  value={maxFlipbooks}
                  onChange={(e) => setMaxFlipbooks(e.target.value)}
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
                />
              </div>

              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Max Pages per Flipbook (-1 = Unlimited)
                </label>
                <input
                  type="number"
                  value={maxPagesPerBook}
                  onChange={(e) => setMaxPagesPerBook(e.target.value)}
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
                />
              </div>

              <div>
                <label className="block text-[0.74vw] font-medium text-slate-700 mb-[0.35vw]">
                  Number of Devices
                </label>
                <input
                  type="number"
                  min="1"
                  value={maxDevices}
                  onChange={(e) => setMaxDevices(e.target.value)}
                  className="w-full px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 02: Storage Quotas */}
          <div className="pt-[0.4vw] border-t border-slate-100">
            <div className="flex items-center justify-between mb-[0.85vw]">
              <div className="flex items-center gap-[0.45vw]">
                <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">
                  02
                </span>
                <h2 className="text-[0.95vw] font-semibold text-slate-900">
                  Storage Quotas
                </h2>
              </div>

              <span className="text-[0.74vw] text-slate-500 font-normal tabular-nums">
                Combined:{' '}
                <strong className="font-semibold text-slate-900">
                  {bookUnlimited
                    ? 'Unlimited'
                    : formatBytesHuman(
                        partsToBytes(bookVal, bookUnit) + partsToBytes(mediaVal, mediaUnit),
                        false
                      )}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-[1vw]">
              {/* Book Assets Storage */}
              <div className="space-y-[0.35vw]">
                <div className="flex items-center justify-between">
                  <label className="text-[0.74vw] font-medium text-slate-700 flex items-center gap-[0.4vw]">
                    <BookOpen className="w-[0.9vw] h-[0.9vw] text-indigo-600" />
                    <span>Book Assets Storage</span>
                  </label>
                  <label className="inline-flex items-center gap-[0.35vw] text-[0.72vw] font-medium text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bookUnlimited}
                      onChange={(e) => setBookUnlimited(e.target.checked)}
                      className="rounded border-slate-300 text-[#F05338] focus:ring-[#F05338]"
                    />
                    <span>Unlimited</span>
                  </label>
                </div>
                <div className="flex items-center gap-[0.55vw]">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    disabled={bookUnlimited}
                    value={bookVal}
                    onChange={(e) => setBookVal(e.target.value)}
                    className="flex-1 px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs disabled:bg-slate-100 disabled:text-slate-400 disabled:border-slate-200 disabled:cursor-not-allowed"
                    required={!bookUnlimited}
                  />
                  <select
                    disabled={bookUnlimited}
                    value={bookUnit}
                    onChange={(e) => setBookUnit(e.target.value)}
                    className="px-[0.8vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.76vw] font-medium text-slate-700 focus:outline-none focus:border-[#F05338] cursor-pointer shadow-xs disabled:bg-slate-100"
                  >
                    <option value="MB">MB</option>
                    <option value="GB">GB</option>
                  </select>
                </div>
                <p className="text-[0.68vw] text-slate-500 font-normal">
                  Used for flipbook pages, PDFs, and in-book media
                </p>
              </div>

              {/* Media Gallery Storage */}
              <div className="space-y-[0.35vw]">
                <label className="text-[0.74vw] font-medium text-slate-700 flex items-center gap-[0.4vw]">
                  <Images className="w-[0.9vw] h-[0.9vw] text-[#F05338]" />
                  <span>Media Gallery Storage</span>
                </label>
                <div className="flex items-center gap-[0.55vw]">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={mediaVal}
                    onChange={(e) => setMediaVal(e.target.value)}
                    className="flex-1 px-[0.75vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all font-normal shadow-xs"
                    required
                  />
                  <select
                    value={mediaUnit}
                    onChange={(e) => setMediaUnit(e.target.value)}
                    className="px-[0.8vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.76vw] font-medium text-slate-700 focus:outline-none focus:border-[#F05338] cursor-pointer shadow-xs"
                  >
                    <option value="MB">MB</option>
                    <option value="GB">GB</option>
                  </select>
                </div>
                <p className="text-[0.68vw] text-slate-500 font-normal">
                  Used for uploaded gallery Images, Videos, Audio, GIFs &amp; 3D Models
                </p>
              </div>
            </div>
          </div>
        </div>
      </form>
    );
  };

  return (
    <div className="w-full flex flex-col font-sans select-none">
      {selectedPlan ? renderPlanDetail() : renderPlansList()}
    </div>
  );
}
