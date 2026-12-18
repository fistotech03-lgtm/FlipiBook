import React, { useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  SquarePen,
  Wallet,
  Palette,
  PenTool,
  X,
  CheckCircle2,
  FileText,
  Sparkles,
  Clock,
} from 'lucide-react';
import Footer from './Footer';

import bannerImg from '../assets/service/banner-img.webp';
import demo1 from '../assets/service/demo1.webp';
import demo2 from '../assets/service/demo2.webp';
import demo3 from '../assets/service/demo3.webp';
import demo4 from '../assets/service/demo4.webp';
import demo5 from '../assets/service/demo5.webp';
import demo6 from '../assets/service/demo6.webp';

const DESIGN_CATEGORIES = [
  {
    id: 'product-catalogue',
    title: 'Product Catalogue',
    subtitle: 'Showcase your products professionally.',
    image: demo1,
  },
  {
    id: 'company-profile',
    title: 'Company Profile',
    subtitle: 'Present your collections beautifully.',
    image: demo2,
  },
  {
    id: 'fashion-lifestyle',
    title: 'Fashion & Lifestyle',
    subtitle: 'Introduce your brand and services.',
    image: demo3,
  },
  {
    id: 'educational-books',
    title: 'Educational Books',
    subtitle: 'Make learning more engaging.',
    image: demo4,
  },
  {
    id: 'business-brochure',
    title: 'Business Brochure',
    subtitle: 'Promote your business effectively.',
    image: demo5,
  },
  {
    id: 'other-designs',
    title: 'Other Designs',
    subtitle: 'Designed around your unique ideas.',
    image: demo6,
  },
];

function StepIcon({ type }) {
  const commonProps = {
    className: 'w-14 h-14 text-gray-400/75',
    viewBox: '0 0 64 64',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '1.5',
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  switch (type) {
    case 'requirements':
      return (
        <svg {...commonProps} aria-hidden="true">
          <rect x="16" y="12" width="32" height="42" rx="3" />
          <path d="M25 12V9.5C25 8.67 25.67 8 26.5 8H37.5C38.33 8 39 8.67 39 9.5V12" />
          <rect x="23" y="10" width="18" height="6" rx="1.5" fill="white" />
          <path d="M23 24H41" />
          <path d="M23 31H41" />
          <path d="M23 38H37" />
          <path d="M23 45H33" />
        </svg>
      );
    case 'quotation':
      return (
        <svg {...commonProps} aria-hidden="true">
          <path d="M20 12H46V45C46 48.3 43.3 51 40 51H18C14.7 51 12 48.3 12 45V36H20V12Z" />
          <path d="M20 12C20 10.3 21.3 9 23 9H43C44.7 9 46 10.3 46 12" />
          <path d="M12 36H20V46C20 48.8 17.8 51 15 51" />
          <circle cx="31" cy="23" r="4.5" />
          <path d="M26 35H40" />
          <path d="M26 41H36" />
        </svg>
      );
    case 'design':
      return (
        <svg {...commonProps} aria-hidden="true">
          <path d="M41.5 12.5L51.5 22.5L23.5 50.5L11.5 52.5L13.5 40.5L41.5 12.5Z" />
          <path d="M36.5 17.5L46.5 27.5" />
          <path d="M14.5 40.5L23.5 49.5" />
          <path d="M12.8 45.8L18.2 51.2" />
        </svg>
      );
    case 'receive':
    default:
      return (
        <svg {...commonProps} aria-hidden="true">
          <path d="M32 18C27 14.5 19 13.5 11 15V48C19 46.5 27 47.5 32 51C37 47.5 45 46.5 53 48V15C45 13.5 37 14.5 32 18Z" />
          <path d="M32 18V51" />
          <path d="M17 24H26" />
          <path d="M17 30H26" />
          <path d="M17 36H24" />
          <circle cx="42.5" cy="27.5" r="4" />
          <path d="M37.5 41L41 37L43.5 39.5L47.5 35" />
        </svg>
      );
  }
}

const HOW_IT_WORKS_STEPS = [
  {
    number: '01',
    iconType: 'requirements',
    title: 'Share Requirements',
    description: 'Tell us about your project.',
  },
  {
    number: '02',
    iconType: 'quotation',
    title: 'Get a Quotation',
    description: 'Review pricing and approve.',
  },
  {
    number: '03',
    iconType: 'design',
    title: 'We Design',
    description: 'Our experts create your book.',
  },
  {
    number: '04',
    iconType: 'receive',
    title: 'Receive Your Book',
    description: 'Edit and publish your flipbook.',
  },
];

const WHY_CHOOSE_FEATURES = [
  {
    icon: Palette,
    title: 'Made for Your Brand',
    description:
      'Get a unique flipbook tailored to your brand identity, with personalized colours, typography and layouts that reflect your business and engage your audience.',
  },
  {
    icon: SquarePen,
    title: '100% Editable Designs',
    description:
      'Enjoy complete control over your flipbook. Easily update content, replace images and customize layouts anytime using the Flipibook editor.',
  },
  {
    icon: PenTool,
    title: 'Professional Designers',
    description:
      'Our skilled design team transforms your ideas into visually appealing, professional flipbooks tailored to your requirements, without any design experience needed.',
  },
  {
    icon: Wallet,
    title: 'One-Time Payment',
    description:
      'Get a professionally designed flipbook with a transparent, one-time design fee based on your project requirements, separate from your Flipibook subscription.',
  },
];

export default function CustomFlipbookRequest() {
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [isMyRequestsOpen, setIsMyRequestsOpen] = useState(false);
  const [submittedRequests, setSubmittedRequests] = useState([]);
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [formData, setFormData] = useState({
    category: DESIGN_CATEGORIES[0].title,
    projectTitle: '',
    pageCount: '12 - 24 Pages',
    brandColor: '#ec5137',
    requirements: '',
    contactEmail: '',
  });

  const openRequestModal = (categoryTitle) => {
    setFormSubmitted(false);
    if (categoryTitle) {
      setFormData((prev) => ({ ...prev, category: categoryTitle }));
    }
    setIsRequestModalOpen(true);
  };

  const handleSubmitRequest = (e) => {
    e.preventDefault();
    const newRequest = {
      id: `REQ-${String(submittedRequests.length + 101).padStart(3, '0')}`,
      title: formData.projectTitle.trim() || `${formData.category} Design`,
      category: formData.category,
      pageCount: formData.pageCount,
      status: 'Under Review',
      createdAt: new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    };
    setSubmittedRequests((prev) => [newRequest, ...prev]);
    setFormSubmitted(true);
  };

  return (
    <div className="w-full min-h-full bg-white text-gray-900 font-inter">
      {/* 1. HERO SECTION */}
      <section className="w-full bg-white pt-5 sm:pt-7 pb-10 sm:pb-14 border-b border-gray-100">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-14">
          {/* Top Utility Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-7 sm:mb-9">
            <span className="text-[11px] sm:text-xs font-semibold tracking-[0.08em] uppercase text-[#ec5137]">
              CUSTOM DESIGN SERVICES
            </span>

            <button
              type="button"
              onClick={() => setIsMyRequestsOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F5F6F8] hover:bg-[#ECEEF2] border border-gray-200/80 text-gray-800 text-xs sm:text-sm font-medium shadow-2xs transition-all cursor-pointer active:scale-[0.98]"
            >
              <ClipboardList className="w-4 h-4 text-gray-600" />
              <span>Go to my Requests</span>
              {submittedRequests.length > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#ec5137] text-white leading-none">
                  {submittedRequests.length}
                </span>
              )}
            </button>
          </div>

          {/* Hero Main Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left Copy & CTA */}
            <div className="lg:col-span-6 space-y-5">
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#25282C] leading-[1.15]">
                Your Vision. <span className="text-[#ec5137]">Our Creativity.</span>
              </h1>

              <p className="text-sm sm:text-[15px] text-gray-500 leading-relaxed max-w-[430px]">
                Get a professionally designed flipbook tailored to your brand,
                without any design experience.
              </p>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => openRequestModal()}
                  className="inline-flex items-center gap-3 px-6 py-3.5 rounded-xl bg-[#ec5137] hover:bg-[#d6452d] text-white text-sm sm:text-[15px] font-semibold shadow-sm hover:shadow-md transition-all cursor-pointer active:scale-[0.98] group"
                >
                  <span>Request a Custom Design</span>
                  <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
              </div>

              <div className="pt-2 space-y-2.5 text-xs sm:text-[13px] text-gray-700 font-medium">
                <div className="flex items-center gap-2.5">
                  <SquarePen className="w-4 h-4 text-gray-600 shrink-0" />
                  <span>Fully editable</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <Wallet className="w-4 h-4 text-gray-600 shrink-0" />
                  <span>One-time payment</span>
                </div>
              </div>
            </div>

            {/* Right Illustration */}
            <div className="lg:col-span-6 flex justify-center lg:justify-end">
              <img
                src={bannerImg}
                alt="Custom Flipibook Design Illustration"
                className="w-full max-w-[430px] sm:max-w-[480px] lg:max-w-[500px] h-auto object-contain select-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. CATEGORIES GRID SECTION */}
      <section className="w-full bg-[#F8F9FB] py-12 sm:py-16">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-14">
          <div className="text-center max-w-xl mx-auto mb-10 sm:mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#25282C] tracking-tight">
              What Would You <span className="text-[#ec5137]">Like to Design</span>?
            </h2>
            <p className="text-sm sm:text-[15px] text-gray-500 mt-2">
              Choose a category that matches your requirements.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7">
            {DESIGN_CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => openRequestModal(category.title)}
                className="bg-white rounded-2xl border border-gray-200/80 p-4 sm:p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)] hover:shadow-[0_12px_28px_rgba(15,23,42,0.08)] hover:border-[#ec5137]/40 hover:-translate-y-1 transition-all duration-200 text-center flex flex-col items-center cursor-pointer group"
              >
                <div className="w-full aspect-[4/3] rounded-xl overflow-hidden bg-gray-100 mb-4">
                  <img
                    src={category.image}
                    alt={category.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <h3 className="text-base sm:text-[17px] font-bold text-[#25282C] group-hover:text-[#ec5137] transition-colors">
                  {category.title}
                </h3>
                <p className="text-xs sm:text-[13px] text-gray-500 mt-1">
                  {category.subtitle}
                </p>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. HOW IT WORKS SECTION */}
      <section className="w-full bg-white py-12 sm:py-16 border-t border-gray-100">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-14">
          <div className="mb-10 sm:mb-12">
            <h2 className="text-2xl sm:text-[28px] font-bold text-[#25282C] tracking-tight">
              How It Works
            </h2>
            <p className="text-sm text-gray-500 mt-1.5">
              From your ideas to a professionally designed flipbook.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0">
            {HOW_IT_WORKS_STEPS.map((step) => (
              <div
                key={step.number}
                className="lg:border-l lg:border-gray-100 lg:px-7 first:lg:pl-5 py-3 flex flex-col"
              >
                <span className="text-lg sm:text-xl font-bold text-[#ec5137] mb-6">
                  {step.number}
                </span>

                <div className="mb-7 pl-4 sm:pl-6">
                  <StepIcon type={step.iconType} />
                </div>

                <h3 className="text-[15px] sm:text-base font-bold text-[#25282C]">
                  {step.title}
                </h3>
                <p className="text-xs sm:text-[13px] text-gray-500 mt-1">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. WHY CHOOSE OUR DESIGN SERVICE SECTION */}
      <section className="w-full bg-[#FDF5F2] py-14 sm:py-20 border-t border-[#F7E5DF]">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-14">
          {/* Top-right micro tagline */}
          <div className="flex justify-start lg:justify-end mb-8 lg:mb-6">
            <p className="text-[10px] sm:text-[11px] font-bold tracking-[0.06em] uppercase text-[#2D3136] flex flex-wrap items-center gap-2">
              <span>YOUR IDEAS</span>
              <span className="text-gray-400">•</span>
              <span>OUR EXPERTISE</span>
              <span className="text-gray-400">•</span>
              <span className="text-[#ec5137]">LIMITLESS POSSIBILITIES</span>
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            {/* Left Statement Column */}
            <div className="lg:col-span-5">
              <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight leading-[1.12] text-[#2D3136] uppercase">
                WHY
                <br />
                CHOOSE
                <br />
                <span className="text-[#ec5137]">OUR DESIGN</span>
                <br />
                SERVICE?
              </h2>

              <p className="text-sm sm:text-[15px] text-gray-500 leading-relaxed mt-6 max-w-[440px]">
                Transform your ideas into professionally designed, visually
                engaging and interactive flipbooks. Our design team takes care of
                every detail, from creative layouts to final delivery, helping
                you build a strong brand presence without the need for design
                expertise.
              </p>
            </div>

            {/* Right Vertical Feature Timeline */}
            <div className="lg:col-span-7 relative">
              {/* Connecting vertical line behind circle badges */}
              <div
                aria-hidden="true"
                className="hidden sm:block absolute left-[22px] top-6 bottom-8 w-[1px] bg-[#E8D8D2]"
              />

              <div className="space-y-8 sm:space-y-9">
                {WHY_CHOOSE_FEATURES.map((feature) => {
                  const FeatureIcon = feature.icon;
                  return (
                    <div
                      key={feature.title}
                      className="relative flex items-start gap-4 sm:gap-5"
                    >
                      <div className="w-11 h-11 rounded-full bg-[#ec5137] text-white flex items-center justify-center shrink-0 shadow-sm relative z-10 ring-4 ring-[#FDF5F2]">
                        <FeatureIcon className="w-5 h-5" />
                      </div>
                      <div className="pt-0.5">
                        <h3 className="text-sm sm:text-base font-bold text-[#25282C]">
                          {feature.title}
                        </h3>
                        <p className="text-xs sm:text-[13.5px] text-gray-500 leading-relaxed mt-1 max-w-xl">
                          {feature.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FOOTER */}
      <Footer />

      {/* REQUEST CUSTOM DESIGN MODAL */}
      {isRequestModalOpen && (
        <div
          className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setIsRequestModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-gray-100 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-[#FDF5F2]/60">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#ec5137]/10 text-[#ec5137] flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    Request a Custom Design
                  </h3>
                  <p className="text-xs text-gray-500">
                    Share your flipbook requirements for a custom quote
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRequestModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formSubmitted ? (
              <div className="p-7 text-center space-y-4">
                <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h4 className="text-lg font-bold text-gray-900">
                  Design Request Submitted!
                </h4>
                <p className="text-sm text-gray-500 max-w-sm mx-auto">
                  Our design team has received your requirements for{' '}
                  <span className="font-semibold text-gray-800">
                    {formData.category}
                  </span>{' '}
                  and will send a tailored quotation shortly.
                </p>
                <div className="pt-2 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setIsRequestModalOpen(false);
                      setIsMyRequestsOpen(true);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#F5F6F8] hover:bg-gray-200 text-gray-800 text-sm font-semibold transition-colors cursor-pointer"
                  >
                    View My Requests
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRequestModalOpen(false)}
                    className="px-5 py-2.5 rounded-xl bg-[#ec5137] hover:bg-[#d6452d] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitRequest} className="p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                      Design Category
                    </label>
                    <select
                      value={formData.category}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, category: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-800 bg-white focus:outline-none focus:border-[#ec5137]"
                    >
                      {DESIGN_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.title}>
                          {cat.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                      Estimated Pages
                    </label>
                    <select
                      value={formData.pageCount}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, pageCount: e.target.value }))
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-800 bg-white focus:outline-none focus:border-[#ec5137]"
                    >
                      <option value="1 - 12 Pages">1 - 12 Pages</option>
                      <option value="12 - 24 Pages">12 - 24 Pages</option>
                      <option value="24 - 48 Pages">24 - 48 Pages</option>
                      <option value="50+ Pages">50+ Pages</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Project / Flipbook Title
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Summer 2026 Product Catalogue"
                    value={formData.projectTitle}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, projectTitle: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-800 focus:outline-none focus:border-[#ec5137]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Contact Email
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="you@company.com"
                    value={formData.contactEmail}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, contactEmail: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-800 focus:outline-none focus:border-[#ec5137]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                    Design Brief & Brand Notes
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Describe your brand style, target audience, content structure, or interactive elements you want included..."
                    value={formData.requirements}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, requirements: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm text-gray-800 focus:outline-none focus:border-[#ec5137] resize-none"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsRequestModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 text-sm font-medium transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#ec5137] hover:bg-[#d6452d] text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                  >
                    <span>Submit Request</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* MY REQUESTS MODAL */}
      {isMyRequestsOpen && (
        <div
          className="fixed inset-0 z-[250] flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setIsMyRequestsOpen(false)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-lg shadow-2xl border border-gray-100 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="w-5 h-5 text-[#ec5137]" />
                <h3 className="text-base font-bold text-gray-900">
                  My Design Requests
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsMyRequestsOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 max-h-[65vh] overflow-y-auto">
              {submittedRequests.length === 0 ? (
                <div className="text-center py-8 space-y-3">
                  <div className="w-12 h-12 rounded-xl bg-gray-100 text-gray-400 flex items-center justify-center mx-auto">
                    <FileText className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-gray-800">
                    No design requests yet
                  </h4>
                  <p className="text-xs text-gray-500 max-w-xs mx-auto">
                    Start by requesting a custom flipbook design tailored to your
                    brand and requirements.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMyRequestsOpen(false);
                      openRequestModal();
                    }}
                    className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#ec5137] hover:bg-[#d6452d] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <span>Request a Custom Design</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {submittedRequests.map((req) => (
                    <div
                      key={req.id}
                      className="p-4 rounded-xl border border-gray-200/80 bg-[#F8F9FB] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] font-semibold text-[#ec5137]">
                          <span>{req.id}</span>
                          <span>•</span>
                          <span>{req.category}</span>
                        </div>
                        <p className="text-sm font-bold text-gray-900 truncate mt-0.5">
                          {req.title}
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5">
                          {req.pageCount} • Submitted {req.createdAt}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold shrink-0">
                        <Clock className="w-3 h-3" />
                        {req.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

