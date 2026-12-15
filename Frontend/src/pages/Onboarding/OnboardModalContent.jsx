import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Icon } from '@iconify/react';
import { Check, ChevronDown, Loader2, Plus, X } from 'lucide-react';
import welcomeBookImg from '../../assets/Onboardpage/welcomebook.webp';
import sendImg from '../../assets/Onboardpage/send.webp';
import { useAuth } from '../../context/AuthContext';
import { setClientUserCookie } from '../../utils/auth/authUtils';

const STEPS = [
  { number: 1, label: 'Welcome' },
  { number: 2, label: 'Personal' },
  { number: 3, label: 'Account Type' },
  { number: 4, label: 'Professional' },
  { number: 5, label: 'Purpose' },
  { number: 6, label: 'All Set!' },
];

const ACCOUNT_TYPES = [
  {
    id: 'individual',
    title: 'Individual',
    description: 'For solo creators and personal projects.',
    icon: 'solar:user-linear',
  },
  {
    id: 'freelancer',
    title: 'Freelancer',
    description: 'For independent professionals and consultants.',
    icon: 'solar:suitcase-linear',
  },
  {
    id: 'agency',
    title: 'Agency',
    description: 'For creative teams and client studios.',
    icon: 'solar:users-group-rounded-linear',
  },
  {
    id: 'company',
    title: 'Company',
    description: 'For businesses, brands, and organizations.',
    icon: 'solar:buildings-2-linear',
  },
];

const PURPOSE_OPTIONS = [
  {
    id: 'business-promotion',
    title: 'Business Promotion',
    description: 'Showcase products, catalogues, and services.',
    icon: 'solar:case-minimalistic-linear',
  },
  {
    id: 'marketing-advertising',
    title: 'Marketing & Advertising',
    description: 'Promote brands, launches, and campaigns.',
    icon: 'solar:bullhorn-linear',
  },
  {
    id: 'personal-portfolio',
    title: 'Personal Portfolio',
    description: 'Present your creative work and achievements.',
    icon: 'solar:user-linear',
  },
  {
    id: 'client-presentations',
    title: 'Client Presentations',
    description: 'Share polished interactive proposals.',
    icon: 'solar:monitor-linear',
  },
  {
    id: 'education-training',
    title: 'Education & Training',
    description: 'Deliver learning materials and guides.',
    icon: 'solar:square-academic-cap-linear',
  },
  {
    id: 'other',
    title: 'Other',
    description: 'Something else in mind for your workflow.',
    icon: 'solar:menu-dots-linear',
  },
];

const INDUSTRY_OPTIONS = {
  freelancer: [
    'Software Development',
    'Design & Creative',
    'Marketing & Sales',
    'Education',
    'Architecture & 3D',
    'Others',
  ],
  agency: [
    'Software Development',
    'Design & Creative',
    'Marketing & Advertising',
    'Digital Media',
    'Others',
  ],
  company: [
    'Software Development',
    'Manufacturing',
    'Retail & E-commerce',
    'Finance & Banking',
    'Others',
  ],
};

const EXPERIENCE_OPTIONS = [
  'Fresher / < 1 Year',
  '1 Year',
  '2 Years',
  '3 Years',
  '4 Years',
  '5+ Years',
  '8+ Years',
  '10+ Years',
];

const TEAM_SIZE_OPTIONS = [
  '1–10 people',
  '10–25 people',
  '25–50 people',
  '50+ people',
];

const COMPANY_SIZE_OPTIONS = [
  '10–50 people',
  '50–100 people',
  '100–250 people',
  '250+ people',
];

export default function OnboardModalContent({ onClose }) {
  const navigate = useNavigate();
  const { user, setUser, closeAuthModal, authRedirectPath } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleFinishOrClose = (destination = '/my-flipbooks') => {
    const finalDest = authRedirectPath || destination;
    if (onClose) {
      onClose();
    } else if (closeAuthModal) {
      closeAuthModal();
    }
    if (finalDest) {
      navigate(finalDest);
    }
  };

  // Steps: 1 = Welcome, 2 = Personal, 3 = Account Type, 4 = Professional, 5 = Purpose, 6 = All Set!
  const [currentStep, setCurrentStep] = useState(1);

  // Step 2: Personal
  const [personalData, setPersonalData] = useState({
    fullName: user?.name || user?.fullName || '',
    displayName: user?.displayName || '',
    emailId: user?.emailId || user?.email || '',
  });
  const [displayNameError, setDisplayNameError] = useState('');

  useEffect(() => {
    if (user?.emailId || user?.email) {
      setPersonalData((prev) => ({
        ...prev,
        fullName: prev.fullName || user.name || '',
        emailId: user.emailId || user.email || prev.emailId,
      }));
      setBusinessEmail((prev) => (prev ? prev : user.emailId || user.email || ''));
    }
  }, [user]);

  // Step 3: Account Type
  const [selectedAccountType, setSelectedAccountType] = useState('individual');

  // Step 4: Professional (clean empty defaults — no dummy pre-fills)
  const [professionalTitle, setProfessionalTitle] = useState('');
  const [industryType, setIndustryType] = useState('');
  const [otherIndustryText, setOtherIndustryText] = useState('');
  const [yearsOfExperience, setYearsOfExperience] = useState('');
  const [teamSize, setTeamSize] = useState('');
  const [companySize, setCompanySize] = useState('');
  const [businessEmail, setBusinessEmail] = useState(user?.emailId || user?.email || '');

  const [openDropdown, setOpenDropdown] = useState(null);

  useEffect(() => {
    if (!openDropdown) return;
    const handleOutside = () => setOpenDropdown(null);
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openDropdown]);

  const [skills, setSkills] = useState([]);
  const [isAddingSkill, setIsAddingSkill] = useState(false);
  const [newSkillText, setNewSkillText] = useState('');

  // Step 5: Purpose
  const [selectedPurpose, setSelectedPurpose] = useState('');
  const [otherPurposeText, setOtherPurposeText] = useState('');

  const saveOnboardingProfile = async () => {
    setIsSubmitting(true);
    const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
    const email = personalData.emailId || user?.emailId || user?.email;

    let experienceOrTeam = '';
    if (selectedAccountType === 'freelancer') {
      experienceOrTeam = yearsOfExperience;
    } else if (selectedAccountType === 'agency') {
      experienceOrTeam = teamSize;
    } else if (selectedAccountType === 'company') {
      experienceOrTeam = companySize;
    }

    const resolvedIndustry =
      industryType === 'Others' && otherIndustryText.trim()
        ? otherIndustryText.trim()
        : industryType;

    const profileTypeCapitalized =
      selectedAccountType === 'freelancer'
        ? 'Freelancer'
        : selectedAccountType === 'agency'
        ? 'Agency'
        : selectedAccountType === 'company'
        ? 'Company'
        : 'Individual';

    const payload = {
      emailId: email,
      email: email,
      name: personalData.fullName || user?.name || '',
      displayName: personalData.displayName.trim() || personalData.fullName || user?.displayName || '',
      profileType: profileTypeCapitalized,
      accountType: selectedAccountType,
      professionalTitle: professionalTitle.trim(),
      companyName:
        selectedAccountType === 'company' || selectedAccountType === 'agency'
          ? professionalTitle.trim()
          : user?.companyName || '',
      businessName:
        selectedAccountType === 'company' || selectedAccountType === 'agency'
          ? professionalTitle.trim()
          : user?.businessName || '',
      agencyName: selectedAccountType === 'agency' ? professionalTitle.trim() : '',
      industryType: selectedAccountType !== 'individual' ? resolvedIndustry : '',
      industry: selectedAccountType !== 'individual' ? resolvedIndustry : '',
      companyEmail: businessEmail || '',
      businessEmail: businessEmail || '',
      experience: selectedAccountType === 'freelancer' ? yearsOfExperience : '',
      teamSize: selectedAccountType === 'agency' ? teamSize : '',
      companySize: selectedAccountType === 'company' ? companySize : '',
      services: skills,
      skills: skills,
      experienceOrTeamSize: experienceOrTeam,
      primaryPurpose:
        selectedPurpose === 'other' && otherPurposeText.trim()
          ? otherPurposeText.trim()
          : selectedPurpose,
    };

    setCurrentStep(6);
    setIsSubmitting(false);

    const optimisticUser = {
      ...(user || {}),
      ...payload,
    };
    if (setUser) setUser(optimisticUser);
    setClientUserCookie(optimisticUser);
    window.dispatchEvent(new CustomEvent('profileUpdate', { detail: optimisticUser }));

    try {
      if (email) {
        const res = await axios.post(`${backendUrl}/api/profile/save`, payload, {
          withCredentials: true,
        });

        if (res.data?.success && res.data?.profile) {
          const updatedUser = {
            ...optimisticUser,
            ...res.data.profile,
          };
          if (setUser) setUser(updatedUser);
          setClientUserCookie(updatedUser);
          window.dispatchEvent(new CustomEvent('profileUpdate', { detail: updatedUser }));
        }
      }
    } catch (err) {
      console.warn('[Onboarding] Profile save fallback (saved locally):', err?.message);
    }
  };

  const handleNext = () => {
    if (currentStep === 2) {
      if (!personalData.displayName.trim()) {
        setDisplayNameError('Please enter your display name to continue.');
        return;
      }
      setDisplayNameError('');
      setCurrentStep(3);
    } else if (currentStep === 5) {
      saveOnboardingProfile();
    } else if (currentStep < 6) {
      setCurrentStep((prev) => prev + 1);
    } else {
      handleFinishOrClose('/my-flipbooks');
    }
  };

  const handlePrevious = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const handleSkipSetup = () => {
    handleFinishOrClose('/my-flipbooks');
  };

  const handleViewProfile = () => {
    handleFinishOrClose('/settings/profile');
  };

  const handleRemoveSkill = (skillToRemove) => {
    setSkills((prev) => prev.filter((s) => s !== skillToRemove));
  };

  const handleAddSkill = () => {
    const trimmed = newSkillText.trim();
    if (trimmed && !skills.includes(trimmed)) {
      setSkills((prev) => [...prev, trimmed]);
    }
    setNewSkillText('');
    setIsAddingSkill(false);
  };

  const renderDropdown = ({ id, label, value, placeholder, icon, options, onSelect }) => {
    const isOpen = openDropdown === id;
    return (
      <div className="relative" onMouseDown={(e) => e.stopPropagation()}>
        <label className="block text-[0.78vw] font-medium text-gray-700 mb-[0.4vh]">
          {label}
        </label>
        <button
          type="button"
          onClick={() => setOpenDropdown(isOpen ? null : id)}
          className={`w-full px-[0.9vw] py-[1.05vh] bg-white border rounded-[0.65vw] text-[0.82vw] flex items-center justify-between cursor-pointer transition-all ${
            isOpen
              ? 'border-[#EC5137] ring-2 ring-[#EC5137]/15'
              : 'border-gray-200 hover:border-gray-300'
          }`}
        >
          <div className="flex items-center gap-[0.5vw] min-w-0">
            <Icon icon={icon} className="w-[1.05vw] h-[1.05vw] text-gray-400 shrink-0" />
            <span className={`truncate ${value ? 'text-gray-800' : 'text-gray-400'}`}>
              {value || placeholder}
            </span>
          </div>
          <ChevronDown
            className={`w-[1vw] h-[1vw] text-gray-400 shrink-0 transition-transform duration-200 ${
              isOpen ? 'rotate-180 text-[#EC5137]' : ''
            }`}
          />
        </button>

        {isOpen && (
          <div className="absolute top-[calc(100%+0.4vh)] left-0 w-full bg-white border border-gray-200/90 rounded-[0.75vw] shadow-[0_12px_32px_rgba(0,0,0,0.12)] py-[0.5vh] z-50 max-h-[20vh] overflow-y-auto custom-scrollbar">
            {options.map((opt) => {
              const selected = value === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    onSelect(opt);
                    setOpenDropdown(null);
                  }}
                  className={`w-full text-left px-[0.9vw] py-[0.85vh] text-[0.8vw] cursor-pointer flex items-center justify-between transition-colors ${
                    selected
                      ? 'bg-[#fff1ee] text-[#EC5137] font-semibold'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span>{opt}</span>
                  {selected && <Check className="w-[0.9vw] h-[0.9vw] text-[#EC5137]" />}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const progressPercent = ((currentStep - 1) / (STEPS.length - 1)) * 100;

  return (
    <div
      onMouseDown={() => openDropdown && setOpenDropdown(null)}
      className="relative w-[58vw] max-w-[94vw] h-[78vh] bg-white rounded-[1vw] border border-gray-200/80 shadow-[0_20px_50px_rgba(15,23,42,0.14)] px-[3.2vw] py-[3.2vh] flex flex-col justify-between items-center transition-all duration-300 select-none overflow-hidden"
    >
      {/* Step Progress Bar (fixed at top across all steps) */}
      <div className="w-full max-w-[44vw] shrink-0 mb-[2vh]">
        <div className="relative flex items-center justify-between">
          <div className="absolute top-[1.1vw] left-[1.1vw] right-[1.1vw] h-[2px] bg-gray-200 rounded-full -z-0" />
          <div
            className={`absolute top-[1.1vw] left-[1.1vw] h-[2px] rounded-full transition-all duration-300 -z-0 ${
              currentStep === 6 ? 'bg-emerald-500' : 'bg-[#EC5137]'
            }`}
            style={{ width: `calc(${progressPercent}% - ${progressPercent > 0 ? '1.1vw' : '0px'})` }}
          />

          {STEPS.map((step) => {
            const isStep6AllSet = currentStep === 6;
            const isPassed = step.number < currentStep;
            const isCurrent = step.number === currentStep;

            return (
              <div key={step.number} className="relative z-10 flex flex-col items-center">
                <div
                  className={`w-[2.2vw] h-[2.2vw] min-w-[26px] min-h-[26px] rounded-full flex items-center justify-center text-[0.78vw] font-semibold transition-all duration-200 ${
                    isStep6AllSet
                      ? 'bg-emerald-500 text-white shadow-[0_3px_10px_rgba(16,185,129,0.35)]'
                      : isCurrent
                      ? 'bg-[#EC5137] text-white ring-4 ring-[#EC5137]/15 shadow-[0_3px_10px_rgba(236,81,55,0.35)]'
                      : isPassed
                      ? 'bg-[#EC5137] text-white'
                      : 'bg-white border border-gray-200 text-gray-400'
                  }`}
                >
                  {isStep6AllSet || isPassed ? (
                    <Check className="w-[0.95vw] h-[0.95vw] stroke-[2.75]" />
                  ) : (
                    step.number
                  )}
                </div>
                <span
                  className={`mt-[0.7vh] text-[0.72vw] font-medium tracking-tight whitespace-nowrap transition-colors ${
                    isStep6AllSet
                      ? 'text-emerald-600'
                      : isCurrent || isPassed
                      ? 'text-[#EC5137]'
                      : 'text-gray-400'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Step Body (consistent height with custom-scrollbar if needed) */}
      <div className="flex-1 w-full overflow-y-auto custom-scrollbar flex flex-col items-center justify-center px-[0.4vw]">
        {/* STEP 1: WELCOME SCREEN */}
        {currentStep === 1 && (
          <div className="w-full flex flex-col items-center justify-center">
            <div className="text-center max-w-[36vw]">
              <h1 className="text-[2.1vw] font-bold text-[#14151a] tracking-tight font-poppins leading-tight">
                Welcome to <span className="text-[#EC5137]">FlipiBook</span>
              </h1>
              <p className="mt-[0.8vh] text-[0.92vw] text-gray-500 font-normal">
                Turn your ideas into interactive digital flipbooks and 3D showcases.
              </p>
            </div>

            <div className="my-[2.4vh] flex justify-center items-center w-full max-w-[22vw]">
              <img
                src={welcomeBookImg}
                alt="FlipiBook Welcome Experience"
                className="w-full h-auto max-h-[24vh] object-contain drop-shadow-[0_14px_26px_rgba(0,0,0,0.08)]"
                loading="eager"
              />
            </div>

            <p className="text-center max-w-[34vw] mb-[2.6vh] text-[0.84vw] text-gray-500 font-normal leading-relaxed">
              Create stunning digital catalogues, embed interactive 3D &amp; AR models, and publish engaging experiences in minutes.
            </p>

            <div className="w-full max-w-[28vw]">
              <button
                type="button"
                onClick={handleNext}
                className="w-full py-[1.45vh] px-[1.5vw] bg-gradient-to-r from-[#FF6B50] to-[#EC5137] hover:from-[#f85c3f] hover:to-[#e0452b] active:scale-[0.99] text-white font-semibold text-[0.92vw] rounded-[0.75vw] shadow-[0_8px_22px_rgba(236,81,55,0.28)] transition-all flex items-center justify-center gap-[0.5vw] cursor-pointer group"
              >
                <span>Let&apos;s Get Started</span>
                <span className="text-[1vw] transition-transform duration-200 group-hover:translate-x-1">→</span>
              </button>
            </div>

            <div className="mt-[1.8vh] text-center">
              <span className="text-[0.78vw] text-gray-400">Already familiar with FlipiBook? </span>
              <button
                type="button"
                onClick={handleSkipSetup}
                className="text-[0.78vw] text-gray-600 hover:text-[#EC5137] font-semibold cursor-pointer transition-colors"
              >
                Skip setup
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: PERSONAL INFO SCREEN */}
        {currentStep === 2 && (
          <div className="w-full flex flex-col items-center justify-center">
            <div className="text-center max-w-[36vw] mb-[2.8vh]">
              <h1 className="text-[2vw] font-bold text-[#14151a] tracking-tight font-poppins leading-tight">
                Let&apos;s get to know you
              </h1>
              <p className="mt-[0.8vh] text-[0.88vw] text-gray-500 font-normal">
                Tell us a little about yourself to personalize your FlipiBook workspace.
              </p>
            </div>

            <div className="w-full max-w-[32vw] flex flex-col gap-[2vh]">
              <div>
                <label className="block text-[0.8vw] font-medium text-gray-700 mb-[0.6vh]">
                  Full Name <span className="text-[#EC5137]">*</span>
                </label>
                <input
                  type="text"
                  value={personalData.fullName}
                  onChange={(e) =>
                    setPersonalData((prev) => ({ ...prev, fullName: e.target.value }))
                  }
                  placeholder="Enter your full name"
                  className="w-full px-[1vw] py-[1.2vh] bg-white border border-gray-200 rounded-[0.65vw] text-[0.86vw] text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EC5137] focus:ring-2 focus:ring-[#EC5137]/15 transition-all"
                />
              </div>

              <div>
                <label className="block text-[0.8vw] font-medium text-gray-700 mb-[0.6vh]">
                  Display Name <span className="text-[#EC5137]">*</span>
                </label>
                <input
                  type="text"
                  value={personalData.displayName}
                  onChange={(e) => {
                    setPersonalData((prev) => ({ ...prev, displayName: e.target.value }));
                    if (displayNameError) setDisplayNameError('');
                  }}
                  placeholder="How your name appears on published flipbooks"
                  className={`w-full px-[1vw] py-[1.2vh] bg-white border rounded-[0.65vw] text-[0.86vw] text-gray-800 placeholder-gray-400 focus:outline-none transition-all ${
                    displayNameError
                      ? 'border-red-500 ring-2 ring-red-500/15'
                      : 'border-gray-200 focus:border-[#EC5137] focus:ring-2 focus:ring-[#EC5137]/15'
                  }`}
                />
                {displayNameError && (
                  <p className="mt-[0.6vh] text-[0.75vw] text-red-500 font-medium">
                    {displayNameError}
                  </p>
                )}
              </div>
            </div>

            <p className="mt-[2.4vh] text-[0.75vw] text-gray-400 text-center max-w-[32vw]">
              You can update these details anytime in your Profile Settings.
            </p>

            <div className="w-full max-w-[32vw] flex items-center gap-[0.9vw] mt-[2vh]">
              <button
                type="button"
                onClick={handlePrevious}
                className="flex-1 py-[1.25vh] px-[1vw] bg-white border border-gray-200 hover:border-gray-300 hover:bg-gray-50 active:scale-[0.99] text-gray-700 font-semibold text-[0.86vw] rounded-[0.75vw] transition-all flex items-center justify-center gap-[0.4vw] cursor-pointer"
              >
                <span>← Previous</span>
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="flex-1 py-[1.25vh] px-[1vw] bg-gradient-to-r from-[#FF6B50] to-[#EC5137] hover:from-[#f85c3f] hover:to-[#e0452b] active:scale-[0.99] text-white font-semibold text-[0.86vw] rounded-[0.75vw] shadow-[0_6px_20px_rgba(236,81,55,0.28)] transition-all flex items-center justify-center gap-[0.4vw] cursor-pointer group"
              >
                <span>Continue</span>
                <span className="text-[0.95vw] transition-transform duration-200 group-hover:translate-x-1">→</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: ACCOUNT TYPE SCREEN */}
        {currentStep === 3 && (
          <div className="w-full flex flex-col items-center justify-center">
            <div className="text-center max-w-[38vw] mb-[2.6vh]">
              <h1 className="text-[2vw] font-bold text-[#14151a] tracking-tight font-poppins leading-tight">
                How do you identify yourself?
              </h1>
              <p className="mt-[0.8vh] text-[0.88vw] text-gray-500 font-normal">
                Choose your account type so we can tailor your profile and tools.
              </p>
            </div>

            <div className="w-full max-w-[44vw] grid grid-cols-2 gap-[1vw]">
              {ACCOUNT_TYPES.map((type) => {
                const isSelected = selectedAccountType === type.id;
                return (
                  <button
                    key={type.id}
                    type="button"
                    onClick={() => setSelectedAccountType(type.id)}
                    className={`relative p-[1.25vw] rounded-[0.8vw] text-left transition-all cursor-pointer flex flex-col justify-start border ${
                      isSelected
                        ? 'border-[#EC5137] bg-[#fffaf8] ring-2 ring-[#EC5137]/15 shadow-[0_6px_20px_rgba(236,81,55,0.1)]'
                        : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-xs'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute top-[1vw] right-[1vw] w-[1.35vw] h-[1.35vw] rounded-full bg-[#EC5137] text-white flex items-center justify-center">
                        <Check className="w-[0.8vw] h-[0.8vw] stroke-[3]" />
                      </span>
                    )}

                    <div
                      className={`w-[2.5vw] h-[2.5vw] rounded-[0.6vw] flex items-center justify-center mb-[1.2vh] transition-colors ${
                        isSelected
                          ? 'bg-[#fff1ee] text-[#EC5137] border border-[#fecaca]'
                          : 'bg-gray-50 text-gray-500 border border-gray-100'
                      }`}
                    >
                      <Icon icon={type.icon} className="w-[1.3vw] h-[1.3vw]" />
                    </div>
                    <h3 className="text-[0.98vw] font-semibold text-gray-900 tracking-tight font-poppins mb-[0.4vh]">
                      {type.title}
                    </h3>
                    <p className="text-[0.76vw] text-gray-500 leading-snug font-normal">
                      {type.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <p className="mt-[2.2vh] text-[0.75vw] text-gray-400 text-center max-w-[44vw]">
              You can switch your account type anytime from Profile Settings.
            </p>

            <div className="w-full max-w-[44vw] flex items-center gap-[0.9vw] mt-[1.8vh]">
              <button
                type="button"
                onClick={handlePrevious}
                className="flex-1 py-[1.25vh] px-[1vw] bg-white border border-gray-200 hover:border-gray-300 hover:bg-gray-50 active:scale-[0.99] text-gray-700 font-semibold text-[0.86vw] rounded-[0.75vw] transition-all flex items-center justify-center gap-[0.4vw] cursor-pointer"
              >
                <span>← Previous</span>
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="flex-1 py-[1.25vh] px-[1vw] bg-gradient-to-r from-[#FF6B50] to-[#EC5137] hover:from-[#f85c3f] hover:to-[#e0452b] active:scale-[0.99] text-white font-semibold text-[0.86vw] rounded-[0.75vw] shadow-[0_6px_20px_rgba(236,81,55,0.28)] transition-all flex items-center justify-center gap-[0.4vw] cursor-pointer group"
              >
                <span>Continue</span>
                <span className="text-[0.95vw] transition-transform duration-200 group-hover:translate-x-1">→</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: PROFESSIONAL INFO SCREEN */}
        {currentStep === 4 && (
          <div className="w-full flex flex-col items-center justify-center">
            <div className="text-center max-w-[38vw] mb-[2vh]">
              <h1 className="text-[1.95vw] font-bold text-[#14151a] tracking-tight font-poppins leading-tight">
                Tell us about your work
              </h1>
              <p className="mt-[0.6vh] text-[0.84vw] text-gray-500 font-normal">
                Add a few professional details to help others recognize your brand.
              </p>
            </div>

            <div className="w-full max-w-[38vw] flex flex-col gap-[1.5vh]">
              {selectedAccountType === 'individual' && (
                <div>
                  <label className="block text-[0.78vw] font-medium text-gray-700 mb-[0.4vh]">
                    Professional Title
                  </label>
                  <input
                    type="text"
                    value={professionalTitle}
                    onChange={(e) => setProfessionalTitle(e.target.value)}
                    placeholder="e.g. Product Designer, Creative Director"
                    className="w-full px-[0.9vw] py-[1.05vh] bg-white border border-gray-200 rounded-[0.65vw] text-[0.82vw] text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EC5137] focus:ring-2 focus:ring-[#EC5137]/15 transition-all"
                  />
                </div>
              )}

              {selectedAccountType !== 'individual' && (
                <>
                  <div className="grid grid-cols-2 gap-[0.9vw]">
                    <div>
                      <label className="block text-[0.78vw] font-medium text-gray-700 mb-[0.4vh]">
                        {selectedAccountType === 'agency'
                          ? 'Agency Name'
                          : selectedAccountType === 'company'
                          ? 'Company Name'
                          : 'Professional Title'}
                      </label>
                      <input
                        type="text"
                        value={professionalTitle}
                        onChange={(e) => setProfessionalTitle(e.target.value)}
                        placeholder={
                          selectedAccountType === 'agency'
                            ? 'Enter agency name'
                            : selectedAccountType === 'company'
                            ? 'Enter company name'
                            : 'Enter professional title'
                        }
                        className="w-full px-[0.9vw] py-[1.05vh] bg-white border border-gray-200 rounded-[0.65vw] text-[0.82vw] text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EC5137] focus:ring-2 focus:ring-[#EC5137]/15 transition-all"
                      />
                    </div>

                    {renderDropdown({
                      id: 'industry',
                      label: 'Industry Type',
                      value: industryType,
                      placeholder: 'Select industry',
                      icon: 'solar:chart-2-linear',
                      options: INDUSTRY_OPTIONS[selectedAccountType] || INDUSTRY_OPTIONS.freelancer,
                      onSelect: (val) => {
                        setIndustryType(val);
                        if (val !== 'Others') setOtherIndustryText('');
                      },
                    })}
                  </div>

                  {industryType === 'Others' && (
                    <div>
                      <input
                        type="text"
                        value={otherIndustryText}
                        onChange={(e) => setOtherIndustryText(e.target.value)}
                        placeholder="Specify your industry..."
                        className="w-full px-[0.9vw] py-[1vh] bg-white border border-gray-200 rounded-[0.65vw] text-[0.82vw] text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EC5137] focus:ring-2 focus:ring-[#EC5137]/15 transition-all"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-[0.9vw]">
                    {selectedAccountType === 'freelancer' &&
                      renderDropdown({
                        id: 'experience',
                        label: 'Years of Experience',
                        value: yearsOfExperience,
                        placeholder: 'Select experience',
                        icon: 'solar:case-minimalistic-linear',
                        options: EXPERIENCE_OPTIONS,
                        onSelect: setYearsOfExperience,
                      })}

                    {selectedAccountType === 'agency' &&
                      renderDropdown({
                        id: 'teamSize',
                        label: 'Team Size',
                        value: teamSize,
                        placeholder: 'Select team size',
                        icon: 'solar:users-group-rounded-linear',
                        options: TEAM_SIZE_OPTIONS,
                        onSelect: setTeamSize,
                      })}

                    {selectedAccountType === 'company' &&
                      renderDropdown({
                        id: 'companySize',
                        label: 'Company Size',
                        value: companySize,
                        placeholder: 'Select company size',
                        icon: 'solar:buildings-2-linear',
                        options: COMPANY_SIZE_OPTIONS,
                        onSelect: setCompanySize,
                      })}

                    <div>
                      <label className="block text-[0.78vw] font-medium text-gray-700 mb-[0.4vh]">
                        Business Email
                      </label>
                      <div className="relative flex items-center">
                        <div className="absolute left-[0.85vw] flex items-center pointer-events-none">
                          <Icon icon="solar:letter-linear" className="w-[1vw] h-[1vw] text-gray-400" />
                        </div>
                        <input
                          type="email"
                          value={businessEmail}
                          onChange={(e) => setBusinessEmail(e.target.value)}
                          placeholder="Enter business email"
                          className="w-full pl-[2.3vw] pr-[0.9vw] py-[1.05vh] bg-white border border-gray-200 rounded-[0.65vw] text-[0.82vw] text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EC5137] focus:ring-2 focus:ring-[#EC5137]/15 transition-all"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Services / Skills */}
              <div>
                <label className="block text-[0.78vw] font-medium text-gray-700 mb-[0.4vh]">
                  {selectedAccountType === 'individual' ? 'Skills & Interests' : 'Services & Expertise'}
                </label>
                <div className="w-full p-[0.7vw] bg-gray-50/50 border border-gray-200 rounded-[0.7vw] h-[11vh] overflow-y-auto custom-scrollbar flex flex-wrap items-start content-start gap-[0.45vw]">
                  {isAddingSkill ? (
                    <div className="flex items-center gap-[0.35vw] bg-white border border-[#EC5137] rounded-[0.5vw] px-[0.6vw] py-[0.4vh] shadow-xs">
                      <input
                        type="text"
                        autoFocus
                        value={newSkillText}
                        onChange={(e) => setNewSkillText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSkill();
                          } else if (e.key === 'Escape') {
                            setIsAddingSkill(false);
                            setNewSkillText('');
                          }
                        }}
                        placeholder="Type & press Enter"
                        className="text-[0.76vw] bg-transparent text-gray-800 outline-none w-[7.5vw]"
                      />
                      <button
                        type="button"
                        onClick={handleAddSkill}
                        className="text-[#EC5137] hover:scale-110 transition-transform cursor-pointer"
                      >
                        <Check className="w-[0.85vw] h-[0.85vw] stroke-[2.5]" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsAddingSkill(true)}
                      className="inline-flex items-center gap-[0.3vw] px-[0.7vw] py-[0.45vh] rounded-[0.5vw] border border-dashed border-[#EC5137]/70 text-[#EC5137] bg-white hover:bg-[#fff1ee] text-[0.76vw] font-medium transition-colors cursor-pointer"
                    >
                      <Plus className="w-[0.85vw] h-[0.85vw]" />
                      <span>Add {selectedAccountType === 'individual' ? 'Skill' : 'Service'}</span>
                    </button>
                  )}

                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-[0.35vw] px-[0.7vw] py-[0.45vh] rounded-[0.5vw] bg-white text-gray-700 text-[0.76vw] font-medium border border-gray-200/90 shadow-2xs"
                    >
                      <span>{skill}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSkill(skill)}
                        aria-label={`Remove ${skill}`}
                        className="text-gray-400 hover:text-[#EC5137] cursor-pointer transition-colors"
                      >
                        <X className="w-[0.75vw] h-[0.75vw]" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <p className="mt-[1.8vh] text-[0.74vw] text-gray-400 text-center max-w-[38vw]">
              You can update these details anytime from your Profile Settings.
            </p>

            <div className="w-full max-w-[38vw] flex items-center gap-[0.9vw] mt-[1.5vh]">
              <button
                type="button"
                onClick={handlePrevious}
                className="flex-1 py-[1.15vh] px-[1vw] bg-white border border-gray-200 hover:border-gray-300 hover:bg-gray-50 active:scale-[0.99] text-gray-700 font-semibold text-[0.84vw] rounded-[0.75vw] transition-all flex items-center justify-center gap-[0.4vw] cursor-pointer"
              >
                <span>← Previous</span>
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="flex-1 py-[1.15vh] px-[1vw] bg-gradient-to-r from-[#FF6B50] to-[#EC5137] hover:from-[#f85c3f] hover:to-[#e0452b] active:scale-[0.99] text-white font-semibold text-[0.84vw] rounded-[0.75vw] shadow-[0_6px_20px_rgba(236,81,55,0.28)] transition-all flex items-center justify-center gap-[0.4vw] cursor-pointer group"
              >
                <span>Continue</span>
                <span className="text-[0.92vw] transition-transform duration-200 group-hover:translate-x-1">→</span>
              </button>
            </div>

            <div className="mt-[1.4vh] text-center">
              <span className="text-[0.76vw] text-gray-400">Already familiar with FlipiBook? </span>
              <button
                type="button"
                onClick={handleSkipSetup}
                className="text-[0.76vw] text-[#EC5137] hover:text-[#d93f26] font-semibold cursor-pointer transition-colors"
              >
                Skip setup
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: PURPOSE SCREEN */}
        {currentStep === 5 && (
          <div className="w-full flex flex-col items-center justify-center">
            <div className="text-center max-w-[38vw] mb-[2.2vh]">
              <h1 className="text-[2vw] font-bold text-[#14151a] tracking-tight font-poppins leading-tight">
                How will you use FlipiBook?
              </h1>
              <p className="mt-[0.7vh] text-[0.86vw] text-gray-500 font-normal">
                Select your primary goal so we can tailor templates and tips for you.
              </p>
            </div>

            <div className="w-full max-w-[48vw] grid grid-cols-3 gap-[0.85vw]">
              {PURPOSE_OPTIONS.map((opt) => {
                const isSelected = selectedPurpose === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedPurpose(opt.id)}
                    className={`relative p-[1.1vw] rounded-[0.8vw] text-left transition-all cursor-pointer flex flex-col justify-start border ${
                      isSelected
                        ? 'border-[#EC5137] bg-[#fffaf8] ring-2 ring-[#EC5137]/15 shadow-[0_6px_18px_rgba(236,81,55,0.1)]'
                        : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-xs'
                    }`}
                  >
                    {isSelected && (
                      <span className="absolute top-[0.8vw] right-[0.8vw] w-[1.1vw] h-[1.1vw] rounded-full bg-[#EC5137] text-white flex items-center justify-center">
                        <Check className="w-[0.65vw] h-[0.65vw] stroke-[3]" />
                      </span>
                    )}

                    <div
                      className={`w-[2.2vw] h-[2.2vw] rounded-[0.55vw] flex items-center justify-center mb-[1vh] transition-colors ${
                        isSelected
                          ? 'bg-[#fff1ee] text-[#EC5137] border border-[#fecaca]'
                          : 'bg-gray-50 text-gray-500 border border-gray-100'
                      }`}
                    >
                      <Icon icon={opt.icon} className="w-[1.1vw] h-[1.1vw]" />
                    </div>
                    <h3 className="text-[0.88vw] font-semibold text-gray-900 tracking-tight font-poppins mb-[0.35vh]">
                      {opt.title}
                    </h3>
                    <p className="text-[0.73vw] text-gray-500 leading-snug font-normal">
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {selectedPurpose === 'other' && (
              <div className="w-full max-w-[48vw] mt-[1.4vh]">
                <input
                  type="text"
                  value={otherPurposeText}
                  onChange={(e) => setOtherPurposeText(e.target.value)}
                  placeholder="Briefly describe how you plan to use FlipiBook..."
                  className="w-full px-[0.9vw] py-[1vh] bg-white border border-gray-200 rounded-[0.65vw] text-[0.82vw] text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EC5137] focus:ring-2 focus:ring-[#EC5137]/15 transition-all"
                />
              </div>
            )}

            <p className="mt-[2vh] text-[0.74vw] text-gray-400 text-center max-w-[44vw]">
              You can update your preferences anytime in Profile Settings.
            </p>

            <div className="w-full max-w-[44vw] flex items-center gap-[0.9vw] mt-[1.6vh]">
              <button
                type="button"
                onClick={handlePrevious}
                className="flex-1 py-[1.2vh] px-[1vw] bg-white border border-gray-200 hover:border-gray-300 hover:bg-gray-50 active:scale-[0.99] text-gray-700 font-semibold text-[0.86vw] rounded-[0.75vw] transition-all flex items-center justify-center gap-[0.4vw] cursor-pointer"
              >
                <span>← Previous</span>
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleNext}
                className="flex-1 py-[1.2vh] px-[1vw] bg-gradient-to-r from-[#FF6B50] to-[#EC5137] hover:from-[#f85c3f] hover:to-[#e0452b] active:scale-[0.99] text-white font-semibold text-[0.86vw] rounded-[0.75vw] shadow-[0_6px_20px_rgba(236,81,55,0.28)] transition-all flex items-center justify-center gap-[0.4vw] cursor-pointer group disabled:opacity-75 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-[1vw] h-[1vw] animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <span>Finish Setup</span>
                    <span className="text-[0.95vw] transition-transform duration-200 group-hover:translate-x-1">→</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* STEP 6: ALL SET SCREEN */}
        {currentStep === 6 && (
          <div className="w-full flex flex-col items-center justify-center">
            <div className="my-[1.4vh] flex justify-center items-center w-full max-w-[17vw]">
              <img
                src={sendImg}
                alt="All Set"
                className="w-full h-auto max-h-[20vh] object-contain drop-shadow-[0_12px_28px_rgba(16,185,129,0.14)]"
                loading="eager"
              />
            </div>

            <div className="inline-flex items-center gap-[0.35vw] px-[0.85vw] py-[0.45vh] rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[0.74vw] font-semibold mb-[1.4vh]">
              <Check className="w-[0.9vw] h-[0.9vw] stroke-[2.5]" />
              <span>Profile configured</span>
            </div>

            <div className="text-center max-w-[34vw] mb-[3vh]">
              <h1 className="text-[2.1vw] font-bold text-[#14151a] tracking-tight font-poppins leading-tight">
                You&apos;re All Set!
              </h1>
              <p className="mt-[0.9vh] text-[0.88vw] text-gray-500 font-normal leading-relaxed">
                Your workspace is ready. Start creating interactive flipbooks, 3D showcases, and digital catalogues with FlipiBook.
              </p>
            </div>

            <div className="w-full max-w-[32vw] flex items-center gap-[0.9vw]">
              <button
                type="button"
                onClick={handleViewProfile}
                className="flex-1 py-[1.3vh] px-[1vw] bg-white border border-gray-200 hover:border-gray-300 hover:bg-gray-50 active:scale-[0.99] text-gray-700 font-semibold text-[0.86vw] rounded-[0.75vw] transition-all flex items-center justify-center gap-[0.45vw] cursor-pointer"
              >
                <Icon icon="solar:eye-linear" className="w-[1.05vw] h-[1.05vw] text-gray-500" />
                <span>View My Profile</span>
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="flex-1 py-[1.3vh] px-[1vw] bg-gradient-to-r from-[#FF6B50] to-[#EC5137] hover:from-[#f85c3f] hover:to-[#e0452b] active:scale-[0.99] text-white font-semibold text-[0.86vw] rounded-[0.75vw] shadow-[0_6px_20px_rgba(236,81,55,0.28)] transition-all flex items-center justify-center gap-[0.4vw] cursor-pointer group"
              >
                <span>Go to FlipiBook</span>
                <span className="text-[0.95vw] transition-transform duration-200 group-hover:translate-x-1">→</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
