import React from 'react';
import { useNavigate } from 'react-router-dom';
import PremiumUpgradeModal from './common/PremiumUpgradeModal';

const resolveNextPlan = (planName) => {
  const norm = String(planName || '').trim().toLowerCase();
  if (norm.includes('gold')) return 'Diamond';
  if (norm.includes('silver')) return 'Gold';
  return 'Silver';
};

const UpgradeModal = ({
  isOpen,
  onClose,
  limitType = 'flipbooks', // 'flipbooks' | 'pages'
  used = 0,
  max = 1,
  planName = 'Bronze',
  requiredPlan = null,
  onUpgrade
}) => {
  const navigate = useNavigate();
  const isPages = limitType === 'pages';

  const title = isPages ? 'Page Limit Reached' : 'Flipbook Limit Reached';
  const message = isPages
    ? `Your ${planName} plan allows up to ${max} ${Number(max) === 1 ? 'page' : 'pages'} per flipbook (${used} requested/current). Upgrade your plan to unlock more pages.`
    : `You have created ${used} of ${max} ${Number(max) === 1 ? 'flipbook' : 'flipbooks'} allowed on your ${planName} plan. Upgrade your plan to unlock more flipbooks.`;

  const handleUpgrade = () => {
    if (onUpgrade) {
      onUpgrade();
    } else {
      onClose?.();
      navigate('/pricing');
    }
  };

  return (
    <PremiumUpgradeModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      message={message}
      requiredPlan={requiredPlan}
      themePlan={requiredPlan || resolveNextPlan(planName)}
      quotaInfo={{
        used,
        max,
        label: isPages ? 'Pages per Flipbook' : 'Flipbooks Quota'
      }}
      onUpgrade={handleUpgrade}
    />
  );
};

export default UpgradeModal;
