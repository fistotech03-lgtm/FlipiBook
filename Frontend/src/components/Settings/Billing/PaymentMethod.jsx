import React from 'react';
import { Icon } from '@iconify/react';

const PaymentMethod = ({ methods = [], defaultMethod = null, onSetDefault, onAddNew }) => {
  return (
    <div className="w-full h-full bg-white border border-gray-100 rounded-[0.9vw] p-[1.3vw] shadow-xs flex flex-col justify-between">
      <div className="flex flex-col h-full">
        {/* Header: Icon + Title & Add New Button */}
        <div className="flex items-start justify-between gap-[1vw] mb-[0.2vw]">
          <div>
            <div className="flex items-center gap-[0.55vw] mb-[0.2vw]">
              <Icon icon="solar:card-bold" className="w-[1.1vw] h-[1.1vw] text-[#EC5137]" />
              <h2 className="text-[0.92vw] font-bold text-gray-900">Payment Method</h2>
            </div>
            <p className="text-[0.72vw] text-gray-400 pl-[1.65vw] font-normal">
              Manage payment methods used for subscription renewals
            </p>
          </div>

          {/* Add New Button */}
          <button
            type="button"
            onClick={onAddNew}
            className="h-[2.15vw] flex items-center gap-[0.35vw] bg-[#1a1a1a] hover:bg-black active:scale-[0.98] text-white text-[0.78vw] font-medium px-[0.95vw] rounded-[0.55vw] shadow-xs transition-all cursor-pointer whitespace-nowrap"
          >
            <Icon icon="lucide:plus" className="w-[0.8vw] h-[0.8vw]" strokeWidth="2.2" />
            <span>Add New</span>
          </button>
        </div>

        {/* Payment Method Rows Container */}
        <div className="flex-1 flex flex-col justify-center gap-[0.75vw] mt-[1.1vw]">
          {methods.length === 0 ? (
            <div className="w-full bg-[#f8f9fa] border border-[#f0f2f5] rounded-[0.65vw] px-[1.1vw] py-[1.6vw] flex flex-col items-center justify-center text-center">
              <Icon icon="solar:card-linear" className="w-[1.8vw] h-[1.8vw] text-gray-300 mb-[0.4vw]" />
              <span className="text-[0.82vw] font-semibold text-gray-700">No payment methods added</span>
              <span className="text-[0.70vw] text-gray-400 mt-[0.15vw]">Add a card or UPI method when upgrading your plan</span>
            </div>
          ) : (
            methods.map((method) => (
              <div
                key={method.id}
                className="w-full min-h-[4vw] bg-[#f8f9fa] hover:bg-gray-100/60 border border-[#f0f2f5] rounded-[0.65vw] px-[1.1vw] py-[0.7vw] flex items-center justify-between shadow-xs transition-colors"
              >
                <div className="flex items-center gap-[0.85vw]">
                  <div className="w-[3.4vw] h-[2.15vw] rounded-[0.45vw] bg-white border border-gray-200 flex items-center justify-center shrink-0 shadow-xs px-[0.3vw]">
                    <Icon
                      icon={method.brand === 'mastercard' ? 'logos:mastercard' : method.brand === 'upi' ? 'thesvg-color:upi' : 'logos:visa'}
                      className="w-[2.2vw] h-[1.1vw] object-contain"
                    />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[0.82vw] font-semibold text-gray-900 leading-tight">
                      {method.label}
                    </span>
                    <span className="text-[0.70vw] text-gray-400 mt-[0.15vw] font-normal">
                      {method.subtitle}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-[0.9vw]">
                  {defaultMethod === method.id ? (
                    <span className="bg-[#DCFCE7] text-[#16A34A] text-[0.68vw] font-medium px-[0.7vw] py-[0.18vw] rounded-full inline-flex items-center justify-center leading-normal">
                      Default
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSetDefault?.(method.id)}
                      className="text-[#EC5137] hover:text-[#d9442b] text-[0.74vw] font-medium transition-colors cursor-pointer"
                    >
                      Set as default
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default PaymentMethod;

