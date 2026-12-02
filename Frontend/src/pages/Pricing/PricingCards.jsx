import React from 'react';
import { Icon } from '@iconify/react';
import { ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

const PricingCards = ({ selectedCol, setSelectedCol, isAnnual }) => {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();

  const handlePlanCTA = (e, colKey) => {
    e.stopPropagation();
    setSelectedCol(colKey);
    if (colKey === 'free') {
      navigate('/my-flipbooks');
      return;
    }
    if (isAuthenticated || user) {
      navigate(`/settings/billing?plan=${colKey}&billing=${isAnnual ? 'annual' : 'monthly'}`);
    } else {
      navigate('/my-flipbooks');
    }
  };
  return (
    <section className="py-[1.5vw] px-[3vw] max-w-[90vw] mx-auto">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[1.2vw] items-stretch">

        {/* CARD 1: BRONZE (FREE) */}
        <div
          onClick={() => setSelectedCol('free')}
          className={`border rounded-[1vw] p-[1.5vw] shadow-sm hover:shadow-md transition-all flex flex-col justify-between cursor-pointer ${
            selectedCol === 'free'
              ? 'bg-gradient-to-b from-[#fffaf8] to-white border-2 border-[#ec5137] ring-2 ring-[#ec5137]/10'
              : 'bg-white border-gray-200'
          }`}
        >
          <div>
            {/* Top Icon */}
            <div className={`w-[2.6vw] h-[2.6vw] rounded-[0.6vw] border flex items-center justify-center mb-[0.9vw] ${
              selectedCol === 'free' ? 'bg-[#fff1ee] border-[#fecaca] text-[#ec5137]' : 'bg-gray-100 border-gray-200 text-gray-700'
            }`}>
              <Icon icon="fa6-solid:seedling" className="w-[1.25vw] h-[1.25vw] text-[#22a06b]" />
            </div>

            {/* Title & Description */}
            <h3 className="text-[1.2vw] font-semibold text-gray-800 mb-[0.2vw]">
              Bronze <span className="text-gray-400 font-medium text-[0.95vw]">(Free)</span>
            </h3>
            <p className="text-gray-500 text-[0.72vw] font-normal mb-[0.9vw] leading-relaxed">
              Everything you need to explore and design your first interactive digital flipbook.
            </p>

            {/* Price */}
            <div className="mb-[1.1vw] flex items-baseline gap-[0.3vw]">
              <span className="text-[2vw] font-bold text-gray-800 tracking-tight leading-tight">
                ₹0
              </span>
              <span className="text-gray-400 font-normal text-[0.75vw]">/ forever</span>
            </div>

            {/* Action Button */}
            <div className="space-y-[0.35vw] mb-[1.3vw]">
              <button
                type="button"
                onClick={(e) => handlePlanCTA(e, 'free')}
                className={`w-full py-[0.5vw] px-[0.8vw] rounded-[0.5vw] font-medium text-[0.8vw] text-center block shadow-xs transition-all cursor-pointer ${
                  selectedCol === 'free' ? 'bg-[#ec5137] hover:bg-[#d94229] text-white' : 'border border-gray-300 hover:bg-gray-50 text-gray-700'
                }`}
              >
                Get Started Free
              </button>
            </div>

            {/* Features List */}
            <div className="space-y-[0.55vw] pt-[0.6vw] border-t border-gray-100">
              <p className="text-[0.86vw] font-semibold text-gray-900">Everything you need to get started</p>
              <ul className="space-y-[0.5vw] text-[0.72vw] text-gray-600 font-normal">
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'free' ? 'text-[#ec5137]' : 'text-gray-500'}`} />
                  <span>1 flipbook · 100 MB storage</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'free' ? 'text-[#ec5137]' : 'text-gray-500'}`} />
                  <span>12 pages per flipbook · 1 device</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'free' ? 'text-[#ec5137]' : 'text-gray-500'}`} />
                  <span>5 starter templates &amp; PDF conversion</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'free' ? 'text-[#ec5137]' : 'text-gray-500'}`} />
                  <span>Template logo &amp; company profile</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'free' ? 'text-[#ec5137]' : 'text-gray-500'}`} />
                  <span>Page flip effects &amp; image pop-ups</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'free' ? 'text-[#ec5137]' : 'text-gray-500'}`} />
                  <span>Social media sharing &amp; chat support</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'free' ? 'text-[#ec5137]' : 'text-gray-500'}`} />
                  <span>Default 3D models &amp; real-time shadows</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* CARD 2: SILVER */}
        <div
          onClick={() => setSelectedCol('basic')}
          className={`border rounded-[1vw] p-[1.5vw] shadow-sm hover:shadow-md transition-all flex flex-col justify-between cursor-pointer ${
            selectedCol === 'basic'
              ? 'bg-gradient-to-b from-[#fffaf8] to-white border-2 border-[#ec5137] ring-2 ring-[#ec5137]/10'
              : 'bg-white border-gray-200'
          }`}
        >
          <div>
            {/* Top Icon */}
            <div className={`w-[2.6vw] h-[2.6vw] rounded-[0.6vw] border flex items-center justify-center mb-[0.9vw] ${
              selectedCol === 'basic' ? 'bg-[#fff1ee] border-[#fecaca] text-[#ec5137]' : 'bg-gray-100 border-gray-200 text-gray-700'
            }`}>
              <Icon icon="fa6-solid:medal" className="w-[1.25vw] h-[1.25vw] text-[#94a3b8]" />
            </div>

            {/* Title & Description */}
            <h3 className="text-[1.2vw] font-semibold text-gray-800 mb-[0.2vw]">Silver</h3>
            <p className="text-gray-500 text-[0.72vw] font-normal mb-[0.9vw] leading-relaxed">
              Ideal for growing creators with custom branding, website embedding, and 3D previews.
            </p>

            {/* Price */}
            <div className="mb-[1.1vw]">
              <div className="flex items-baseline gap-[0.3vw]">
                <span className="text-[2vw] font-bold text-gray-800 tracking-tight leading-tight">
                  {isAnnual ? '₹1,958' : '₹1,999'}
                </span>
                <span className="text-gray-400 font-normal text-[0.75vw]">/ month</span>
              </div>
              {isAnnual && (
                <span className="text-[0.64vw] text-emerald-600 font-medium block mt-[0.12vw]">
                  Billed annually (₹23,500/yr) • Save ₹488 (2%)
                </span>
              )}
            </div>

            {/* Action Button */}
            <div className="space-y-[0.35vw] mb-[1.3vw]">
              <button
                type="button"
                onClick={(e) => handlePlanCTA(e, 'basic')}
                className={`w-full py-[0.5vw] px-[0.8vw] rounded-[0.5vw] font-medium text-[0.8vw] text-center block shadow-xs transition-all cursor-pointer ${
                  selectedCol === 'basic' ? 'bg-[#ec5137] hover:bg-[#d94229] text-white' : 'border border-gray-300 hover:bg-gray-50 text-gray-700'
                }`}
              >
                Choose Silver
              </button>
            </div>

            {/* Features List */}
            <div className="space-y-[0.55vw] pt-[0.6vw] border-t border-gray-100">
              <p className="text-[0.86vw] font-semibold text-gray-900">Everything in Bronze, plus</p>
              <ul className="space-y-[0.5vw] text-[0.72vw] text-gray-700 font-normal">
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'basic' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>5 flipbooks · 5 GB storage · 2 devices</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'basic' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>40–60 pages / book · 500 MB media</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'basic' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>30+ templates &amp; 720p PDF export</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'basic' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Website embedding &amp; page watermarks</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'basic' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Audio, GIFs, slideshow &amp; 6-field lead form</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'basic' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Password protection &amp; view analytics</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'basic' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>3 custom 3D models &amp; AR placement</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* CARD 3: GOLD */}
        <div
          onClick={() => setSelectedCol('premium')}
          className={`relative border rounded-[1vw] p-[1.5vw] shadow-sm hover:shadow-md transition-all flex flex-col justify-between cursor-pointer ${
            selectedCol === 'premium'
              ? 'bg-gradient-to-b from-[#fffaf8] to-white border-2 border-[#ec5137] ring-2 ring-[#ec5137]/10'
              : 'bg-white border-gray-200'
          }`}
        >
          {/* Most Popular Badge */}
          {selectedCol === 'premium' && (
            <div className="absolute top-[0.9vw] right-[0.9vw] bg-[#ec5137] text-white px-[0.55vw] py-[0.16vw] rounded-full flex items-center gap-[0.25vw] shadow-xs">
              <Icon icon="fa6-solid:crown" className="w-[0.65vw] h-[0.65vw]" />
              <span className="text-[0.62vw] font-medium tracking-wide">Most Popular</span>
            </div>
          )}

          <div>
            {/* Top Icon */}
            <div className={`w-[2.6vw] h-[2.6vw] rounded-[0.6vw] border flex items-center justify-center mb-[0.9vw] ${
              selectedCol === 'premium' ? 'bg-[#fff1ee] border-[#fecaca] text-[#ec5137]' : 'bg-gray-100 border-gray-200 text-gray-700'
            }`}>
              <Icon icon="fa6-solid:crown" className="w-[1.3vw] h-[1.3vw] text-[#d4a017]" />
            </div>

            {/* Title & Description */}
            <h3 className="text-[1.2vw] font-semibold text-gray-800 mb-[0.2vw]">Gold</h3>
            <p className="text-gray-500 text-[0.72vw] font-normal mb-[0.9vw] leading-relaxed">
              Engage customers and capture leads with batch publishing, white-label branding, and AR.
            </p>

            {/* Price */}
            <div className="mb-[1.1vw]">
              <div className="flex items-baseline gap-[0.3vw]">
                <span className="text-[2vw] font-bold text-gray-800 tracking-tight leading-tight">
                  {isAnnual ? '₹3,917' : '₹3,999'}
                </span>
                <span className="text-gray-400 font-normal text-[0.75vw]">/ month</span>
              </div>
              {isAnnual && (
                <span className="text-[0.64vw] text-emerald-600 font-medium block mt-[0.12vw]">
                  Billed annually (₹47,000/yr) • Save ₹988 (2%)
                </span>
              )}
            </div>

            {/* Action Button */}
            <div className="space-y-[0.35vw] mb-[1.3vw]">
              <button
                type="button"
                onClick={(e) => handlePlanCTA(e, 'premium')}
                className={`w-full py-[0.5vw] px-[0.8vw] rounded-[0.5vw] font-medium text-[0.8vw] text-center block shadow-xs transition-all flex items-center justify-center gap-[0.3vw] cursor-pointer ${
                  selectedCol === 'premium' ? 'bg-[#ec5137] hover:bg-[#d94229] text-white' : 'border border-gray-300 hover:bg-gray-50 text-gray-700'
                }`}
              >
                <span>Choose Gold</span>
                <ArrowRight className="w-[0.75vw] h-[0.75vw]" />
              </button>
            </div>

            {/* Features List */}
            <div className="space-y-[0.55vw] pt-[0.6vw] border-t border-orange-100">
              <p className="text-[0.86vw] font-semibold text-gray-900">Everything in Silver, plus</p>
              <ul className="space-y-[0.5vw] text-[0.72vw] text-gray-700 font-normal">
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'premium' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>25 flipbooks · 25 GB storage · 1 GB media</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'premium' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>100–150 pages / book · 50+ templates</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'premium' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Batch PDF conversion &amp; 1080p export</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'premium' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Remove FlipiBook layout watermark</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'premium' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>URL media embeds, QR codes &amp; languages</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'premium' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Lead export, geolocation &amp; private sharing</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'premium' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>10 3D models, render export &amp; AR rotation</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* CARD 4: DIAMOND */}
        <div
          onClick={() => setSelectedCol('pro')}
          className={`border rounded-[1vw] p-[1.5vw] shadow-sm hover:shadow-md transition-all flex flex-col justify-between cursor-pointer ${
            selectedCol === 'pro'
              ? 'bg-gradient-to-b from-[#fffaf8] to-white border-2 border-[#ec5137] ring-2 ring-[#ec5137]/10'
              : 'bg-white border-gray-200'
          }`}
        >
          <div>
            {/* Top Icon */}
            <div className={`w-[2.6vw] h-[2.6vw] rounded-[0.6vw] border flex items-center justify-center mb-[0.9vw] ${
              selectedCol === 'pro' ? 'bg-[#fff1ee] border-[#fecaca] text-[#ec5137]' : 'bg-gray-100 border-gray-200 text-gray-700'
            }`}>
              <Icon icon="fa6-solid:gem" className="w-[1.3vw] h-[1.3vw] text-[#38bdf8]" />
            </div>

            {/* Title & Description */}
            <h3 className="text-[1.2vw] font-semibold text-gray-800 mb-[0.2vw]">Diamond</h3>
            <p className="text-gray-500 text-[0.72vw] font-normal mb-[0.9vw] leading-relaxed">
              Scale your team with unlimited flipbooks, 2K–4K exports, and full 3D &amp; AR capabilities.
            </p>

            {/* Price */}
            <div className="mb-[1.1vw]">
              <div className="flex items-baseline gap-[0.3vw]">
                <span className="text-[2vw] font-bold text-gray-800 tracking-tight leading-tight">
                  {isAnnual ? '₹9,833' : '₹9,999'}
                </span>
                <span className="text-gray-400 font-normal text-[0.75vw]">/ month</span>
              </div>
              {isAnnual && (
                <span className="text-[0.64vw] text-emerald-600 font-medium block mt-[0.12vw]">
                  Billed annually (₹1,18,000/yr) • Save ₹1,988 (2%)
                </span>
              )}
            </div>

            {/* Action Button */}
            <div className="space-y-[0.35vw] mb-[1.3vw]">
              <button
                type="button"
                onClick={(e) => handlePlanCTA(e, 'pro')}
                className={`w-full py-[0.5vw] px-[0.8vw] rounded-[0.5vw] font-medium text-[0.8vw] text-center block shadow-xs transition-all flex items-center justify-center gap-[0.3vw] cursor-pointer ${
                  selectedCol === 'pro' ? 'bg-[#ec5137] hover:bg-[#d94229] text-white' : 'border border-gray-300 hover:bg-gray-50 text-gray-700'
                }`}
              >
                <span>Choose Diamond</span>
                <ArrowRight className="w-[0.75vw] h-[0.75vw]" />
              </button>
            </div>

            {/* Features List */}
            <div className="space-y-[0.55vw] pt-[0.6vw] border-t border-gray-100">
              <p className="text-[0.86vw] font-semibold text-gray-900">Everything in Gold, plus</p>
              <ul className="space-y-[0.5vw] text-[0.72vw] text-gray-600 font-normal">
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'pro' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Unlimited flipbooks &amp; storage · 5 devices</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'pro' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>200–250 pages / book · 5 GB media</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'pro' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>100+ templates &amp; 2K–4K PDF export</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'pro' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Full typography, grid masking &amp; QR tools</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'pro' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Geolocation &amp; device analytics tracking</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'pro' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>Unlimited 3D models, textures &amp; exports</span>
                </li>
                <li className="flex items-start gap-[0.45vw]">
                  <Icon icon="teenyicons:tick-circle-solid" className={`w-[0.9vw] h-[0.9vw] shrink-0 mt-[0.1vw] ${selectedCol === 'pro' ? 'text-[#ec5137]' : 'text-gray-600'}`} />
                  <span>QR AR access, hotspots, occlusion &amp; bookshelf</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

      </div>
    </section>
  );
};

export default PricingCards;
