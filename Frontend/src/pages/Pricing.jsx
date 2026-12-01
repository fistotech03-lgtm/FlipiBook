import React, { useState } from 'react';
import Footer from './Footer';
import InvoiceModal from './InvoiceModal';
import PricingHero from './Pricing/PricingHero';
import PricingCards from './Pricing/PricingCards';
import PricingComparisonTable from './Pricing/PricingComparisonTable';
import PricingFAQ from './Pricing/PricingFAQ';

// "Preview Sample Invoice" button in the trust-badge row — hidden for now, flip to true to show it
const SHOW_SAMPLE_INVOICE = false;

const Pricing = () => {
  const [billingCycle, setBillingCycle] = useState('monthly'); // 'monthly' | 'annual'
  const isAnnual = billingCycle === 'annual';

  // State to track clicked/active column in comparison table ('free' | 'basic' | 'premium' | 'pro')
  const [selectedCol, setSelectedCol] = useState('premium');

  // Invoice modal state
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false);
  const [invoicePlan, setInvoicePlan] = useState('standard');

  const openInvoiceForPlan = (planKey) => {
    setInvoicePlan(planKey);
    setIsInvoiceOpen(true);
  };

  return (
    <div className="min-h-screen bg-white text-gray-800 font-sans selection:bg-[#ec5137] selection:text-white w-full overflow-x-hidden">
      {/* 1. HERO SECTION */}
      <PricingHero
        setBillingCycle={setBillingCycle}
        isAnnual={isAnnual}
        openInvoiceForPlan={openInvoiceForPlan}
        showSampleInvoice={SHOW_SAMPLE_INVOICE}
      />

      {/* 2. PRICING CARDS SECTION */}
      <PricingCards
        selectedCol={selectedCol}
        setSelectedCol={setSelectedCol}
        isAnnual={isAnnual}
      />

      {/* 3. FEATURE COMPARISON TABLE */}
      <PricingComparisonTable
        selectedCol={selectedCol}
        setSelectedCol={setSelectedCol}
        isAnnual={isAnnual}
      />

      {/* 4. FREQUENTLY ASKED QUESTIONS SECTION */}
      <PricingFAQ />

      {/* 5. FOOTER */}
      <Footer />

      {/* INVOICE MODAL POPUP */}
      <InvoiceModal
        isOpen={isInvoiceOpen}
        onClose={() => setIsInvoiceOpen(false)}
        defaultPlan={invoicePlan}
        isAnnual={isAnnual}
      />
    </div>
  );
};

export default Pricing;
