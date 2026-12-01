import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  ArrowUpDown,
  ChevronDown
} from 'lucide-react';
import SubscriptionDetailsModal from './SubscriptionDetailsModal';

export default function SubscriptionsTab({ user }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortOrder, setSortOrder] = useState('Newest First');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [selectedSub, setSelectedSub] = useState(null);

  // Default subscriptions matching Image 1
  const subscriptions = [
    {
      id: 'SUB-001',
      plan: 'Premium',
      planDisplay: 'Premium Plan',
      duration: 'Yearly',
      startDate: '14 Oct 2026',
      endDate: '14 Oct 2027',
      amount: '₹4,999',
      paymentAmount: 'Subscription Amount',
      status: 'Active',
      nextRenewalDate: '14 Oct 2027',
      autoRenewal: 'Enabled',
      transactionId: '14 Oct 2027', // Matching Image 2
      paymentMethod: 'UPI',
      paymentStatus: 'Successful',
      invoiceAvailable: true
    },
    {
      id: 'SUB-002',
      plan: 'Premium',
      planDisplay: 'Premium Plan',
      duration: 'Yearly',
      startDate: '14 Oct 2025',
      endDate: '14 Oct 2026',
      amount: '₹4,999',
      paymentAmount: 'Subscription Amount',
      status: 'Expired',
      nextRenewalDate: '14 Oct 2026',
      autoRenewal: 'Disabled',
      transactionId: 'TXN-884210',
      paymentMethod: 'UPI',
      paymentStatus: 'Successful',
      invoiceAvailable: true
    },
    {
      id: 'SUB-003',
      plan: 'Basic',
      planDisplay: 'Basic Plan',
      duration: 'Monthly',
      startDate: '14 Sep 2025',
      endDate: '14 Oct 2025',
      amount: '₹499',
      paymentAmount: 'Subscription Amount',
      status: 'Expired',
      nextRenewalDate: '14 Oct 2025',
      autoRenewal: 'Disabled',
      transactionId: 'TXN-761298',
      paymentMethod: 'Card',
      paymentStatus: 'Successful',
      invoiceAvailable: true
    },
    {
      id: 'SUB-004',
      plan: 'FB004',
      planDisplay: 'Lifetime Plan',
      duration: 'Lifetime',
      startDate: '10 Aug 2025',
      endDate: '-',
      amount: '₹0',
      paymentAmount: 'Subscription Amount',
      status: 'Expired',
      nextRenewalDate: '-',
      autoRenewal: 'Disabled',
      transactionId: 'TXN-554190',
      paymentMethod: 'Promotional',
      paymentStatus: 'Successful',
      invoiceAvailable: true
    }
  ];

  const filteredSubscriptions = useMemo(() => {
    const list = subscriptions.filter((s) => {
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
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
        {/* Title & Counters */}
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-[1.1vw] font-semibold text-slate-900 tracking-tight leading-none">Subscription History</h2>
            <p className="text-[0.76vw] text-slate-500 mt-[0.25vw] leading-tight">All subscription history by this user.</p>
          </div>

          <div className="flex items-center gap-[0.55vw]">
            <span className="inline-flex items-center text-[0.74vw] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Total Spend : ₹14,997
            </span>
            <span className="inline-flex items-center text-[0.74vw] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Active Plans : {String(subscriptions.filter((s) => s.status === 'Active').length).padStart(2, '0')}
            </span>
            <span className="inline-flex items-center text-[0.74vw] font-medium text-[#F05338] bg-orange-50 border border-orange-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Total Subscriptions : {String(subscriptions.length).padStart(2, '0')}
            </span>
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
            {/* Filter Dropdown */}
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
                  {['All', 'Active', 'Expired'].map((opt) => (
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

            {/* Sort Dropdown */}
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
                  No subscriptions found.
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
                        Expired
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
    </div>
  );
}
