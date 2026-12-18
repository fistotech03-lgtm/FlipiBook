import React from 'react';
import { X, FileText, Repeat } from 'lucide-react';

export default function SubscriptionDetailsModal({ subscription, onClose }) {
  if (!subscription) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-[1.11vw]">
      <div className="bg-white rounded-[1.1vw] shadow-2xl border border-gray-100 w-[47.22vw] max-w-[95vw] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="p-[2.22vw] space-y-[1.94vw]">
          {/* Modal Header */}
          <div className="flex items-center justify-between pb-[1.39vw] border-b border-gray-100">
            <div className="flex items-center gap-[1.11vw]">
              <div className="w-[3.89vw] h-[3.89vw] rounded-full bg-red-50 border border-red-100 flex items-center justify-center text-[#ec5137] shrink-0">
                <Repeat size={26} />
              </div>
              <div>
                <h3 className="text-[1.4vw] font-semibold text-gray-900 leading-snug">
                  Subscription Details
                </h3>
                <p className="text-[0.95vw] text-gray-400 mt-[0.28vw]">
                  {subscription.id} · {subscription.planDisplay || subscription.plan}
                </p>
              </div>
            </div>

            <span className="inline-flex items-center text-[0.95vw] font-semibold text-[#16a34a] bg-[#f0fdf4] border border-[#bbf7d0] px-[1.11vw] py-[0.42vw] rounded-full">
              {subscription.status}
            </span>
          </div>

          {/* Plan Information Section */}
          <div className="space-y-[1.11vw]">
            <h4 className="text-[1.1vw] font-semibold text-[#ec5137] uppercase tracking-wide">
              Plan Information
            </h4>
            <div className="grid grid-cols-2 gap-x-8 gap-y-4 text-[0.95vw]">
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Plan Name</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{subscription.plan}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Billing Cycle</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{subscription.duration}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Payment Amount</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{subscription.paymentAmount}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Subscription Status</span>
                <span className="inline-flex items-center text-[0.8vw] font-semibold text-[#16a34a] bg-[#f0fdf4] border border-[#bbf7d0] px-[0.83vw] py-[0.28vw] rounded-full mt-0.5">
                  {subscription.status}
                </span>
              </div>
            </div>
          </div>

          {/* Subscription Period Section */}
          <div className="space-y-[1.11vw] pt-[0.28vw]">
            <h4 className="text-[1.1vw] font-semibold text-[#ec5137] uppercase tracking-wide">
              Subscription Period
            </h4>
            <div className="grid grid-cols-2 gap-x-8 gap-y-4 text-[0.95vw]">
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Start Date</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{subscription.startDate}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">End Date</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{subscription.endDate}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Next Renewal Date</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{subscription.nextRenewalDate}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Auto Renewal</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{subscription.autoRenewal}</span>
              </div>
            </div>
          </div>

          {/* Payment Information Section */}
          <div className="space-y-[1.11vw] pt-[0.28vw]">
            <h4 className="text-[1.1vw] font-semibold text-[#ec5137] uppercase tracking-wide">
              Payment Information
            </h4>
            <div className="grid grid-cols-2 gap-x-8 gap-y-4 text-[0.95vw]">
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Transaction ID</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{subscription.transactionId}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Payment Method</span>
                <span className="font-semibold text-gray-900 text-[1.1vw]">{subscription.paymentMethod}</span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Payment Status</span>
                <span className="inline-flex items-center text-[0.8vw] font-semibold text-[#16a34a] bg-[#f0fdf4] border border-[#bbf7d0] px-[0.83vw] py-[0.28vw] rounded-full mt-0.5">
                  {subscription.paymentStatus}
                </span>
              </div>
              <div>
                <span className="block text-gray-400 mb-[0.28vw] font-medium text-[0.8vw]">Invoice</span>
                <div className="flex items-center gap-[0.56vw] mt-[0.28vw]">
                  <span className="inline-flex items-center gap-[0.42vw] text-red-500 font-semibold text-[0.95vw]">
                    <FileText size={18} />
                    <span>Invoice</span>
                  </span>
                  <button className="text-[0.95vw] text-[#2563eb] hover:underline font-semibold cursor-pointer">
                    View
                  </button>
                </div>
              </div>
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
