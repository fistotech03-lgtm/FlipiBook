import React from 'react';
import { ExternalLink, Globe, MessageCircle } from 'lucide-react';

export default function ProfileDetailsTab({ user, profile }) {
  const p = profile || {};
  const u = user || {};

  // Form values mapped dynamically from profile and user
  const fullName = p.fullName || p.name || u.name || '-';
  const displayName = p.displayName || u.displayName || u.name || '-';
  const emailAddress = p.emailAddress || p.email || u.emailId || u.email || '-';
  const profileType = p.profileType || p.accountType || u.profileType || u.accountType || 'Individual';

  const companyName = p.companyName || '-';
  const industryType = p.industryType || p.industry || '-';
  const companySize = p.companySize || p.teamSize || u.companySize || u.teamSize || '-';
  const businessEmail = p.businessEmail || p.companyEmail || '-';
  
  const rawServices = p.services || p.skills || u.services || [];
  const servicesList = Array.isArray(rawServices) && rawServices.length > 0
    ? rawServices
    : (typeof rawServices === 'string' && rawServices.trim() ? [rawServices] : []);
    
  const aboutBio = p.about || p.bio || '-';

  const rawPhone = p.mobile || p.phone || p.contact1 || u.mobile || '';
  const countryCode = p.countryCode || p.contact1CountryCode || '+91';
  const contactNumber = rawPhone ? `${countryCode} ${rawPhone}` : (p.contactNumber || '-');
  
  const rawAltPhone = p.alternateNumber || p.contact2 || '';
  const altCountryCode = p.contact2CountryCode || '+91';
  const alternateNumber = rawAltPhone ? `${altCountryCode} ${rawAltPhone}` : '-';

  // Construct full address from parts if full address string is not set
  const addressParts = [p.address || p.address1, p.address2].filter(Boolean);
  const address = addressParts.length > 0 ? addressParts.join(', ') : '-';
  const city = p.city || '-';
  const state = p.state || '-';
  const country = p.country || 'India';
  const pinCode = p.pinCode || p.pincode || p.zipCode || '-';

  const website = p.website || p.socials?.website || '-';
  const instagram = p.socials?.instagram || p.instagram || '-';
  const linkedin = p.socials?.linkedin || p.linkedin || '-';
  const facebook = p.socials?.facebook || p.facebook || '-';
  const whatsapp = p.socials?.whatsapp || p.whatsapp || '-';

  const visibility = p.visibilitySettings || p.visibility || {};
  const showProfileInExplore = visibility.showInExplore ?? visibility.showProfileInExplore ?? true;
  const showContactLocation = visibility.showContact ?? visibility.showContactLocation ?? true;
  const showSocialMediaLinks = visibility.showSocial ?? visibility.showSocialMediaLinks ?? true;

  return (
    <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[1.5vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-[1.6vw] font-sans">
      {/* Title & Subtitle */}
      <div>
        <h2 className="text-[1.1vw] font-semibold text-slate-900 tracking-tight leading-none">Profile Details</h2>
        <p className="text-[0.76vw] text-slate-500 mt-[0.25vw] leading-tight">
          User's personal and professional information.
        </p>
      </div>

      {/* 01 Personal Information */}
      <div className="space-y-[0.8vw]">
        <div className="flex items-center gap-[0.45vw]">
          <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">01</span>
          <h3 className="text-[0.95vw] font-semibold text-slate-900">Personal Information</h3>
        </div>

        <div className="grid grid-cols-2 gap-x-[3vw] gap-y-[0.85vw] bg-slate-50/50 rounded-[0.65vw] border border-slate-100 p-[1.1vw]">
          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">Full Name</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{fullName}</span>
          </div>

          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">Display Name</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{displayName}</span>
          </div>

          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">Email Address</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{emailAddress}</span>
          </div>

          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">Profile Type</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{profileType}</span>
          </div>
        </div>
      </div>

      {/* 02 Professional Information */}
      <div className="space-y-[0.8vw]">
        <div className="flex items-center gap-[0.45vw]">
          <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">02</span>
          <h3 className="text-[0.95vw] font-semibold text-slate-900">Professional Information</h3>
        </div>

        <div className="bg-slate-50/50 rounded-[0.65vw] border border-slate-100 p-[1.1vw] space-y-[0.9vw]">
          <div className="grid grid-cols-2 gap-x-[3vw] gap-y-[0.85vw]">
            <div>
              <span className="text-[0.72vw] text-slate-400 block font-medium">Company Name</span>
              <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{companyName}</span>
            </div>

            <div>
              <span className="text-[0.72vw] text-slate-400 block font-medium">Industry Type</span>
              <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{industryType}</span>
            </div>

            <div>
              <span className="text-[0.72vw] text-slate-400 block font-medium">Company Size</span>
              <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{companySize}</span>
            </div>

            <div>
              <span className="text-[0.72vw] text-slate-400 block font-medium">Business Email</span>
              <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{businessEmail}</span>
            </div>
          </div>

          {/* Services / Expertise Badges */}
          <div className="pt-[0.1vw]">
            <span className="text-[0.72vw] text-slate-400 block font-medium mb-[0.4vw]">Services / Expertise</span>
            {servicesList.length > 0 ? (
              <div className="flex flex-wrap items-center gap-[0.45vw]">
                {servicesList.map((item, idx) => (
                  <span
                    key={idx}
                    className="px-[0.75vw] py-[0.22vw] rounded-full text-[0.74vw] font-medium text-slate-700 bg-white border border-slate-200/80 shadow-2xs"
                  >
                    {item}
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-[0.82vw] font-semibold text-slate-500 block">-</span>
            )}
          </div>

          {/* About / Bio */}
          <div className="pt-[0.1vw]">
            <span className="text-[0.72vw] text-slate-400 block font-medium mb-[0.25vw]">About / Bio</span>
            <p className="text-[0.8vw] text-slate-700 leading-relaxed font-medium">
              {aboutBio}
            </p>
          </div>
        </div>
      </div>

      {/* 03 Contact & Location */}
      <div className="space-y-[0.8vw]">
        <div className="flex items-center gap-[0.45vw]">
          <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">03</span>
          <h3 className="text-[0.95vw] font-semibold text-slate-900">Contact & Location</h3>
        </div>

        <div className="grid grid-cols-2 gap-x-[3vw] gap-y-[0.85vw] bg-slate-50/50 rounded-[0.65vw] border border-slate-100 p-[1.1vw]">
          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">Contact Number</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{contactNumber}</span>
          </div>

          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">Alternate Number</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{alternateNumber}</span>
          </div>

          <div className="col-span-2">
            <span className="text-[0.72vw] text-slate-400 block font-medium">Address</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{address}</span>
          </div>

          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">City</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{city}</span>
          </div>

          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">State</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{state}</span>
          </div>

          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">Country</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{country}</span>
          </div>

          <div>
            <span className="text-[0.72vw] text-slate-400 block font-medium">Pin Code</span>
            <span className="text-[0.82vw] font-semibold text-slate-900 block mt-[0.15vw]">{pinCode}</span>
          </div>
        </div>
      </div>

      {/* 04 Social Media & Links */}
      <div className="space-y-[0.8vw]">
        <div className="flex items-center gap-[0.45vw]">
          <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">04</span>
          <h3 className="text-[0.95vw] font-semibold text-slate-900">Social Media & Links</h3>
        </div>

        <div className="bg-slate-50/50 rounded-[0.65vw] border border-slate-100 divide-y divide-slate-100 px-[1.1vw]">
          {/* Website */}
          <div className="flex items-center justify-between py-[0.7vw]">
            <div className="flex items-center gap-[0.8vw]">
              <div className="text-slate-500">
                <Globe size="1vw" strokeWidth={1.8} />
              </div>
              <div>
                <span className="text-[0.72vw] text-slate-400 block font-medium">Website</span>
                <span className="text-[0.82vw] font-semibold text-slate-900 block">{website}</span>
              </div>
            </div>
            {website !== '-' && (
              <a
                href={website.startsWith('http') ? website : `https://${website}`}
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 hover:text-[#F05338] transition"
              >
                <ExternalLink size="0.95vw" />
              </a>
            )}
          </div>

          {/* Instagram */}
          <div className="flex items-center justify-between py-[0.7vw]">
            <div className="flex items-center gap-[0.8vw]">
              <div className="text-slate-500">
                <svg viewBox="0 0 24 24" width="1vw" height="1vw" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
                </svg>
              </div>
              <div>
                <span className="text-[0.72vw] text-slate-400 block font-medium">Instagram</span>
                <span className="text-[0.82vw] font-semibold text-slate-900 block">{instagram}</span>
              </div>
            </div>
            {instagram !== '-' && (
              <a
                href={instagram.startsWith('http') ? instagram : `https://${instagram}`}
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 hover:text-[#F05338] transition"
              >
                <ExternalLink size="0.95vw" />
              </a>
            )}
          </div>

          {/* LinkedIn */}
          <div className="flex items-center justify-between py-[0.7vw]">
            <div className="flex items-center gap-[0.8vw]">
              <div className="text-slate-500">
                <svg viewBox="0 0 24 24" width="1vw" height="1vw" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"></path>
                  <rect x="2" y="9" width="4" height="12"></rect>
                  <circle cx="4" cy="4" r="2"></circle>
                </svg>
              </div>
              <div>
                <span className="text-[0.72vw] text-slate-400 block font-medium">LinkedIn</span>
                <span className="text-[0.82vw] font-semibold text-slate-900 block">{linkedin}</span>
              </div>
            </div>
            {linkedin !== '-' && (
              <a
                href={linkedin.startsWith('http') ? linkedin : `https://${linkedin}`}
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 hover:text-[#F05338] transition"
              >
                <ExternalLink size="0.95vw" />
              </a>
            )}
          </div>

          {/* Facebook */}
          <div className="flex items-center justify-between py-[0.7vw]">
            <div className="flex items-center gap-[0.8vw]">
              <div className="text-slate-500">
                <svg viewBox="0 0 24 24" width="1vw" height="1vw" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path>
                </svg>
              </div>
              <div>
                <span className="text-[0.72vw] text-slate-400 block font-medium">Facebook</span>
                <span className="text-[0.82vw] font-semibold text-slate-900 block">{facebook}</span>
              </div>
            </div>
            {facebook !== '-' && (
              <a
                href={facebook.startsWith('http') ? facebook : `https://${facebook}`}
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 hover:text-[#F05338] transition"
              >
                <ExternalLink size="0.95vw" />
              </a>
            )}
          </div>

          {/* WhatsApp */}
          <div className="flex items-center justify-between py-[0.7vw]">
            <div className="flex items-center gap-[0.8vw]">
              <div className="text-slate-500">
                <MessageCircle size="1vw" strokeWidth={1.8} />
              </div>
              <div>
                <span className="text-[0.72vw] text-slate-400 block font-medium">WhatsApp</span>
                <span className="text-[0.82vw] font-semibold text-slate-900 block">{whatsapp}</span>
              </div>
            </div>
            {whatsapp !== '-' && whatsapp.startsWith('http') && (
              <a
                href={whatsapp}
                target="_blank"
                rel="noreferrer"
                className="text-slate-400 hover:text-[#F05338] transition"
              >
                <ExternalLink size="0.95vw" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* 05 Profile Visibility */}
      <div className="space-y-[0.8vw]">
        <div className="flex items-center gap-[0.45vw]">
          <span className="text-[0.72vw] font-semibold text-[#F05338] bg-orange-50 px-[0.45vw] py-[0.1vw] rounded-[0.3vw]">05</span>
          <h3 className="text-[0.95vw] font-semibold text-slate-900">Profile Visibility</h3>
        </div>

        <div className="bg-slate-50/50 rounded-[0.65vw] border border-slate-100 divide-y divide-slate-100 px-[1.1vw]">
          {/* Show Profile in Explore */}
          <div className="flex items-center justify-between py-[0.75vw]">
            <div>
              <span className="text-[0.82vw] font-semibold text-slate-900 block">Show Profile in Explore</span>
              <span className="text-[0.72vw] text-slate-400 block mt-[0.05vw]">Public profile visibility</span>
            </div>
            <span
              className={`px-[0.75vw] py-[0.2vw] rounded-full text-[0.72vw] font-medium ${
                showProfileInExplore
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                  : 'bg-slate-100 text-slate-600 border border-slate-200'
              }`}
            >
              {showProfileInExplore ? 'Enabled' : 'Disabled'}
            </span>
          </div>

          {/* Contact & Location */}
          <div className="flex items-center justify-between py-[0.75vw]">
            <span className="text-[0.82vw] font-semibold text-slate-800">Contact & Location</span>
            <span
              className={`px-[0.75vw] py-[0.2vw] rounded-full text-[0.72vw] font-medium ${
                showContactLocation
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                  : 'bg-slate-100 text-slate-600 border border-slate-200'
              }`}
            >
              {showContactLocation ? 'Enabled' : 'Disabled'}
            </span>
          </div>

          {/* Social Media Links */}
          <div className="flex items-center justify-between py-[0.75vw]">
            <span className="text-[0.82vw] font-semibold text-slate-800">Social Media Links</span>
            <span
              className={`px-[0.75vw] py-[0.2vw] rounded-full text-[0.72vw] font-medium ${
                showSocialMediaLinks
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                  : 'bg-slate-100 text-slate-600 border border-slate-200'
              }`}
            >
              {showSocialMediaLinks ? 'Enabled' : 'Disabled'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
