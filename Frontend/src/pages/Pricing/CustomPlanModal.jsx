import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icon } from '@iconify/react';
import { useAuth } from '../../store/hooks';
import { paymentApi } from '../../api/paymentApi';
import { apiFetch } from '../../utils/auth/tokenRefreshCoordinator';

const FEATURES = [
  {
    title: 'Flexible Features',
    description: 'Choose the features that matter to you.'
  },
  {
    title: 'Scalable Resources',
    description: 'Get more storage, flipbooks, and publishing capacity.'
  },
  {
    title: 'Personalized Pricing',
    description: 'Receive a quote based on your requirements.'
  },
  {
    title: 'Dedicated Support',
    description: 'Get assistance from our team.'
  }
];

const CUSTOMIZE_OPTIONS = [
  'Number of Flipbooks',
  'Additional Storage',
  'Team Members',
  'AI Features',
  '3D & AR Features',
  'Custom Branding',
  'Custom Domain',
  'Other Requirements'
];

const DEFAULT_DESIGN_CATEGORIES = [
  'Business & Corporate',
  'Education & Publishing',
  'E-commerce & Catalogs',
  'Agency & Design Studio',
  'Design & Creative',
  'Marketing & Advertising',
  'Other'
];

const BASE_PLANS = ['Bronze', 'Silver', 'Gold', 'Diamond'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const getBackendBaseUrl = () => {
  let backendUrl = (import.meta.env.VITE_BACKEND_URL || '').trim().replace(/\/+$/, '');
  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    if (backendUrl.includes('localhost') || backendUrl.includes('127.0.0.1')) {
      backendUrl = '';
    }
  }
  return backendUrl;
};

const createInitialFormState = (defaultPlan = BASE_PLANS[0]) => ({
  designCategory: DEFAULT_DESIGN_CATEGORIES[0],
  fullName: '',
  email: '',
  contactNumber: '',
  company: '',
  preferredPlan: defaultPlan,
  customizations: [],
  notes: '',
  agreed: false
});

const CustomPlanModal = ({ isOpen, onClose, plans = [] }) => {
  const { user, isAuthenticated } = useAuth();

  const planOptions = useMemo(() => {
    const names = plans.map((p) => p?.name).filter(Boolean);
    return names.length > 0 ? names : BASE_PLANS;
  }, [plans]);

  const [formData, setFormData] = useState(() => createInitialFormState(planOptions[0]));
  const [profileCategory, setProfileCategory] = useState('');
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedRequest, setSubmittedRequest] = useState(null);

  const designCategoryOptions = useMemo(() => {
    if (profileCategory && !DEFAULT_DESIGN_CATEGORIES.includes(profileCategory)) {
      return [profileCategory, ...DEFAULT_DESIGN_CATEGORIES];
    }
    return DEFAULT_DESIGN_CATEGORIES;
  }, [profileCategory]);

  // Pre-fill Personal Information and Preferred Base Plan when modal opens
  useEffect(() => {
    if (!isOpen) return;

    const matchedUserPlan =
      planOptions.find(
        (name) => name.toLowerCase() === String(user?.plan || '').trim().toLowerCase()
      ) || planOptions[0];

    const seedEmail = (user?.emailId || user?.email || '').trim();
    const seedName = (user?.displayName || user?.name || '').trim();
    const seedPhone = (user?.mobile || user?.contact1 || '').trim();
    const seedCompany = (user?.companyName || user?.businessName || user?.agencyName || '').trim();
    const seedCategory = (user?.industryType || '').trim();

    if (seedCategory) {
      setProfileCategory(seedCategory);
    }

    setFormData({
      ...createInitialFormState(matchedUserPlan),
      ...(seedCategory ? { designCategory: seedCategory } : {}),
      fullName: seedName,
      email: seedEmail,
      contactNumber: seedPhone,
      company: seedCompany,
      preferredPlan: matchedUserPlan
    });
    setSubmitError('');
    setSubmittedRequest(null);

    if (!isAuthenticated) return;

    let cancelled = false;
    const loadProfile = async () => {
      setIsLoadingProfile(true);
      try {
        const backendUrl = getBackendBaseUrl();
        const query = seedEmail ? `?emailId=${encodeURIComponent(seedEmail)}` : '';
        const res = await apiFetch(
          `${backendUrl}/api/profile${query}`,
          { credentials: 'include' },
          { backendUrl }
        );
        if (!res.ok) return;
        const data = await res.json();
        const profile = data?.profile || (data?.emailId ? data : null);
        if (!profile || cancelled) return;

        const profileName = (profile.displayName || profile.name || '').trim();
        const profileEmail = (profile.emailId || '').trim();
        const profilePhone = (profile.mobile || profile.contact1 || '').trim();
        const profileCompany = (
          profile.companyName ||
          profile.businessName ||
          profile.agencyName ||
          ''
        ).trim();
        const industry = (profile.industryType || '').trim();

        if (industry) {
          setProfileCategory(industry);
        }

        setFormData((prev) => ({
          ...prev,
          designCategory:
            industry && prev.designCategory === DEFAULT_DESIGN_CATEGORIES[0]
              ? industry
              : prev.designCategory,
          fullName: prev.fullName || profileName,
          email: prev.email || profileEmail,
          contactNumber: prev.contactNumber || profilePhone,
          company: prev.company || profileCompany
        }));
      } catch (err) {
        console.warn('[CustomPlanModal] Unable to preload profile:', err?.message || err);
      } finally {
        if (!cancelled) {
          setIsLoadingProfile(false);
        }
      }
    };

    loadProfile();
    return () => {
      cancelled = true;
    };
  }, [isOpen, isAuthenticated, user, planOptions]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isSubmitting, onClose]);

  const handleChange = (field) => (e) => {
    setSubmitError('');
    setFormData((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const toggleCustomization = (option) => {
    setSubmitError('');
    setFormData((prev) => {
      const exists = prev.customizations.includes(option);
      return {
        ...prev,
        customizations: exists
          ? prev.customizations.filter((item) => item !== option)
          : [...prev.customizations, option]
      };
    });
  };

  const validateForm = () => {
    if (!formData.designCategory.trim()) {
      return 'Please select a design category.';
    }
    if (formData.fullName.trim().length < 2) {
      return 'Please enter your full name.';
    }
    if (!EMAIL_REGEX.test(formData.email.trim())) {
      return 'Please enter a valid email address.';
    }
    const digits = formData.contactNumber.replace(/\D/g, '').length;
    if (digits < 7 || digits > 15) {
      return 'Please enter a valid contact number (7 to 15 digits).';
    }
    if (!formData.preferredPlan.trim()) {
      return 'Please select a preferred base plan.';
    }
    if (formData.customizations.length === 0) {
      return 'Please select at least one option you would like to customize.';
    }
    if (!formData.agreed) {
      return 'Please agree to be contacted regarding your custom plan request.';
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const validationError = validateForm();
    if (validationError) {
      setSubmitError(validationError);
      return;
    }

    setIsSubmitting(true);
    setSubmitError('');

    try {
      const payload = {
        designCategory: formData.designCategory.trim(),
        fullName: formData.fullName.trim(),
        email: formData.email.trim().toLowerCase(),
        contactNumber: formData.contactNumber.trim(),
        company: formData.company.trim(),
        preferredPlan: formData.preferredPlan.trim(),
        customizations: formData.customizations,
        notes: formData.notes.trim(),
        agreed: formData.agreed
      };

      const res = await paymentApi.submitCustomPlanRequest(payload);
      if (!res?.data?.success) {
        throw new Error(res?.data?.message || 'Unable to submit custom plan request.');
      }

      setSubmittedRequest(res.data.request || { requestId: null });
    } catch (err) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Something went wrong while submitting your request. Please try again.';
      setSubmitError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (isSubmitting) return;
    setSubmittedRequest(null);
    setSubmitError('');
    setFormData(createInitialFormState(planOptions[0]));
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={handleClose}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4 sm:p-6 font-sans"
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-plan-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[860px] max-h-[88vh] bg-white rounded-[20px] shadow-[0_24px_70px_rgba(15,23,42,0.22)] p-6 sm:p-8 flex flex-col md:flex-row gap-6 md:gap-8 overflow-y-auto md:overflow-hidden"
          >
            {/* Left Column: Info Panel */}
            <div className="w-full md:w-[44%] flex flex-col justify-between shrink-0 md:py-1">
              <div>
                <button
                  type="button"
                  onClick={handleClose}
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#ec5137] hover:text-[#d94229] transition-colors cursor-pointer mb-6"
                >
                  <Icon icon="lucide:arrow-left" className="w-3.5 h-3.5" />
                  <span>Back to Pricing</span>
                </button>

                <h2
                  id="custom-plan-title"
                  className="text-[32px] sm:text-[36px] font-extrabold leading-[1.12] tracking-tight text-[#2b2d34]"
                >
                  <span className="text-[#ec5137]">Build a Plan</span>
                  <br />
                  That Works
                  <br />
                  for You.
                </h2>

                <p className="mt-4 text-[13px] text-gray-500 leading-relaxed max-w-[290px]">
                  Get the flexibility your business needs with a personalized
                  FlipiBook subscription.
                </p>

                {/* Feature List */}
                <div className="mt-7 space-y-4">
                  {FEATURES.map((item) => (
                    <div key={item.title} className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-full bg-[#ec5137] flex items-center justify-center shrink-0 mt-0.5 ring-[2px] ring-white outline outline-1 outline-[#ec5137]/30">
                        <div className="w-[26px] h-[26px] rounded-full border border-white/70 flex items-center justify-center">
                          <Icon
                            icon="lucide:credit-card"
                            className="w-3.5 h-3.5 text-white"
                          />
                        </div>
                      </div>
                      <div>
                        <h3 className="text-[12.5px] font-bold text-[#2b2d34] leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-[11px] text-gray-400 leading-snug mt-0.5">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-8 pt-2">
                <p className="text-[11.5px] text-gray-400">
                  Need help with your requirements?
                </p>
                <a
                  href="mailto:info@flipibook.com"
                  className="inline-block text-[12px] font-semibold text-[#ec5137] hover:underline mt-0.5"
                >
                  Contact our team
                </a>
              </div>
            </div>

            {/* Right Column: Scrollable Form Card */}
            <div className="w-full md:w-[56%] bg-white border border-gray-200/90 rounded-[14px] p-5 sm:p-6 md:max-h-[calc(88vh-4rem)] md:overflow-y-auto custom-plan-scroll">
              {submittedRequest ? (
                <div className="h-full min-h-[360px] flex flex-col items-center justify-center text-center px-4 py-8">
                  <div className="w-12 h-12 rounded-full bg-[#ec5137]/10 text-[#ec5137] flex items-center justify-center mb-4">
                    <Icon icon="lucide:check-circle-2" className="w-6 h-6" />
                  </div>
                  <h3 className="text-[20px] font-bold text-[#2b2d34]">
                    Request Submitted
                  </h3>
                  <p className="text-[12.5px] text-gray-500 mt-2 max-w-[300px] leading-relaxed">
                    Thank you for reaching out. Our team will review your custom
                    plan requirements and get back to you shortly.
                  </p>
                  {submittedRequest.requestId && (
                    <span className="mt-3 inline-flex items-center px-3 py-1 rounded-full bg-gray-100 text-gray-700 text-[11.5px] font-mono">
                      Reference ID: {submittedRequest.requestId}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleClose}
                    className="mt-6 px-5 py-2.5 rounded-lg bg-[#ec5137] hover:bg-[#d94229] text-white text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    Back to Pricing
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  {/* Card Header */}
                  <div className="pb-2.5 border-b border-gray-100 flex items-center justify-between gap-2">
                    <h3 className="text-[22px] sm:text-[24px] font-extrabold tracking-tight text-[#2b2d34] leading-tight">
                      Request a <span className="text-[#ec5137]">Custom Plan</span>
                    </h3>
                    {isLoadingProfile && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
                        <Icon icon="lucide:loader-2" className="w-3 h-3 animate-spin" />
                        Syncing profile
                      </span>
                    )}
                  </div>

                  {/* Personal Information */}
                  <div className="pt-1 space-y-3">
                    <h4 className="text-[13.5px] font-semibold text-[#2b2d34]">
                      Personal Information
                    </h4>

                    {/* Design Category */}
                    <div>
                      <label className="block text-[10.5px] font-medium text-gray-600 mb-1">
                        Design Category <span className="text-[#ec5137]">*</span>
                      </label>
                      <div className="relative">
                        <select
                          value={formData.designCategory}
                          onChange={handleChange('designCategory')}
                          className="w-full appearance-none rounded-[7px] border border-gray-200 bg-white px-3 py-2 pr-8 text-[12px] text-gray-700 focus:outline-none focus:border-[#ec5137] focus:ring-1 focus:ring-[#ec5137]/20 transition-colors cursor-pointer"
                        >
                          {designCategoryOptions.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                        <Icon
                          icon="lucide:chevron-down"
                          className="w-3.5 h-3.5 text-gray-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                      </div>
                    </div>

                    {/* Full Name */}
                    <div>
                      <label className="block text-[10.5px] font-medium text-gray-600 mb-1">
                        Full Name <span className="text-[#ec5137]">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.fullName}
                        onChange={handleChange('fullName')}
                        placeholder="Enter your full name"
                        className="w-full rounded-[7px] border border-gray-200 bg-white px-3 py-2 text-[12px] text-gray-700 placeholder:text-gray-400 focus:outline-none focus:border-[#ec5137] focus:ring-1 focus:ring-[#ec5137]/20 transition-colors"
                      />
                    </div>

                    {/* Email Address */}
                    <div>
                      <label className="block text-[10.5px] font-medium text-gray-600 mb-1">
                        Email Address <span className="text-[#ec5137]">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        value={formData.email}
                        onChange={handleChange('email')}
                        placeholder="name@company.com"
                        className="w-full rounded-[7px] border border-gray-200 bg-white px-3 py-2 text-[12px] text-gray-700 placeholder:text-gray-400 focus:outline-none focus:border-[#ec5137] focus:ring-1 focus:ring-[#ec5137]/20 transition-colors"
                      />
                    </div>

                    {/* Contact Number */}
                    <div>
                      <label className="block text-[10.5px] font-medium text-gray-600 mb-1">
                        Contact Number <span className="text-[#ec5137]">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={formData.contactNumber}
                        onChange={handleChange('contactNumber')}
                        placeholder="Enter your contact number"
                        className="w-full rounded-[7px] border border-gray-200 bg-white px-3 py-2 text-[12px] text-gray-700 placeholder:text-gray-400 focus:outline-none focus:border-[#ec5137] focus:ring-1 focus:ring-[#ec5137]/20 transition-colors"
                      />
                    </div>

                    {/* Company / Organization */}
                    <div>
                      <label className="block text-[10.5px] font-medium text-gray-600 mb-1">
                        Company / Organization
                      </label>
                      <input
                        type="text"
                        value={formData.company}
                        onChange={handleChange('company')}
                        placeholder="Company or organization name"
                        className="w-full rounded-[7px] border border-gray-200 bg-white px-3 py-2 text-[12px] text-gray-700 placeholder:text-gray-400 focus:outline-none focus:border-[#ec5137] focus:ring-1 focus:ring-[#ec5137]/20 transition-colors"
                      />
                    </div>
                  </div>

                  {/* Plan Requirements */}
                  <div className="pt-2 space-y-3">
                    <h4 className="text-[13.5px] font-semibold text-[#2b2d34]">
                      Plan Requirements
                    </h4>

                    {/* Preferred Base Plan */}
                    <div>
                      <label className="block text-[10.5px] font-medium text-gray-600 mb-1">
                        Preferred Base Plan <span className="text-[#ec5137]">*</span>
                      </label>
                      <div className="relative">
                        <select
                          value={formData.preferredPlan}
                          onChange={handleChange('preferredPlan')}
                          className="w-full appearance-none rounded-[7px] border border-gray-200 bg-white px-3 py-2 pr-8 text-[12px] text-gray-700 focus:outline-none focus:border-[#ec5137] focus:ring-1 focus:ring-[#ec5137]/20 transition-colors cursor-pointer"
                        >
                          {planOptions.map((planName) => (
                            <option key={planName} value={planName}>
                              {planName}
                            </option>
                          ))}
                        </select>
                        <Icon
                          icon="lucide:chevron-down"
                          className="w-3.5 h-3.5 text-gray-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        />
                      </div>
                    </div>

                    {/* What would you like to customize? */}
                    <div>
                      <label className="block text-[10.5px] font-medium text-gray-600 mb-1.5">
                        What would you like to customize?{' '}
                        <span className="text-[#ec5137]">*</span>
                      </label>
                      <div className="rounded-[8px] border border-gray-200 bg-white p-3 space-y-2.5">
                        {CUSTOMIZE_OPTIONS.map((option) => {
                          const selected = formData.customizations.includes(option);
                          return (
                            <button
                              key={option}
                              type="button"
                              onClick={() => toggleCustomization(option)}
                              className="w-full flex items-center gap-2.5 text-left text-[12px] text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
                            >
                              <span
                                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                  selected
                                    ? 'border-[#ec5137] bg-[#ec5137]'
                                    : 'border-gray-300 bg-white'
                                }`}
                              >
                                {selected && (
                                  <Icon
                                    icon="lucide:check"
                                    className="w-2.5 h-2.5 text-white stroke-[3]"
                                  />
                                )}
                              </span>
                              <span className={selected ? 'text-gray-800 font-medium' : ''}>
                                {option}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Additional Requirements */}
                    <div>
                      <label className="block text-[10.5px] font-medium text-gray-600 mb-1">
                        Additional Requirements
                      </label>
                      <textarea
                        rows={3}
                        value={formData.notes}
                        onChange={handleChange('notes')}
                        placeholder="Describe any specific volume, storage, or feature needs"
                        className="w-full rounded-[7px] border border-gray-200 bg-white px-3 py-2 text-[12px] text-gray-700 placeholder:text-gray-400 focus:outline-none focus:border-[#ec5137] focus:ring-1 focus:ring-[#ec5137]/20 transition-colors resize-none"
                      />
                    </div>
                  </div>

                  {/* Agreement Checkbox */}
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitError('');
                      setFormData((prev) => ({ ...prev, agreed: !prev.agreed }));
                    }}
                    className="w-full flex items-center gap-2.5 text-left text-[11.5px] text-gray-500 hover:text-gray-700 transition-colors cursor-pointer pt-1"
                  >
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                        formData.agreed
                          ? 'border-[#ec5137] bg-[#ec5137]'
                          : 'border-gray-300 bg-white'
                      }`}
                    >
                      {formData.agreed && (
                        <Icon
                          icon="lucide:check"
                          className="w-2.5 h-2.5 text-white stroke-[3]"
                        />
                      )}
                    </span>
                    <span>
                      I agree to be contacted regarding my custom plan request.
                    </span>
                  </button>

                  {submitError && (
                    <div
                      role="alert"
                      className="rounded-[7px] border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] text-red-700 flex items-start gap-2"
                    >
                      <Icon icon="lucide:alert-circle" className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  {/* Submit Button */}
                  <div className="pt-1 space-y-2.5">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className={`w-full py-2.5 rounded-[8px] bg-[#ec5137] hover:bg-[#d94229] text-white text-[13px] font-semibold shadow-sm transition-colors flex items-center justify-center gap-1.5 ${
                        isSubmitting ? 'opacity-70 cursor-wait' : 'cursor-pointer'
                      }`}
                    >
                      {isSubmitting ? (
                        <>
                          <Icon icon="lucide:loader-2" className="w-3.5 h-3.5 animate-spin" />
                          <span>Submitting Request...</span>
                        </>
                      ) : (
                        <>
                          <span>Submit Custom Plan Request</span>
                          <Icon icon="lucide:arrow-right" className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                    <p className="text-center text-[11px] text-gray-400 underline underline-offset-2">
                      No payment is required to submit a request.
                    </p>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default CustomPlanModal;
