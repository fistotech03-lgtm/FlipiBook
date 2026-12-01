import React from 'react';
import { Check, Minus } from 'lucide-react';

const CHECK = { type: 'check' };
const DASH = { type: 'dash' };

const COMPARISON_SECTIONS = [
  {
    title: '1. General & Storage',
    rows: [
      { label: 'Storage Capacity', values: ['100 MB', '5 GB', '25 GB', 'Unlimited'] },
      { label: 'Number of Flipbooks', values: ['1', '5', '25', 'Unlimited'] },
      { label: 'Maximum Pages per Flipbook', values: ['12 pages', '40–60 pages', '100–150 pages', '200–250 pages'] },
      { label: 'Maximum File Media Storage', values: ['100 MB', '500 MB', '1 GB', '5 GB'] },
      { label: 'Number of Devices', values: ['1', '2', '2', '5'] },
    ],
  },
  {
    title: '2. File Creation & Publishing',
    rows: [
      { label: 'PDF, Word, and PowerPoint File Conversion', values: ['PDF only', 'PDF & Word', 'All formats', 'All formats'] },
      { label: 'Batch Convert PDFs to Flipbooks', values: [DASH, DASH, CHECK, CHECK] },
      { label: 'Automatic Link Detection in PDF Files', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Flipbook Preview and Publishing', values: ['Design only (no publishing)', CHECK, CHECK, CHECK] },
      { label: 'Create Flipbooks from Scratch', values: ['Design only (no publishing)', CHECK, CHECK, CHECK] },
    ],
  },
  {
    title: '3. Templates & Design Library',
    rows: [
      { label: 'Number of Available Templates', values: ['5', '30+', '50+', '100+'] },
      { label: 'Template Customization', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'High-Quality PDF Export', values: [DASH, '720p', '1080p', '2K–4K'] },
    ],
  },
  {
    title: '4. Branding & Sharing',
    rows: [
      { label: 'Add Template Logo & Company Profile', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'Custom Branding Watermark Inside Pages', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Remove Flipbook Watermark from Layout', values: [DASH, DASH, CHECK, CHECK] },
      { label: 'Website Embedding', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Sharing (Social Media, QR Code, Direct Link)', values: ['Social media', 'Social & direct link', 'Social & direct link', 'All options'] },
    ],
  },
  {
    title: '5. Layout & Design Customization',
    rows: [
      { label: 'Themes and Layouts', values: ['Default', CHECK, CHECK, CHECK] },
      { label: 'Customizable Lead Capture Forms', values: [DASH, 'Up to 6 fields', CHECK, CHECK] },
      { label: 'Image Gallery Pop-ups', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'Page Flip Effects (Hard Cover, Soft Cover)', values: [CHECK, CHECK, CHECK, CHECK] },
    ],
  },
  {
    title: '6. Interactive Editor & Multimedia',
    rows: [
      { label: 'Customizable Auto-Turn, Thumbnail, Navigation, and Zoom Settings', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'Language Options', values: [DASH, DASH, CHECK, CHECK] },
      { label: 'Interactive Multimedia Elements (Videos, Images, GIFs, Icons, Audio)', values: ['Images only', 'Images, GIFs & icons', CHECK, CHECK] },
      { label: 'Image, Video, and Audio URL Embedding', values: [DASH, DASH, CHECK, CHECK] },
      { label: 'Customizable Pop-up Templates', values: [DASH, 'Default', 'Plan-based templates', 'All templates'] },
      { label: 'Shapes', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'Grid Masking', values: ['Basic shapes only', 'Plan-based', 'Plan-based', CHECK] },
      { label: 'Buttons', values: ['Default', CHECK, CHECK, CHECK] },
      { label: 'Typography & Titles', values: ['Default typography', 'Custom typography', 'Custom typography', 'Full library'] },
      { label: 'Audio Elements', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Tables', values: ['Default', CHECK, CHECK, CHECK] },
      { label: 'Slideshow', values: [DASH, '1 slideshow', CHECK, CHECK] },
      { label: 'Map', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'QR Code', values: [DASH, DASH, 'Up to 2', CHECK] },
    ],
  },
  {
    title: '7. Analytics, Marketing & Sales',
    rows: [
      { label: 'Total Flipbook Views', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Average Time Spent per Page', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Lead Capture Forms', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Lead Data Export and Email Sharing', values: [DASH, 'View only', 'View & export', CHECK] },
      { label: 'Geolocation and Device Tracking', values: [DASH, DASH, 'Geolocation only', CHECK] },
    ],
  },
  {
    title: '8. Security, Privacy & Compliance',
    rows: [
      { label: 'Password-Protected Flipbooks', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Public Publishing', values: [CHECK, CHECK, CHECK, CHECK] },
    ],
  },
  {
    title: '9. Support & Professional Services',
    rows: [
      { label: 'Private Sharing with Specific Email Addresses', values: [DASH, DASH, CHECK, CHECK] },
      { label: 'Flipbook Deactivation', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'Chat Support', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'Priority Ticket Support', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Dedicated Technical Support', values: [DASH, 'Email', 'Email & phone', 'Email & phone'] },
      { label: 'Notifications', values: ['In-app', 'In-app', 'Email & in-app', 'Email, phone & in-app'] },
    ],
  },
  {
    title: '10. 3D Editor Studio',
    rows: [
      { label: 'Number of 3D Model Uploads', values: ['Default presets', '3 models', '10 models', 'Unlimited'] },
      { label: '3D Material Customization', values: [DASH, 'Plan-based', 'Plan-based', CHECK] },
      { label: 'Custom Texture Upload', values: [DASH, DASH, DASH, CHECK] },
      { label: 'Lighting and Environment Settings', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'Realistic Shadow Rendering', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: '3D Model and Render Export and Save (PNG, JPG, PDF, GLB, GIF)', values: [DASH, DASH, 'Render export only', CHECK] },
    ],
  },
  {
    title: '11. Augmented Reality (AR)',
    rows: [
      { label: 'QR Code-Based AR Access', values: [DASH, DASH, DASH, CHECK] },
      { label: 'Real-World 3D Model Placement', values: [DASH, CHECK, CHECK, CHECK] },
      { label: '3D Rotation and Zoom Customization', values: [DASH, DASH, CHECK, CHECK] },
      { label: 'Interactive AR Hotspots', values: [DASH, DASH, DASH, CHECK] },
      { label: 'Real-Time Shadow', values: [CHECK, CHECK, CHECK, CHECK] },
      { label: 'AR Occlusion (Compatible Mobile Devices Only)', values: [DASH, DASH, DASH, CHECK] },
    ],
  },
  {
    title: '12. My Shelf – Digital Bookshelf',
    rows: [
      { label: 'Shared Folders', values: [DASH, CHECK, CHECK, CHECK] },
      { label: 'Customized Digital Bookshelf', values: [DASH, 'Plan-based', 'Plan-based', CHECK] },
      { label: 'Shelf and Book Count', values: [DASH, 'Plan-based', 'Plan-based', CHECK] },
    ],
  },
];

const COL_KEYS = ['free', 'basic', 'premium', 'pro'];

const PricingComparisonTable = ({ selectedCol, setSelectedCol, isAnnual }) => {
  const getColBg = (colKey, isHeader = false) => {
    if (selectedCol === colKey) {
      return 'bg-[#fff0ed] border-b border-[#fcd5ce] transition-colors duration-200';
    }
    return isHeader
      ? 'bg-[#f8f9fa] border-b border-gray-200 transition-colors duration-200'
      : 'border-b border-gray-200 transition-colors duration-200';
  };

  const renderCellValue = (val, colIdx) => {
    if (val && typeof val === 'object') {
      if (val.type === 'check') {
        return <Check className="w-[1vw] h-[1vw] text-[#16A34A] mx-auto stroke-[2.5]" />;
      }
      if (val.type === 'dash') {
        return <Minus className="w-[0.9vw] h-[0.9vw] text-gray-300 mx-auto" />;
      }
    }
    const textTone =
      colIdx === 0
        ? 'text-gray-600'
        : colIdx === 3
        ? 'font-semibold text-gray-900'
        : 'font-medium text-gray-800';
    return <span className={textTone}>{val}</span>;
  };

  return (
    <section className="py-[3vw] px-[3vw] max-w-[92vw] mx-auto">
      {/* Section Header */}
      <div className="text-center mb-[1.8vw]">
        <h2 className="text-[1.5vw] font-bold text-gray-800 tracking-tight leading-tight">
          Compare Plans &amp; <span className="text-[#ec5137]">Features</span>
        </h2>
        <p className="text-gray-500 mt-[0.25vw] text-[0.78vw] font-normal max-w-[40vw] mx-auto">
          Explore what each plan includes and find the one that fits your publication needs.
        </p>
      </div>

      {/* Comparison Table Container */}
      <div className="rounded-[0.8vw] border border-gray-200 shadow-sm bg-white overflow-hidden">
        <table className="w-full text-left border-collapse">
          {/* Table Header */}
          <thead>
            <tr className="bg-[#333333] border-b border-[#222222] divide-x divide-[#444444]">
              <th className="w-[32%] bg-[#333333] text-white font-bold py-[1.1vw] px-[1.5vw] text-[1vw]">
                Features
              </th>
              <th
                onClick={() => setSelectedCol('free')}
                className={`w-[17%] font-bold text-center py-[1.1vw] px-[1.2vw] text-[1vw] cursor-pointer select-none transition-colors duration-200 ${
                  selectedCol === 'free' ? 'bg-[#444444] text-white' : 'bg-[#333333] text-white hover:bg-[#3d3d3d]'
                }`}
              >
                <div className="text-white">Bronze</div>
                <div className={`text-[0.76vw] font-normal mt-[0.1vw] ${selectedCol === 'free' ? 'text-gray-200' : 'text-gray-400'}`}>
                  Free
                </div>
              </th>
              <th
                onClick={() => setSelectedCol('basic')}
                className={`w-[17%] text-center py-[1.1vw] px-[1.2vw] cursor-pointer select-none transition-colors duration-200 ${
                  selectedCol === 'basic' ? 'bg-[#444444] text-white' : 'bg-[#333333] text-white hover:bg-[#3d3d3d]'
                }`}
              >
                <div className="font-bold text-[0.98vw] text-white">Silver</div>
                <div className={`text-[0.76vw] font-normal mt-[0.1vw] ${selectedCol === 'basic' ? 'text-gray-200' : 'text-gray-400'}`}>
                  {isAnnual ? '₹1,958 /mo' : '₹1,999 /mo'}
                </div>
              </th>
              <th
                onClick={() => setSelectedCol('premium')}
                className={`w-[17%] text-center py-[1.1vw] px-[1.2vw] cursor-pointer select-none transition-colors duration-200 ${
                  selectedCol === 'premium' ? 'bg-[#444444] text-white' : 'bg-[#333333] text-white hover:bg-[#3d3d3d]'
                }`}
              >
                <div className="font-bold text-[0.98vw] text-white">Gold</div>
                <div className={`text-[0.76vw] font-normal mt-[0.1vw] ${selectedCol === 'premium' ? 'text-gray-200' : 'text-gray-400'}`}>
                  {isAnnual ? '₹3,917 /mo' : '₹3,999 /mo'}
                </div>
              </th>
              <th
                onClick={() => setSelectedCol('pro')}
                className={`w-[17%] text-center py-[1.1vw] px-[1.2vw] cursor-pointer select-none transition-colors duration-200 ${
                  selectedCol === 'pro' ? 'bg-[#444444] text-white' : 'bg-[#333333] text-white hover:bg-[#3d3d3d]'
                }`}
              >
                <div className="font-bold text-[0.98vw] text-white">Diamond</div>
                <div className={`text-[0.76vw] font-normal mt-[0.1vw] ${selectedCol === 'pro' ? 'text-gray-200' : 'text-gray-400'}`}>
                  {isAnnual ? '₹9,833 /mo' : '₹9,999 /mo'}
                </div>
              </th>
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-gray-100 text-[0.86vw] text-gray-600 font-normal">
            {COMPARISON_SECTIONS.map((section) => (
              <React.Fragment key={section.title}>
                <tr className="text-gray-800">
                  <td className="py-[0.85vw] px-[1.5vw] font-bold text-[0.95vw] tracking-wide bg-[#eeeeee]">
                    {section.title}
                  </td>
                  <td className="bg-[#eeeeee]"></td>
                  <td className="bg-[#eeeeee]"></td>
                  <td className="bg-[#eeeeee]"></td>
                  <td className="bg-[#eeeeee]"></td>
                </tr>

                {section.rows.map((row) => (
                  <tr key={row.label} className="hover:bg-transparent transition-colors divide-x divide-gray-100">
                    <td className="py-[0.85vw] px-[1.5vw] font-medium text-gray-800 border-b border-gray-100 text-[0.86vw]">
                      <div className="flex items-center justify-between gap-[0.5vw] group relative">
                        <span>{row.label}</span>
                        <div className="relative inline-flex items-center shrink-0 group/tip">
                          <span className="w-[1.05vw] h-[1.05vw] rounded-full bg-gray-100 border border-gray-200 text-gray-400 group-hover/tip:bg-gray-200 group-hover/tip:text-gray-600 flex items-center justify-center text-[0.65vw] font-medium italic cursor-default transition-colors select-none">
                            i
                          </span>
                          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-[0.4vw] hidden group-hover/tip:flex flex-col z-50 pointer-events-none">
                            <div className="bg-[#222222] text-white text-[0.72vw] font-normal px-[0.75vw] py-[0.45vw] rounded-[0.35vw] shadow-xl whitespace-normal w-max max-w-[18vw] leading-relaxed text-left">
                              Detailed feature specifications and usage limits for {row.label}.
                            </div>
                            <div className="w-0 h-0 border-x-[0.35vw] border-x-transparent border-t-[0.35vw] border-t-[#222222] self-center"></div>
                          </div>
                        </div>
                      </div>
                    </td>

                    {row.values.map((val, colIdx) => {
                      const colKey = COL_KEYS[colIdx];
                      return (
                        <td
                          key={colKey}
                          onClick={() => setSelectedCol(colKey)}
                          className={`py-[0.85vw] px-[1.2vw] text-center cursor-pointer ${getColBg(colKey)}`}
                        >
                          {renderCellValue(val, colIdx)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default PricingComparisonTable;
