import React from 'react';
import { Icon } from '@iconify/react';

const POPULAR_BANKS = [
  {
    id: 'HDFC Bank',
    label: 'HDFC BANK',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1">
        <span className="w-3.5 h-3.5 bg-[#004c8f] inline-flex items-center justify-center rounded-[2px]">
          <span className="w-1.5 h-1.5 bg-[#ed232a] border border-white" />
        </span>
        <span className="text-[9px] font-extrabold text-[#004c8f] tracking-tight">HDFC BANK</span>
      </span>
    )
  },
  {
    id: 'State Bank of India',
    label: 'SBI',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1">
        <span className="w-3.5 h-3.5 rounded-full bg-[#00a1e0] inline-flex items-center justify-center">
          <span className="w-1.5 h-1.5 rounded-full bg-white" />
        </span>
        <span className="text-[11px] font-extrabold text-[#292075] tracking-tight">SBI</span>
      </span>
    )
  },
  {
    id: 'ICICI Bank',
    label: 'ICICI Bank',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1">
        <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-br from-[#f37e20] to-[#b02a30] text-white text-[8px] font-bold inline-flex items-center justify-center">
          i
        </span>
        <span className="text-[9px] font-bold italic text-[#053c6d]">ICICI Bank</span>
      </span>
    )
  },
  {
    id: 'Axis Bank',
    label: 'AXIS BANK',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1">
        <span className="text-[11px] font-black text-[#97144d] leading-none">A</span>
        <span className="text-[8.5px] font-extrabold text-[#97144d] tracking-tight">AXIS BANK</span>
      </span>
    )
  },
  {
    id: 'Canara Bank',
    label: 'Canara Bank',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1">
        <span className="w-3.5 h-3.5 rounded-[2px] bg-[#0094d9] inline-flex items-center justify-center text-[#ffd200] text-[9px] font-black">
          ▲
        </span>
        <span className="text-[9px] font-bold text-[#0077b6]">Canara Bank</span>
      </span>
    )
  },
  {
    id: 'Union Bank of India',
    label: 'Union Bank',
    renderLogo: () => (
      <span className="inline-flex items-center gap-1">
        <span className="w-3.5 h-3.5 rounded-[2px] bg-[#d9232a] text-white text-[9px] font-black inline-flex items-center justify-center">
          U
        </span>
        <span className="text-[9px] font-bold text-[#003366]">Union Bank</span>
      </span>
    )
  }
];

const ALL_BANKS = [
  'State Bank of India',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Canara Bank',
  'Union Bank of India',
  'Kotak Mahindra Bank',
  'Bank of Baroda',
  'Punjab National Bank',
  'IndusInd Bank',
  'Yes Bank',
  'IDFC FIRST Bank'
];

const formatCardNumber = (val) => {
  const digits = val.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
};

const formatExpiry = (val) => {
  const digits = val.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)} / ${digits.slice(2)}`;
};

const PaymentMethodSelector = ({
  paymentMethod,
  setPaymentMethod,
  upiMode,
  setUpiMode,
  upiId,
  setUpiId,
  cardDetails,
  setCardDetails,
  selectedBank,
  setSelectedBank
}) => {
  return (
    <div>
      <label className="block text-sm font-semibold text-gray-800 mb-2.5">
        Select payment Method
      </label>

      {/* Top 3 Method Buttons */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { id: 'upi', label: 'UPI', icon: 'lucide:send' },
          { id: 'card', label: 'Card', icon: 'lucide:credit-card' },
          { id: 'netbanking', label: 'Net Banking', icon: 'lucide:landmark' }
        ].map((method) => {
          const active = paymentMethod === method.id;
          return (
            <button
              key={method.id}
              type="button"
              onClick={() => setPaymentMethod(method.id)}
              className={`relative overflow-hidden rounded-lg px-3.5 py-3 border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                active
                  ? 'bg-[#151822] text-white border-[#2a2e3d] shadow-md'
                  : 'bg-white text-gray-800 border-gray-200 hover:border-gray-300'
              }`}
            >
              {active && (
                <span
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle at 85% 20%, rgba(236, 81, 55, 0.42), transparent 60%)'
                  }}
                />
              )}
              {method.id === 'upi' ? (
                <span className="relative z-10 flex items-center justify-center w-5 h-5 shrink-0">
                  <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none">
                    <path d="M5 4L14 12L5 20L8.5 12L5 4Z" fill="#097939" />
                    <path d="M10 4L19 12L10 20L13.5 12L10 4Z" fill="#ED752E" />
                  </svg>
                </span>
              ) : (
                <Icon
                  icon={method.icon}
                  className={`relative z-10 w-4 h-4 shrink-0 ${
                    active ? 'text-white' : 'text-gray-700'
                  }`}
                />
              )}
              <span className="relative z-10 text-sm font-semibold whitespace-nowrap">
                {method.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sub-panel */}
      <div className="mt-3 rounded-lg bg-[#f8f9fa] border border-gray-100 p-4">
        {paymentMethod === 'upi' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-5">
              <label className="flex items-center gap-2 text-xs font-medium text-gray-800 cursor-pointer">
                <input
                  type="radio"
                  name="upiMode"
                  checked={upiMode === 'qr'}
                  onChange={() => setUpiMode('qr')}
                  className="accent-[#ec5137]"
                />
                <span>Pay via UPI QR Code</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                <input
                  type="radio"
                  name="upiMode"
                  checked={upiMode === 'id'}
                  onChange={() => setUpiMode('id')}
                  className="accent-[#ec5137]"
                />
                <span>Enter UPI ID</span>
              </label>
            </div>

            {upiMode === 'qr' ? (
              <div className="flex items-start gap-3 text-xs text-gray-500 leading-relaxed">
                <div className="w-9 h-9 rounded-lg bg-white border border-gray-200 flex items-center justify-center shrink-0 text-gray-400">
                  <Icon icon="lucide:scan-line" className="w-5 h-5" />
                </div>
                <p>
                  After completing your billing details, click Subscribe to generate a QR code. Scan it using your preferred UPI app and complete your payment.
                </p>
              </div>
            ) : (
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. yourname@okicici"
                className="w-full rounded-lg bg-white border border-gray-200 px-3 py-2 text-xs text-gray-800 placeholder:text-gray-400 focus:outline-none focus:border-[#ec5137]"
              />
            )}
          </div>
        )}

        {paymentMethod === 'card' && (
          <div className="space-y-3">
            <div>
              <h4 className="text-xs font-bold text-gray-800">Pay with debit / Credit Card</h4>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Enter your card details to complete your subscription payment.
              </p>
            </div>

            {/* Card Number */}
            <div className="rounded-lg bg-white border border-gray-200 px-3.5 py-2 flex items-center justify-between gap-2">
              <div className="flex-1 min-w-0">
                <label className="flex items-center gap-1.5 text-[11px] text-gray-500 mb-0.5">
                  <Icon icon="lucide:credit-card" className="w-3.5 h-3.5 text-gray-400" />
                  <span>
                    Card Number <span className="text-[#ec5137]">*</span>
                  </span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cardDetails.number}
                  onChange={(e) =>
                    setCardDetails((prev) => ({ ...prev, number: formatCardNumber(e.target.value) }))
                  }
                  placeholder="1234 5678 9012 3456"
                  className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
                />
              </div>

              {/* Card Network Badges */}
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-1.5 py-0.5 rounded bg-[#f4f6fb] border border-gray-200 text-[9px] font-black italic text-[#1a1f71]">
                  VISA
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 inline-flex items-center">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#eb001b] inline-block" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#f79e1b] -ml-1 inline-block opacity-90" />
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 text-[9px] font-extrabold italic text-[#094c8d]">
                  RuPay<span className="text-[#f26522]">▶</span>
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#006fcf] text-[7.5px] font-bold text-white leading-tight">
                  AMEX
                </span>
              </div>
            </div>

            {/* Expiry & CVV */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-white border border-gray-200 px-3.5 py-2">
                <label className="flex items-center gap-1.5 text-[11px] text-gray-500 mb-0.5">
                  <Icon icon="lucide:calendar" className="w-3.5 h-3.5 text-gray-400" />
                  <span>
                    Expiry Date <span className="text-[#ec5137]">*</span>
                  </span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cardDetails.expiry}
                  onChange={(e) =>
                    setCardDetails((prev) => ({ ...prev, expiry: formatExpiry(e.target.value) }))
                  }
                  placeholder="MM / YY"
                  className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
                />
              </div>

              <div className="rounded-lg bg-white border border-gray-200 px-3.5 py-2">
                <label className="flex items-center gap-1.5 text-[11px] text-gray-500 mb-0.5">
                  <Icon icon="lucide:lock" className="w-3.5 h-3.5 text-gray-400" />
                  <span>
                    CVV <span className="text-[#ec5137]">*</span>
                  </span>
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={cardDetails.cvv}
                  onChange={(e) =>
                    setCardDetails((prev) => ({
                      ...prev,
                      cvv: e.target.value.replace(/\D/g, '').slice(0, 4)
                    }))
                  }
                  placeholder="CVV"
                  className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
                />
              </div>
            </div>

            {/* Cardholder Name */}
            <div className="rounded-lg bg-white border border-gray-200 px-3.5 py-2">
              <label className="flex items-center gap-1.5 text-[11px] text-gray-500 mb-0.5">
                <Icon icon="lucide:user" className="w-3.5 h-3.5 text-gray-400" />
                <span>
                  Cardholder Name <span className="text-[#ec5137]">*</span>
                </span>
              </label>
              <input
                type="text"
                value={cardDetails.holderName}
                onChange={(e) =>
                  setCardDetails((prev) => ({ ...prev, holderName: e.target.value }))
                }
                placeholder="Name on card"
                className="w-full text-sm text-gray-800 placeholder:text-gray-300 focus:outline-none bg-transparent"
              />
            </div>
          </div>
        )}

        {paymentMethod === 'netbanking' && (
          <div className="space-y-3">
            <div>
              <h4 className="text-xs font-bold text-gray-800">Pay via Net Banking</h4>
              <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">
                Select your preferred bank to complete your subscription payment securely through your bank&apos;s online banking portal.
              </p>
            </div>

            <div>
              <p className="text-xs font-medium text-gray-600 mb-2">Popular Banks</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {POPULAR_BANKS.map((bank) => {
                  const isActive = selectedBank === bank.id;
                  return (
                    <button
                      key={bank.id}
                      type="button"
                      onClick={() => setSelectedBank(bank.id)}
                      className={`h-10 px-2 rounded-md bg-white border flex items-center justify-center transition-all cursor-pointer ${
                        isActive
                          ? 'border-[#ec5137] ring-1 ring-[#ec5137]/25 shadow-xs'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      {bank.renderLogo()}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1.5">
                Select Bank <span className="text-[#ec5137]">*</span>
              </label>
              <div className="relative">
                <select
                  value={selectedBank}
                  onChange={(e) => setSelectedBank(e.target.value)}
                  className="w-full appearance-none rounded-lg bg-white border border-gray-200 px-3.5 py-2.5 pr-9 text-sm text-gray-800 focus:outline-none focus:border-[#ec5137]"
                >
                  {ALL_BANKS.map((bank) => (
                    <option key={bank} value={bank}>
                      {bank}
                    </option>
                  ))}
                </select>
                <Icon
                  icon="lucide:chevron-down"
                  className="w-4 h-4 text-gray-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PaymentMethodSelector;
