import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icon } from '@iconify/react';
import PricingBanner from '../../assets/pricing/PricingBanner.png';
import CustomPlanModal from './CustomPlanModal';

const TRUST_CARDS = [
  {
    title: 'Quick Support',
    description: 'Get fast and friendly support wherever you need it.',
    icon: 'lucide:headphones',
    bgClass: 'bg-amber-50',
    iconClass: 'text-amber-500'
  },
  {
    title: 'Instant Access',
    description: 'Get started immediately after your sign up.',
    icon: 'lucide:gauge',
    bgClass: 'bg-rose-50',
    iconClass: 'text-[#ec5137]'
  },
  {
    title: 'Flexible Billing',
    description: 'Choose the plan that fits you and change it anytime.',
    icon: 'lucide:receipt-text',
    bgClass: 'bg-indigo-50',
    iconClass: 'text-indigo-500'
  },
  {
    title: 'Secure & Reliable',
    description: 'Your Data is safe with Enterprise-grade Security',
    icon: 'lucide:shield-check',
    bgClass: 'bg-emerald-50',
    iconClass: 'text-emerald-600'
  }
];

const FAQ_ITEMS = [
  {
    q: 'Can I upgrade or downgrade my plan anytime?',
    a: 'Yes! You can upgrade, downgrade, or switch between monthly and annual billing anytime from your account settings. Changes take effect immediately with prorated adjustments.'
  },
  {
    q: 'Is there a free trial for paid plans?',
    a: 'You can start on our Bronze (Free) plan with no credit card required to explore core editing, page flip effects, and publishing before upgrading.'
  },
  {
    q: 'What happens if I exceed my plan limits?',
    a: 'Your existing published flipbooks remain safe. If you reach your book, page, or storage limit, you can either free up space or upgrade to a higher plan anytime.'
  },
  {
    q: 'Do you offer refunds?',
    a: 'Yes, we offer refunds in accordance with our Refund Policy. If you experience any billing issue, contact our support team within 7 days of your purchase.'
  }
];

const PricingFAQ = ({ plans = [] }) => {
  const [openFaqIndex, setOpenFaqIndex] = useState(null);
  const [isCustomPlanOpen, setIsCustomPlanOpen] = useState(false);

  const toggleFaqCard = (idx) => {
    setOpenFaqIndex((prev) => (prev === idx ? null : idx));
  };

  return (
    <section className="py-[2.5vw] px-[3vw] max-w-[90vw] mx-auto font-sans">
      {/* 1. Top 4 Trust Highlight Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[1.2vw] pb-[2.5vw] border-b border-gray-100">
        {TRUST_CARDS.map((card) => (
          <div
            key={card.title}
            className="bg-white rounded-[0.75vw] border border-gray-200/80 shadow-[0_4px_14px_rgba(15,23,42,0.04)] px-[1.2vw] py-[1vw] flex items-start gap-[0.9vw]"
          >
            <div
              className={`w-[2.4vw] h-[2.4vw] min-w-[34px] min-h-[34px] rounded-full ${card.bgClass} flex items-center justify-center shrink-0 mt-[0.1vw]`}
            >
              <Icon icon={card.icon} className={`w-[1.2vw] h-[1.2vw] min-w-[16px] min-h-[16px] ${card.iconClass}`} />
            </div>
            <div>
              <h3 className="text-[0.82vw] min-text-xs font-bold text-gray-900 leading-snug">
                {card.title}
              </h3>
              <p className="text-[0.7vw] text-gray-500 mt-[0.2vw] leading-relaxed">
                {card.description}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* 2. FAQ + Need Custom Plan Split Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[2.2vw] items-start pt-[2.8vw] pb-[2.5vw]">
        {/* Left: Frequently Asked Questions */}
        <div className="lg:col-span-6 flex flex-col justify-center">
          <h2 className="text-[1.35vw] font-bold text-gray-900 tracking-tight mb-[1.2vw]">
            Frequently Asked Questions
          </h2>

          <div className="space-y-[0.7vw]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={item.q}
                  onClick={() => toggleFaqCard(idx)}
                  className={`bg-white rounded-[0.55vw] border transition-all duration-200 cursor-pointer select-none px-[1.1vw] py-[0.85vw] shadow-[0_2px_8px_rgba(15,23,42,0.03)] ${
                    isOpen
                      ? 'border-[#ec5137]/60 ring-1 ring-[#ec5137]/15'
                      : 'border-gray-200/80 hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`text-[0.8vw] font-medium transition-colors ${
                        isOpen ? 'text-[#ec5137]' : 'text-gray-800'
                      }`}
                    >
                      {item.q}
                    </span>
                    <Icon
                      icon="lucide:chevron-down"
                      className={`w-[0.95vw] h-[0.95vw] shrink-0 text-gray-500 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#ec5137]' : ''
                      }`}
                    />
                  </div>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22, ease: 'easeInOut' }}
                        className="overflow-hidden"
                      >
                        <p className="mt-[0.65vw] pt-[0.65vw] border-t border-gray-100 text-gray-600 text-[0.72vw] leading-relaxed">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Need Custom Plan ? Dark Card */}
        <div className="lg:col-span-6 lg:pt-[2.95vw]">
          <div className="relative h-[16.5vw] min-h-[210px] rounded-[0.9vw] bg-[#151822] text-white overflow-hidden px-[2vw] py-[1.8vw] flex items-center justify-between gap-[1.5vw] shadow-[0_16px_38px_rgba(15,23,42,0.16)]">
            {/* Warm coral radial glow */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 86% 18%, rgba(236, 81, 55, 0.42), transparent 55%), radial-gradient(circle at 12% 92%, rgba(59, 130, 246, 0.14), transparent 50%)'
              }}
            />

            {/* Left Content */}
            <div className="relative z-10 max-w-[56%]">
              <h3 className="text-[1.45vw] font-bold tracking-tight leading-tight">
                Need Custom Plan ?
              </h3>
              <p className="text-[0.76vw] text-gray-300 mt-[0.6vw] leading-relaxed">
                Looking for custom features, team plans, or enterprise solutions?
              </p>
              <button
                type="button"
                onClick={() => setIsCustomPlanOpen(true)}
                className="mt-[1.4vw] inline-flex items-center gap-[0.55vw] bg-white hover:bg-gray-100 text-gray-900 font-semibold text-[0.78vw] px-[1.2vw] py-[0.6vw] rounded-[0.45vw] shadow-sm transition-colors cursor-pointer"
              >
                <span>Contact US</span>
                <Icon icon="lucide:arrow-up-right" className="w-[0.9vw] h-[0.9vw]" />
              </button>
            </div>

            {/* Right Illustration */}
            <div className="relative z-10 w-[42%] max-w-[210px] shrink-0 flex items-center justify-end">
              <img
                src={PricingBanner}
                alt="Custom Plan Illustration"
                className="w-full h-auto object-contain select-none pointer-events-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Bottom Secure Payment Trust Strip */}
      <div className="pt-[1.2vw] pb-[0.6vw] flex flex-wrap items-center justify-center gap-3 text-[0.72vw] text-gray-500">
        <div className="inline-flex items-center gap-1.5">
          <Icon icon="lucide:lock" className="w-[0.85vw] h-[0.85vw] text-gray-500" />
          <span>All payments are secure and encrypted. Powered by trusted payment partners.</span>
        </div>
        <div className="inline-flex items-center gap-2">
          <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 text-[10px] font-black italic text-[#1a1f71]">
            VISA
          </span>
          <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 inline-flex items-center">
            <span className="w-2.5 h-2.5 rounded-full bg-[#eb001b] inline-block" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#f79e1b] -ml-1 inline-block opacity-90" />
          </span>
          <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 text-[10px] font-extrabold italic text-[#094c8d]">
            RuPay<span className="text-[#f26522]">▶</span>
          </span>
          <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 text-[10px] font-extrabold italic text-[#3b3b3b] inline-flex items-center gap-0.5">
            UPI<span className="text-[#097939]">▸</span>
          </span>
        </div>
      </div>
      {/* Custom Plan Request Modal */}
      <CustomPlanModal
        isOpen={isCustomPlanOpen}
        onClose={() => setIsCustomPlanOpen(false)}
        plans={plans}
      />
    </section>
  );
};

export default PricingFAQ;
