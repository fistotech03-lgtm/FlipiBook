import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  ArrowUpDown,
  ChevronDown,
  FileText
} from 'lucide-react';
import PaymentDetailsModal from './PaymentDetailsModal';

const formatDate = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatInr = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`;

const normalizeStatusLabel = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'success') return 'Success';
  if (s === 'pending') return 'Pending';
  if (s === 'refunded') return 'Refunded';
  if (s === 'failed') return 'Failed';
  return status || 'Pending';
};

export default function PaymentsTab({ user, transactions: rawTransactions = [] }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortOrder, setSortOrder] = useState('Newest First');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [selectedTxn, setSelectedTxn] = useState(null);

  const transactions = useMemo(
    () =>
      (rawTransactions || []).map((tx) => ({
        _id: tx._id,
        id: tx.gatewayTransactionId || tx.gatewayOrderId || String(tx._id).slice(-8).toUpperCase(),
        paymentFor: `${tx.planName || tx.planId || 'Plan'} (${tx.billingCycle === 'yearly' ? 'Yearly' : 'Monthly'})`,
        date: formatDate(tx.createdAt),
        method: tx.paymentMethod || tx.paymentGateway || 'Razorpay',
        status: normalizeStatusLabel(tx.status),
        invoiceNo: tx.invoiceNumber || '-',
        amount: formatInr(tx.amount),
        rawAmount: Number(tx.amount || 0),
        paymentDate: formatDate(tx.createdAt),
        refundStatus: tx.refundInfo?.status === 'completed' ? 'Completed' : 'None',
        refundAmount: formatInr(tx.refundInfo?.refundAmount || 0),
        rawRefundAmount: Number(tx.refundInfo?.refundAmount || 0),
        refundId: tx.refundInfo?.refundId || '-',
        refundDate: formatDate(tx.refundInfo?.refundedAt),
        refundMethod: tx.refundInfo?.refundMethod || '-',
        refundType: tx.refundInfo?.status === 'completed' ? 'Full Refund' : '-',
        refundReason: tx.refundInfo?.refundReason || '-'
      })),
    [rawTransactions]
  );

  const totalPaidAmt = useMemo(
    () => transactions.filter((t) => t.status === 'Success').reduce((acc, t) => acc + t.rawAmount, 0),
    [transactions]
  );
  const totalRefundedAmt = useMemo(
    () => transactions.filter((t) => t.status === 'Refunded').reduce((acc, t) => acc + (t.rawRefundAmount || t.rawAmount), 0),
    [transactions]
  );

  const renderStatusBadge = (status) => {
    switch (status) {
      case 'Success':
        return (
          <span className="inline-flex items-center text-[0.7vw] font-semibold text-[#16a34a] bg-[#f0fdf4] px-[0.75vw] py-[0.2vw] rounded-full">
            Success
          </span>
        );
      case 'Pending':
        return (
          <span className="inline-flex items-center text-[0.7vw] font-semibold text-[#d97706] bg-[#fef3c7] px-[0.75vw] py-[0.2vw] rounded-full">
            Pending
          </span>
        );
      case 'Refunded':
        return (
          <span className="inline-flex items-center text-[0.7vw] font-semibold text-[#ef4444] bg-[#fee2e2] px-[0.75vw] py-[0.2vw] rounded-full">
            Refunded
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center text-[0.7vw] font-semibold text-gray-600 bg-gray-100 px-[0.75vw] py-[0.2vw] rounded-full">
            {status}
          </span>
        );
    }
  };

  const filteredTransactions = useMemo(() => {
    const list = transactions.filter((txn) => {
      if (statusFilter !== 'All' && txn.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          txn.id.toLowerCase().includes(q) ||
          txn.paymentFor.toLowerCase().includes(q) ||
          txn.invoiceNo.toLowerCase().includes(q) ||
          txn.method.toLowerCase().includes(q)
        );
      }
      return true;
    });
    if (sortOrder === 'Oldest First') return [...list].reverse();
    return list;
  }, [transactions, statusFilter, searchQuery, sortOrder]);

  return (
    <div className="space-y-[1vw] font-sans">
      {/* Top Header Card */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[1.1vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-[0.9vw]">
        {/* Title & Counters */}
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-[1.1vw] font-semibold text-slate-900 tracking-tight leading-none">Payment Transaction History</h2>
            <p className="text-[0.76vw] text-slate-500 mt-[0.25vw] leading-tight">All payment transactions by this user.</p>
          </div>

          <div className="flex items-center gap-[0.55vw] flex-wrap">
            <span className="inline-flex items-center text-[0.74vw] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Total Amt Paid : {formatInr(totalPaidAmt)}
            </span>
            <span className="inline-flex items-center text-[0.74vw] font-medium text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Transactions : {String(transactions.length).padStart(2, '0')}
            </span>
            <span className="inline-flex items-center text-[0.74vw] font-medium text-amber-700 bg-amber-50 border border-amber-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Pending : {String(transactions.filter((t) => t.status === 'Pending').length).padStart(2, '0')}
            </span>
            <span className="inline-flex items-center text-[0.74vw] font-medium text-[#F05338] bg-orange-50 border border-orange-200/70 px-[0.8vw] py-[0.28vw] rounded-[0.45vw]">
              Refunded : {formatInr(totalRefundedAmt)}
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
              placeholder="Search transactions..."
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
                  {['All', 'Success', 'Pending', 'Refunded'].map((opt) => (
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
                  {['Newest First', 'Oldest First'].map((opt) => (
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

      {/* Payment Transactions Table */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <table className="w-full text-left border-collapse text-[0.76vw]">
          <thead>
            <tr className="bg-slate-50/95 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
              <th className="py-[0.75vw] px-[1.2vw] font-semibold">Transaction ID</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Payment For</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Date</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Method</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold text-center">Status</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Invoice No</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Invoice</th>
              <th className="py-[0.75vw] px-[1.2vw] font-semibold text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
            {filteredTransactions.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-[3vw] text-center text-slate-500">
                  No transactions found.
                </td>
              </tr>
            ) : (
              filteredTransactions.map((txn) => (
                <tr key={txn.id} className="hover:bg-slate-50/70 transition-colors duration-150">
                  <td className="py-[0.8vw] px-[1.2vw] font-medium text-slate-900">{txn.id}</td>
                  <td className="py-[0.8vw] px-[1vw] text-slate-600">{txn.paymentFor}</td>
                  <td className="py-[0.8vw] px-[1vw] text-slate-600">{txn.date}</td>
                  <td className="py-[0.8vw] px-[1vw] text-slate-600">{txn.method}</td>
                  <td className="py-[0.8vw] px-[1vw] text-center">
                    {txn.status === 'Success' ? (
                      <span className="inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                        Success
                      </span>
                    ) : txn.status === 'Pending' ? (
                      <span className="inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-amber-50 text-amber-700 border border-amber-200/60">
                        Pending
                      </span>
                    ) : (
                      <span className="inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-red-50 text-red-700 border border-red-200/60">
                        {txn.status}
                      </span>
                    )}
                  </td>
                  <td className="py-[0.8vw] px-[1vw] text-slate-600">{txn.invoiceNo}</td>
                  <td className="py-[0.8vw] px-[1vw]">
                    <button className="inline-flex items-center gap-[0.3vw] text-[#F05338] hover:underline font-medium cursor-pointer">
                      <FileText size="0.8vw" className="text-[#F05338]" />
                      <span className="text-[0.72vw]">Download PDF</span>
                    </button>
                  </td>
                  <td className="py-[0.8vw] px-[1.2vw] text-center">
                    <button
                      onClick={() => setSelectedTxn(txn)}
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

      {/* Transaction Details Modal */}
      {selectedTxn && (
        <PaymentDetailsModal
          transaction={selectedTxn}
          onClose={() => setSelectedTxn(null)}
        />
      )}
    </div>
  );
}
