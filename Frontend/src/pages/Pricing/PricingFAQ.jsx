import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown } from 'lucide-react';

const faqItems = [
  {
    q: 'Can I try FlipiBook for free?',
    a: 'Yes! Our Bronze (Free) plan provides access to core visual editing, page flip effects, and 1 flipbook with no credit card required.'
  },
  {
    q: 'Can I add interactive videos, links, and 3D models?',
    a: 'Yes. You can embed YouTube/Vimeo videos, clickable external links, shopping hotspots, and realistic GLB/OBJ 3D models directly on pages.'
  },
  {
    q: 'Can I change or upgrade my plan anytime?',
    a: 'Absolutely. You can upgrade, downgrade, or switch billing cycles anytime from your account settings. Prorated adjustments are applied automatically.'
  },
  {
    q: 'Do you support branding customization and watermark removal?',
    a: 'Yes! Silver, Gold, and Diamond plans let you upload custom logos and in-page branding watermarks, while Gold and Diamond allow removing the FlipiBook layout watermark for full white-label presentation.'
  },
  {
    q: 'What payment methods do you accept?',
    a: 'We accept UPI, major credit and debit cards (Visa, MasterCard, RuPay, American Express), NetBanking, and wallets securely via Razorpay, along with annual billing invoices.'
  },
  {
    q: 'Is there a discount for annual billing?',
    a: 'Yes. By choosing annual billing, you save compared to month-to-month billing on every paid plan: ₹488 a year on Silver, ₹988 on Gold, and ₹1,988 on Diamond (about 2% on each plan).'
  }
];

const PricingFAQ = () => {
  const [openFaqIndex, setOpenFaqIndex] = useState(0); // default first item open

  const toggleFaqCard = (idx) => {
    setOpenFaqIndex(prev => (prev === idx ? null : idx));
  };

  return (
    <section className="py-14 lg:py-[4.5vw] px-4 sm:px-6 lg:px-[4vw] bg-[#f8f9fa] border-t border-b border-gray-200/80 w-full font-poppins">
      <div className="max-w-6xl lg:max-w-[76vw] mx-auto">
        {/* FAQ Title Header */}
        <div className="text-center mb-8 lg:mb-[2.5vw]">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ec5137]/10 text-[#ec5137] text-xs font-semibold uppercase tracking-wider mb-2.5">
            Common Questions
          </div>
          <h2 className="text-2xl sm:text-3xl lg:text-[2.2vw] font-bold text-gray-900 tracking-tight leading-tight">
            Frequently Asked <span className="text-[#ec5137]">Questions</span>
          </h2>
          <p className="text-gray-600 mt-2 text-xs sm:text-sm lg:text-[0.9vw] font-normal max-w-xl mx-auto leading-relaxed">
            Everything you need to know about our billing, features, and plan access.
          </p>
        </div>

        {/* 2-Column FAQ Layout with independent column stacks (no awkward stretching) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-[1.2vw] items-start">
          {[
            faqItems.map((item, idx) => ({ ...item, originalIndex: idx })).filter((_, i) => i % 2 === 0),
            faqItems.map((item, idx) => ({ ...item, originalIndex: idx })).filter((_, i) => i % 2 !== 0),
          ].map((colItems, colIdx) => (
            <div key={colIdx} className="flex flex-col gap-3.5 sm:gap-4 lg:gap-[1.1vw]">
              {colItems.map((item) => {
                const isOpen = openFaqIndex === item.originalIndex;

                return (
                  <div
                    key={item.originalIndex}
                    onClick={() => toggleFaqCard(item.originalIndex)}
                    className={`bg-white rounded-xl sm:rounded-2xl border transition-all duration-200 cursor-pointer select-none p-4 sm:p-5 lg:p-[1.2vw] shadow-xs hover:shadow-sm ${
                      isOpen
                        ? 'border-[#ec5137] ring-2 ring-[#ec5137]/15 shadow-sm'
                        : 'border-gray-200/90 hover:border-gray-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className={`text-sm sm:text-[15px] lg:text-[0.95vw] font-semibold transition-colors duration-200 leading-snug ${
                          isOpen ? 'text-[#ec5137]' : 'text-gray-900 hover:text-[#ec5137]'
                        }`}
                      >
                        {item.q}
                      </span>
                      <div
                        className={`p-1 sm:p-1.5 rounded-full transition-colors duration-200 shrink-0 ${
                          isOpen ? 'bg-[#ec5137]/10 text-[#ec5137]' : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        <ChevronDown
                          className={`w-4 h-4 lg:w-[1vw] lg:h-[1vw] transition-transform duration-300 ${
                            isOpen ? 'rotate-180 text-[#ec5137]' : ''
                          }`}
                        />
                      </div>
                    </div>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.25, ease: 'easeInOut' }}
                          className="overflow-hidden"
                        >
                          <p className="mt-3 pt-3 border-t border-gray-100 text-gray-600 text-xs sm:text-sm lg:text-[0.88vw] font-normal leading-relaxed">
                            {item.a}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default PricingFAQ;
