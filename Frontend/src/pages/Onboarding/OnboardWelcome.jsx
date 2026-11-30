import React from 'react';
import OnboardModalContent from './OnboardModalContent';

export default function OnboardWelcome() {
  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-[#f8f9fb] via-[#fffaf8] to-[#f3f4f6] flex items-center justify-center p-3 sm:p-6 font-inter">
      <OnboardModalContent />
    </div>
  );
}
