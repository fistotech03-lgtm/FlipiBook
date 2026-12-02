import React from 'react';
import { Icon } from '@iconify/react';

const STATUS_BADGES = {
  success: { label: 'Paid', cls: 'bg-[#DCFCE7] text-[#16A34A]' },
  pending: { label: 'Pending', cls: 'bg-amber-50 text-amber-700' },
  failed: { label: 'Failed', cls: 'bg-red-50 text-red-600' },
  refunded: { label: 'Refunded', cls: 'bg-gray-100 text-gray-600' }
};

const InvoiceHistory = ({ invoices = [], isLoading = false, onDownload, onViewAll }) => {

  return (
    <div className="w-full bg-white border border-gray-100 rounded-[0.9vw] p-[1.3vw] shadow-xs mb-[1.3vw]">
      {/* Header: Icon + Title, Subtitle, Filter Dropdown, and View All link */}
      <div className="flex items-start justify-between gap-[1vw] mb-[1.2vw]">
        <div>
          <div className="flex items-center gap-[0.55vw] mb-[0.2vw]">
            <Icon icon="solar:document-bold" className="w-[1.1vw] h-[1.1vw] text-[#EC5137]" />
            <h2 className="text-[0.92vw] font-bold text-gray-900">Invoice History</h2>
          </div>
          <p className="text-[0.72vw] text-gray-400 pl-[1.65vw] font-normal">
            View and download your past invoices
          </p>
        </div>

        {/* Right Controls: Filter Dropdown & View All */}
        <div className="flex items-center gap-[0.9vw]">
          <div className="relative">
            <button
              type="button"
              className="h-[2.15vw] flex items-center justify-between gap-[0.6vw] bg-white border border-gray-200 hover:border-gray-300 px-[0.85vw] rounded-[0.55vw] text-[0.78vw] font-medium text-gray-700 transition-colors shadow-xs cursor-pointer"
            >
              <span>All Invoices</span>
              <Icon icon="lucide:chevron-down" className="w-[0.85vw] h-[0.85vw] text-gray-500" strokeWidth="2" />
            </button>
          </div>

          <button
            type="button"
            onClick={onViewAll}
            className="flex items-center gap-[0.35vw] text-[#EC5137] hover:text-[#d9442b] text-[0.78vw] font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>View All</span>
            <Icon icon="lucide:arrow-right" className="w-[0.85vw] h-[0.85vw]" strokeWidth="2.2" />
          </button>
        </div>
      </div>

      {/* Invoices Table Container */}
      <div className="w-full border border-gray-200 rounded-[0.65vw] overflow-hidden">
        {/* Table Header Row */}
        <div className="w-full grid grid-cols-12 bg-[#f8f9fa] border-b border-gray-200 px-[1.2vw] py-[0.7vw] text-[0.74vw] font-semibold text-gray-700 items-center">
          <div className="col-span-3">Invoice</div>
          <div className="col-span-2">Date</div>
          <div className="col-span-2">Plan</div>
          <div className="col-span-2">Amount</div>
          <div className="col-span-1 text-center">Status</div>
          <div className="col-span-2 text-right pr-[0.6vw]">Action</div>
        </div>

        {/* Table Body Rows */}
        <div className="divide-y divide-gray-100 text-[0.76vw]">
          {isLoading ? (
            <div className="px-[1.2vw] py-[1.4vw] text-center text-gray-400">
              Loading payment history...
            </div>
          ) : invoices.length === 0 ? (
            <div className="px-[1.2vw] py-[1.6vw] text-center text-gray-400">
              No payment invoices found yet. Paid plan transactions via Razorpay will appear here.
            </div>
          ) : (
            invoices.map((invoice, index) => {
              const badge = STATUS_BADGES[invoice.status] || STATUS_BADGES.success;
              return (
                <div
                  key={invoice.id || index}
                  className="w-full grid grid-cols-12 items-center px-[1.2vw] py-[0.85vw] hover:bg-gray-50/50 transition-colors"
                >
                  {/* Column 1: Invoice ID */}
                  <div className="col-span-3 font-semibold text-gray-800">{invoice.id}</div>

                  {/* Column 2: Date */}
                  <div className="col-span-2 text-gray-500 font-normal">{invoice.date}</div>

                  {/* Column 3: Plan */}
                  <div className="col-span-2 text-gray-500 font-normal">{invoice.plan}</div>

                  {/* Column 4: Amount */}
                  <div className="col-span-2 font-semibold text-gray-800">{invoice.amount}</div>

                  {/* Column 5: Status Pill */}
                  <div className="col-span-1 flex justify-center">
                    <span className={`${badge.cls} text-[0.68vw] font-medium px-[0.65vw] py-[0.18vw] rounded-full inline-block`}>
                      {badge.label}
                    </span>
                  </div>

                  {/* Column 6: Action / Download Button */}
                  <div className="col-span-2 flex justify-end items-center gap-[0.45vw]">
                    {/* PDF Icon */}
                    <div className="w-[1.2vw] h-[1.2vw] flex items-center justify-center shrink-0">
                      <Icon icon="teenyicons:pdf-solid" className="w-[1.05vw] h-[1.05vw] text-[#EF4444]" />
                    </div>

                    {/* Download Button */}
                    <button
                      type="button"
                      onClick={() => onDownload?.(invoice)}
                      className="h-[1.9vw] flex items-center gap-[0.3vw] bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 text-[0.72vw] font-medium px-[0.75vw] rounded-[0.45vw] shadow-xs transition-colors cursor-pointer"
                    >
                      <span>Download</span>
                      <Icon icon="lucide:download" className="w-[0.8vw] h-[0.8vw]" strokeWidth="2" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* View More Expander at the bottom */}
      <div className="w-full flex items-center justify-center pt-[1vw]">
        <button
          type="button"
          className="flex items-center gap-[0.3vw] text-gray-600 hover:text-gray-900 text-[0.78vw] font-medium transition-colors cursor-pointer"
        >
          <span>View More</span>
          <Icon icon="lucide:chevron-down" className="w-[0.9vw] h-[0.9vw]" strokeWidth="2" />
        </button>
      </div>
    </div>
  );
};

export default InvoiceHistory;

