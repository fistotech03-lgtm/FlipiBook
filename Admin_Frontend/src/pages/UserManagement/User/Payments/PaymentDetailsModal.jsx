import React from 'react';
import { X, Receipt } from 'lucide-react';

export default function PaymentDetailsModal({ transaction, onClose }) {
  if (!transaction) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-[1.11vw]">
      <div className="bg-white rounded-[1.1vw] shadow-2xl border border-gray-100 w-[47.22vw] max-w-[95vw] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="p-[2.22vw] space-y-[1.94vw]">
          {/* Modal Header */}
          <div className="flex items-center justify-between pb-[1.39vw] border-b border-gray-100">
            <div className="flex items-center gap-[1.11vw]">
              <div className="w-[3.89vw] h-[3.89vw] rounded-full bg-red-50 border border-red-100 flex items-center justify-center text-[#ec5137] shrink-0">
                <Receipt size={26} />
              </div>
              <div>
                <h3 className="text-[1.4vw] font-semibold text-gray-900 leading-snug">
                  Transaction Details
                </h3>
                <p className="text-[0.95vw] text-gray-400 mt-[0.28vw]">
                  {transaction.id} · {transaction.date}
                </p>
              </div>
            </div>

            <span
              className={`inline-flex items-center text-[0.95vw] font-semibold px-[1.11vw] py-[0.42vw] rounded-full border ${
                transaction.status === 'Success'
                  ? 'text-[#16a34a] bg-[#f0fdf4] border-[#bbf7d0]'
                  : transaction.status === 'Pending'
                  ? 'text-[#d97706] bg-[#fef3c7] border-[#fde68a]'
                  : 'text-[#ef4444] bg-[#fee2e2] border-[#fecaca]'
              }`}
            >
              {transaction.status}
            </span>
          </div>

          {/* Transaction Basic Information */}
          <div className="grid grid-cols-2 gap-x-8 gap-y-4 text-[0.95vw] pt-[0.28vw]">
            <div>
              <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Payment For</span>
              <span className="font-semibold text-gray-900 text-[1.1vw]">{transaction.paymentFor}</span>
            </div>
            <div>
              <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Payment Method</span>
              <span className="font-semibold text-gray-900 text-[1.1vw]">{transaction.method}</span>
            </div>
            <div>
              <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Payment Amount</span>
              <span className="font-semibold text-gray-900 text-[1.1vw]">{transaction.amount || '₹8,000'}</span>
            </div>
            <div>
              <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Payment Date</span>
              <span className="font-semibold text-gray-900 text-[1.1vw]">{transaction.paymentDate || '11 Nov 2026'}</span>
            </div>
          </div>

          {/* Refund Information Section (Shown for Refunded or all with details) */}
          <div className="space-y-[1.11vw] pt-[0.83vw] border-t border-gray-100">
            <div className="flex items-center justify-between">
              <h4 className="text-[1.1vw] font-semibold text-[#ec5137] uppercase tracking-wide">
                Refund Information
              </h4>
              <span className="inline-flex items-center text-[0.8vw] font-semibold text-[#16a34a] bg-[#f0fdf4] border border-[#bbf7d0] px-[0.83vw] py-[0.28vw] rounded-full">
                {transaction.refundStatus || 'Completed'}
              </span>
            </div>

            <div className="text-[0.95vw]">
              <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Refund Amount</span>
              <span className="text-[1.4vw] font-semibold text-[#16a34a]">
                {transaction.refundAmount || '₹8,000'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-8 gap-y-4 text-[0.95vw]">
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Refund ID</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{transaction.refundId || 'REF001'}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Refund Date</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{transaction.refundDate || '12 Nov 2026'}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Refund Method</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{transaction.refundMethod || 'Original UPI'}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Refund Type</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{transaction.refundType || 'Full Refund'}</span>
              </div>
            </div>

            <div className="text-[0.95vw] pt-[0.28vw]">
              <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Refund Reason</span>
              <span className="font-semibold text-gray-900 text-[1.1vw]">{transaction.refundReason || 'Project Cancelled'}</span>
            </div>
          </div>

          {/* Close Button Bottom Right */}
          <div className="flex justify-end pt-[1.11vw] border-t border-gray-100">
            <button
              onClick={onClose}
              className="inline-flex items-center gap-[0.56vw] text-[0.95vw] font-semibold text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 hover:text-gray-900 px-[1.67vw] py-[0.69vw] rounded-[0.8vw] shadow-sm transition cursor-pointer"
            >
              <X size={18} className="text-gray-500" />
              <span>Close</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
