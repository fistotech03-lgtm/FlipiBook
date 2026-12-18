import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Filter,
  ArrowUpDown,
  ChevronDown,
  SlidersHorizontal,
  X,
  Loader2
} from 'lucide-react';
import SubscriptionDetailsModal from './SubscriptionDetailsModal';
import apiClient from '../../../../services/apiClient';
import { updateUserSubscription } from '../../../../services/api/usersApi';
import { useAdmin } from '../../../../context/AdminContext';

const formatDate = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatInr = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

export default function SubscriptionsTab({
  user,
  subscription = null,
  transactions = [],
  subscriptionEvents = [],
  onSubscriptionUpdated
}) {
  const { showToast } = useAdmin();

  const [dbPlans, setDbPlans] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortOrder, setSortOrder] = useState('Newest First');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [selectedSub, setSelectedSub] = useState(null);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .get('/api/payment/plans')
      .then((res) => {
        if (!cancelled && Array.isArray(res?.data?.plans)) {
          setDbPlans(res.data.plans);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Admin "Manage Plan & Quota" modal state
  const [manageOpen, setManageOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formState, setFormState] = useState({
    planId: subscription?.planId || user?.planId || '',
    billingCycle: subscription?.billingCycle || 'monthly',
    status: subscription?.status || 'active',
    bonusStorageMB: Math.round((subscription?.storageQuota?.bonusStorage || 0) / (1024 * 1024)),
    expireImmediately: false,
    reason: 'Updated by Admin from User Management'
  });

  const openManageModal = () => {
    const defaultPlanId = subscription?.planId || user?.planId || dbPlans[0]?.planId || '';
    setFormState({
      planId: defaultPlanId,
      billingCycle: subscription?.billingCycle || 'monthly',
      status: subscription?.status || 'active',
      bonusStorageMB: Math.round((subscription?.storageQuota?.bonusStorage || 0) / (1024 * 1024)),
      expireImmediately: false,
      reason: 'Updated by Admin from User Management'
    });
    setManageOpen(true);
  };

  const handleSaveSubscription = async (e) => {
    e.preventDefault();
    const targetId = user?._id || user?.userID;
    if (!targetId) return;

    try {
      setSaving(true);
      const res = await updateUserSubscription(targetId, {
        ...formState,
        bonusStorageMB: Number(formState.bonusStorageMB || 0)
      });
      showToast(res?.message || 'Subscription updated successfully', 'success');
      setManageOpen(false);
      await onSubscriptionUpdated?.();
    } catch (err) {
      showToast(err?.response?.data?.message || err.message || 'Failed to update subscription', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Combine live subscription + immutable event ledger into displayable subscription history
  const subscriptions = useMemo(() => {
    const rows = [];
    if (subscription) {
      const cycleLabel =
        subscription.billingCycle === 'yearly'
          ? 'Yearly'
          : subscription.billingCycle === 'free'
          ? 'Forever'
          : subscription.billingCycle === 'lifetime'
          ? 'Lifetime'
          : 'Monthly';
      const latestPaidTx = transactions.find((t) => t.status === 'success');
      rows.push({
        id: String(subscription._id).slice(-8).toUpperCase(),
        plan: subscription.planName || subscription.planId || 'Bronze',
        planDisplay: `${subscription.planName || subscription.planId || 'Bronze'} Plan`,
        duration: cycleLabel,
        startDate: formatDate(subscription.startDate),
        endDate: subscription.endDate ? formatDate(subscription.endDate) : '-',
        amount: latestPaidTx ? formatInr(latestPaidTx.amount) : '₹0',
        paymentAmount: 'Subscription Amount',
        status: subscription.status ? subscription.status.charAt(0).toUpperCase() + subscription.status.slice(1) : 'Active',
        nextRenewalDate: subscription.endDate ? formatDate(subscription.endDate) : '-',
        autoRenewal: subscription.autoRenew ? 'Enabled' : 'Disabled',
        transactionId: subscription.paymentGateway?.subscriptionId || '-',
        paymentMethod: subscription.paymentGateway?.method || subscription.paymentGateway?.provider || 'Free',
        paymentStatus: 'Active',
        invoiceAvailable: Boolean(latestPaidTx)
      });
    }

    subscriptionEvents.forEach((ev, idx) => {
      if (idx === 0 && subscription && (ev.toPlanId === subscription.planId)) return;
      const cycleLabel =
        ev.billingCycle === 'yearly'
          ? 'Yearly'
          : ev.billingCycle === 'free'
          ? 'Forever'
          : 'Monthly';
      rows.push({
        id: String(ev._id || idx).slice(-8).toUpperCase(),
        plan: ev.metadata?.newPlanName || ev.toPlanId || '-',
        planDisplay: `${ev.metadata?.newPlanName || ev.toPlanId || 'Plan'} (${ev.eventType})`,
        duration: cycleLabel,
        startDate: formatDate(ev.createdAt),
        endDate: '-',
        amount: formatInr(ev.amount),
        paymentAmount: ev.reason || ev.eventType,
        status: ev.eventType === 'CANCELED' || ev.eventType === 'PAYMENT_FAILED' ? 'Expired' : 'Active',
        nextRenewalDate: '-',
        autoRenewal: 'Disabled',
        transactionId: ev.transactionRef ? String(ev.transactionRef).slice(-8).toUpperCase() : '-',
        paymentMethod: ev.metadata?.gatewayProvider || ev.actorRole || 'System',
        paymentStatus: ev.eventType,
        invoiceAvailable: Boolean(ev.transactionRef)
      });
    });

    return rows;
  }, [subscription, transactions, subscriptionEvents]);

  const totalSpend = useMemo(
    () =>
      transactions
        .filter((t) => t.status === 'success')
        .reduce((acc, t) => acc + Number(t.amount || 0), 0),
    [transactions]
  );

  const filteredSubscriptions = useMemo(() => {
    const list = subscriptions.filter((s) => {
      if (statusFilter !== 'All' && s.status.toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          s.plan.toLowerCase().includes(q) ||
          s.duration.toLowerCase().includes(q) ||
          s.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
    if (sortOrder === 'Oldest First') return [...list].reverse();
    if (sortOrder === 'Plan (A-Z)') return [...list].sort((a, b) => a.plan.localeCompare(b.plan));
    return list;
  }, [subscriptions, statusFilter, searchQuery, sortOrder]);

  return (
    <div className="space-y-[1vw] font-sans">
      {/* Top Header Card */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[1.1vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-[0.9vw]">
        <div className="flex items-start justify-between gap-[1vw] flex-wrap">
          <div>
            <h2 className="text-[1.1vw] font-semibold text-slate-900 tracking-tight leading-none">Subscription &amp; Entitlements</h2>
            <p className="text-[0.76vw] text-slate-500 mt-[0.25vw] leading-tight">
              Live database subscription, storage quota ({subscription?.storageQuota?.formattedStorage || '100 MB'}), and audit events.
            </p>
          </div>

          <div className="flex items-center gap-[0.55vw] flex-wrap">
            <span className="inline-flex items-center text-[0.74vw] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Total Spend : {formatInr(totalSpend)}
            </span>
            <span className="inline-flex items-center text-[0.74vw] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Current Plan : {subscription?.planName || user?.plan || 'Bronze'}
            </span>
            <span className="inline-flex items-center text-[0.74vw] font-medium text-[#F05338] bg-orange-50 border border-orange-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Records : {String(subscriptions.length).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={openManageModal}
              className="inline-flex items-center gap-[0.4vw] px-[0.95vw] py-[0.35vw] rounded-[0.45vw] bg-[#F05338] hover:bg-[#d94229] text-white text-[0.74vw] font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <SlidersHorizontal size="0.82vw" />
              <span>Manage Plan / Quota</span>
            </button>
          </div>
        </div>

        {/* Search, Filter by, Sort by Controls */}
        <div className="flex items-center justify-between gap-[0.8vw] pt-[0.1vw]">
          <div className="relative w-full max-w-[20vw]">
            <Search
              size="0.9vw"
              className="absolute left-[0.8vw] top-1/2 -translate-y-1/2 text-[#F05338] pointer-events-none"
            />
            <input
              type="text"
              placeholder="Search subscriptions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-[2.3vw] pr-[0.9vw] py-[0.44vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.76vw] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all shadow-xs"
            />
          </div>

          <div className="flex items-center gap-[0.65vw]">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setFilterOpen(!filterOpen);
                  setSortOpen(false);
                }}
                className={`inline-flex items-center gap-[0.45vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] rounded-[0.55vw] transition-all cursor-pointer shadow-xs select-none ${
                  filterOpen
                    ? 'border-[#F05338] ring-2 ring-[#F05338]/20 text-slate-800'
                    : 'border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Filter size="0.82vw" className="text-[#F05338]" />
                <span className="text-slate-500 font-normal">Status:</span>
                <span className="font-medium text-slate-800">{statusFilter}</span>
                <ChevronDown size="0.75vw" className="text-slate-400 ml-[0.1vw]" />
              </button>

              {filterOpen && (
                <div className="absolute right-0 mt-[0.4vw] w-[10vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.35vw] px-[0.3vw] z-30 text-[0.76vw]">
                  {['All', 'Active', 'Expired', 'Canceled'].map((opt) => (
                    <button
                      key={opt}
                      onClick={() => {
                        setStatusFilter(opt);
                        setFilterOpen(false);
                      }}
                      className={`w-full text-left px-[0.8vw] py-[0.4vw] rounded-[0.4vw] transition-colors cursor-pointer ${
                        statusFilter === opt ? 'text-[#F05338] font-medium bg-orange-50/60' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setSortOpen(!sortOpen);
                  setFilterOpen(false);
                }}
                className={`inline-flex items-center gap-[0.45vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] rounded-[0.55vw] transition-all cursor-pointer shadow-xs select-none ${
                  sortOpen
                    ? 'border-[#F05338] ring-2 ring-[#F05338]/20 text-slate-800'
                    : 'border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <ArrowUpDown size="0.82vw" className="text-[#F05338]" />
                <span className="text-slate-500 font-normal">Sort:</span>
                <span className="font-medium text-slate-800">{sortOrder}</span>
                <ChevronDown size="0.75vw" className="text-slate-400 ml-[0.1vw]" />
              </button>

              {sortOpen && (
                <div className="absolute right-0 mt-[0.4vw] w-[11vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.35vw] px-[0.3vw] z-30 text-[0.76vw]">
                  {['Newest First', 'Oldest First', 'Plan (A-Z)'].map((opt) => (
                    <button
                      key={opt}
                      onClick={() => {
                        setSortOrder(opt);
                        setSortOpen(false);
                      }}
                      className={`w-full text-left px-[0.8vw] py-[0.4vw] rounded-[0.4vw] transition-colors cursor-pointer ${
                        sortOrder === opt ? 'text-[#F05338] font-medium bg-orange-50/60' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Subscription Table */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <table className="w-full text-left border-collapse text-[0.76vw]">
          <thead>
            <tr className="bg-slate-50/95 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
              <th className="py-[0.75vw] px-[1.2vw] font-semibold">Plan</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Duration</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Start Date</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">End Date</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Amount</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold text-center">Status</th>
              <th className="py-[0.75vw] px-[1.2vw] font-semibold text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
            {filteredSubscriptions.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-[3vw] text-center text-slate-500">
                  No subscription records yet. Use &ldquo;Manage Plan / Quota&rdquo; above to assign a plan.
                </td>
              </tr>
            ) : (
              filteredSubscriptions.map((sub, index) => (
                <tr key={sub.id || index} className="hover:bg-slate-50/70 transition-colors duration-150">
                  <td className="py-[0.8vw] px-[1.2vw] font-medium text-slate-900">{sub.plan}</td>
                  <td className="py-[0.8vw] px-[1vw] text-slate-600">{sub.duration}</td>
                  <td className="py-[0.8vw] px-[1vw] text-slate-600">{sub.startDate}</td>
                  <td className="py-[0.8vw] px-[1vw] text-slate-600">{sub.endDate}</td>
                  <td className="py-[0.8vw] px-[1vw] font-medium text-slate-800">{sub.amount}</td>
                  <td className="py-[0.8vw] px-[1vw] text-center">
                    {sub.status === 'Active' ? (
                      <span className="inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                        Active
                      </span>
                    ) : (
                      <span className="inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-amber-50 text-amber-700 border border-amber-200/60">
                        {sub.status}
                      </span>
                    )}
                  </td>
                  <td className="py-[0.8vw] px-[1.2vw] text-center">
                    <button
                      onClick={() => setSelectedSub(sub)}
                      className="inline-flex items-center gap-[0.3vw] px-[0.95vw] py-[0.35vw] rounded-[0.45vw] bg-orange-50 text-[#F05338] hover:bg-orange-100/80 transition text-[0.72vw] font-medium cursor-pointer"
                    >
                      <span>View</span>
                      <svg
                        className="w-[0.78vw] h-[0.78vw] text-[#F05338] stroke-[2.2]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <line x1="7" y1="17" x2="17" y2="7" />
                        <polyline points="7 7 17 7 17 17" />
                      </svg>
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Subscription Details Modal */}
      {selectedSub && (
        <SubscriptionDetailsModal
          subscription={selectedSub}
          onClose={() => setSelectedSub(null)}
        />
      )}

      {/* Admin Manage Plan & Quota Modal */}
      {manageOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-[1.11vw]">
          <div className="bg-white rounded-[0.8vw] border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-[1.39vw] py-[1.11vw] border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-[1.1vw] font-bold text-slate-900">Manage User Plan &amp; Quota</h3>
                <p className="text-[0.8vw] text-slate-500 mt-0.5">{user?.emailId || user?.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setManageOpen(false)}
                className="p-[0.42vw] rounded-[0.55vw] text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-[1.11vw] h-[1.11vw]" />
              </button>
            </div>

            <form onSubmit={handleSaveSubscription} className="p-[1.39vw] space-y-[1.11vw] text-[0.95vw]">
              {(() => {
                const selectedPlanDoc = dbPlans.find((p) => p.planId === formState.planId);
                const isSelectedFree =
                  selectedPlanDoc
                    ? Number(selectedPlanDoc.price) === 0 || selectedPlanDoc.billingCycle === 'free'
                    : false;
                return (
                  <>
                    <div>
                      <label className="block text-[0.8vw] font-semibold text-slate-700 mb-[0.28vw]">Subscription Plan</label>
                      <select
                        value={formState.planId}
                        onChange={(e) => setFormState((s) => ({ ...s, planId: e.target.value }))}
                        className="w-full px-[0.83vw] py-[0.56vw] border border-slate-300 rounded-[0.55vw] text-[0.95vw] focus:outline-none focus:border-[#F05338]"
                      >
                        {dbPlans.map((plan) => (
                          <option key={plan.planId} value={plan.planId}>
                            {plan.name} (
                            {Number(plan.price) === 0
                              ? 'Free'
                              : `₹${Number(plan.price || 0).toLocaleString('en-IN')}/mo`}
                            ) — {plan.storage?.formattedStorage || '100 MB'}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-[0.83vw]">
                      <div>
                        <label className="block text-[0.8vw] font-semibold text-slate-700 mb-[0.28vw]">Billing Cycle</label>
                        <select
                          value={isSelectedFree ? 'free' : formState.billingCycle}
                          disabled={isSelectedFree}
                          onChange={(e) => setFormState((s) => ({ ...s, billingCycle: e.target.value }))}
                          className="w-full px-[0.83vw] py-[0.56vw] border border-slate-300 rounded-[0.55vw] text-[0.95vw] focus:outline-none focus:border-[#F05338] disabled:bg-slate-100"
                        >
                          <option value="monthly">Monthly</option>
                          <option value="yearly">Yearly</option>
                          <option value="lifetime">Lifetime</option>
                          <option value="free">Free</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[0.8vw] font-semibold text-slate-700 mb-[0.28vw]">Status</label>
                        <select
                          value={formState.status}
                          onChange={(e) => setFormState((s) => ({ ...s, status: e.target.value }))}
                          className="w-full px-[0.83vw] py-[0.56vw] border border-slate-300 rounded-[0.55vw] text-[0.95vw] focus:outline-none focus:border-[#F05338]"
                        >
                          <option value="active">Active</option>
                          <option value="trialing">Trialing</option>
                          <option value="expired">Expired</option>
                          <option value="canceled">Canceled</option>
                        </select>
                      </div>
                    </div>
                  </>
                );
              })()}

              <div>
                <label className="block text-[0.8vw] font-semibold text-slate-700 mb-[0.28vw]">Bonus Storage (MB)</label>
                <input
                  type="number"
                  min={0}
                  value={formState.bonusStorageMB}
                  onChange={(e) => setFormState((s) => ({ ...s, bonusStorageMB: e.target.value }))}
                  className="w-full px-[0.83vw] py-[0.56vw] border border-slate-300 rounded-[0.55vw] text-[0.95vw] focus:outline-none focus:border-[#F05338]"
                />
              </div>

              <label className="flex items-center gap-[0.56vw] text-[0.8vw] font-medium text-red-700 bg-red-50 border border-red-200 rounded-[0.55vw] px-[0.83vw] py-[0.56vw] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(formState.expireImmediately)}
                  onChange={(e) =>
                    setFormState((s) => ({
                      ...s,
                      expireImmediately: e.target.checked,
                      status: e.target.checked ? 'expired' : 'active'
                    }))
                  }
                  className="rounded border-red-300 text-[#F05338]"
                />
                <span>Expire subscription immediately (locks paid edits &amp; triggers user renewal notice)</span>
              </label>

              <div>
                <label className="block text-[0.8vw] font-semibold text-slate-700 mb-[0.28vw]">Audit Reason</label>
                <input
                  type="text"
                  value={formState.reason}
                  onChange={(e) => setFormState((s) => ({ ...s, reason: e.target.value }))}
                  className="w-full px-[0.83vw] py-[0.56vw] border border-slate-300 rounded-[0.55vw] text-[0.95vw] focus:outline-none focus:border-[#F05338]"
                />
              </div>

              <div className="flex justify-end gap-[0.56vw] pt-[0.56vw]">
                <button
                  type="button"
                  onClick={() => setManageOpen(false)}
                  className="px-[1.11vw] py-[0.56vw] rounded-[0.55vw] border border-slate-200 text-slate-700 font-medium hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-[0.42vw] px-[1.11vw] py-[0.56vw] rounded-[0.55vw] bg-[#F05338] hover:bg-[#d94229] text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-[0.97vw] h-[0.97vw] animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
