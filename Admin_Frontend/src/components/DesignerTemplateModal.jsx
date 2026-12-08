import React, { useState, useEffect, useRef } from 'react';
import { X, Check, Minus, Plus, ChevronDown } from 'lucide-react';
import DesignerTemplateThumbnail from './DesignerTemplateThumbnail';

const TEMPLATE_CATEGORIES = [
  'Product Based',
  'Product Catalogue',
  'Business',
  'Portfolio',
  'Brochure',
  'Magazine',
];

const PAGE_SIZES = [
  { value: 'A4 (210 × 297 mm)', label: 'A4', dims: '210 × 297 mm' },
  { value: 'A3 (297 × 420 mm)', label: 'A3', dims: '297 × 420 mm' },
  { value: 'A5 (148 × 210 mm)', label: 'A5', dims: '148 × 210 mm' },
  { value: 'Letter (216 × 279 mm)', label: 'Letter', dims: '216 × 279 mm' },
  { value: 'Legal (216 × 356 mm)', label: 'Legal', dims: '216 × 356 mm' },
  { value: 'DL (99 × 210 mm)', label: 'DL', dims: '99 × 210 mm' },
];

/**
 * Custom rounded dropdown matching the Create/Edit Template modal styling.
 */
function ModalDropdown({ value, options, onChange, formatOption }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const normalized = options.map((opt) =>
    typeof opt === 'string' ? { value: opt, label: opt, dims: '' } : opt
  );
  const selected = normalized.find((o) => o.value === value) || normalized[0];
  const displayText = formatOption
    ? formatOption(selected)
    : selected?.dims
    ? `${selected.label} (${selected.dims})`
    : selected?.label || value;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg border text-xs text-gray-800 bg-white transition cursor-pointer ${
          open
            ? 'border-[#EB4B36] ring-2 ring-[#EB4B36]/15'
            : 'border-gray-200 hover:border-gray-300'
        }`}
      >
        <span className="truncate font-medium text-gray-800">{displayText}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-gray-400 shrink-0 ml-2 transition-transform duration-150 ${
            open ? 'rotate-180 text-[#EB4B36]' : ''
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-[60] bg-white rounded-xl border border-gray-200 shadow-[0_10px_28px_rgba(17,24,39,0.12)] py-1 max-h-[210px] overflow-y-auto">
          {normalized.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs transition cursor-pointer text-left ${
                  isSelected
                    ? 'bg-[#FEF2F2] text-[#EB4B36] font-semibold'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <span>{opt.label}</span>
                  {opt.dims && (
                    <span
                      className={`text-[11px] font-normal ${
                        isSelected ? 'text-[#EB4B36]/80' : 'text-gray-400'
                      }`}
                    >
                      ({opt.dims})
                    </span>
                  )}
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#EB4B36] shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Create / Edit Template modal matching the Designer Create New Template UI:
 * Basic Information, Page Setup (Page Size, Orientation, Number of Pages),
 * and Template Thumbnail preview/upload.
 */
export default function DesignerTemplateModal({
  isOpen,
  onClose,
  onSave,
  initialTemplate = null,
  defaultTemplateCode = 'DESIGNER001',
}) {
  const [title, setTitle] = useState('');
  const [templateCode, setTemplateCode] = useState(defaultTemplateCode);
  const [category, setCategory] = useState('Product Based');
  const [description, setDescription] = useState('');
  const [pageSize, setPageSize] = useState('A4 (210 × 297 mm)');
  const [orientation, setOrientation] = useState('Portrait');
  const [pages, setPages] = useState(20);
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialTemplate) {
      setTitle(initialTemplate.title || '');
      setTemplateCode(initialTemplate.templateCode || defaultTemplateCode);
      setCategory(initialTemplate.category || 'Product Based');
      setDescription(initialTemplate.description || '');
      setPageSize(
        initialTemplate.pageSize === 'US Letter (216 × 279 mm)'
          ? 'Letter (216 × 279 mm)'
          : initialTemplate.pageSize || 'A4 (210 × 297 mm)'
      );
      setOrientation(initialTemplate.orientation || 'Portrait');
      setPages(initialTemplate.pages || 20);
      setThumbnailUrl(initialTemplate.thumbnailUrl || '');
    } else {
      setTitle('');
      setTemplateCode(defaultTemplateCode);
      setCategory('Product Based');
      setDescription('');
      setPageSize('A4 (210 × 297 mm)');
      setOrientation('Portrait');
      setPages(20);
      setThumbnailUrl('');
    }
    setError('');
  }, [isOpen, initialTemplate, defaultTemplateCode]);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setThumbnailUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a template name.');
      return;
    }
    if (!description.trim()) {
      setError('Please enter a template description.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');
      await onSave({
        title: title.trim(),
        templateCode: templateCode.trim() || defaultTemplateCode,
        category,
        description: description.trim(),
        pageSize,
        orientation,
        pages: Math.max(1, Number(pages) || 1),
        accentColor: initialTemplate?.accentColor || '#EC5137',
        thumbnailUrl,
        status: initialTemplate?.status || 'Draft',
      });
      onClose();
    } catch (err) {
      setError(
        err?.response?.data?.message || err?.message || 'Failed to save template.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-3">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[590px] bg-white rounded-2xl shadow-2xl border border-gray-200/90"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between px-5 pt-3.5 pb-3 border-b border-gray-100 rounded-t-2xl bg-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] border border-[#FECACA]/70 flex items-center justify-center text-[#EB4B36] shrink-0">
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <path d="M12 18l4-4-2-2-4 4v2h2z" />
              </svg>
            </div>
            <div>
              <h2 className="text-[16px] font-bold text-[#111827] leading-tight">
                {initialTemplate ? 'Edit Template' : 'Create New Template'}
              </h2>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Enter the template details and configure your page setup.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="px-5 py-3.5 space-y-3">
          {error && (
            <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-600">
              {error}
            </div>
          )}

          {initialTemplate?.hasCorrections && initialTemplate?.correctionNote && (
            <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              <span className="font-semibold">Reviewer Corrections: </span>
              {initialTemplate.correctionNote}
            </div>
          )}

          {/* Section 1: Basic Information */}
          <div className="space-y-2.5">
            <h3 className="text-[12.5px] font-semibold text-[#EB4B36]">
              Basic Information
            </h3>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11.5px] font-medium text-gray-800 mb-1">
                  Template Name <span className="text-[#EB4B36]">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter template name"
                  className="w-full px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EB4B36] transition"
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-medium text-gray-800 mb-1">
                  Template Id
                </label>
                <input
                  type="text"
                  value={templateCode}
                  onChange={(e) => setTemplateCode(e.target.value)}
                  readOnly={Boolean(initialTemplate)}
                  className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50/70 text-xs text-gray-700 focus:outline-none focus:border-[#EB4B36] transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11.5px] font-medium text-gray-800 mb-1">
                Template Category <span className="text-[#EB4B36]">*</span>
              </label>
              <ModalDropdown
                value={category}
                options={TEMPLATE_CATEGORIES}
                onChange={setCategory}
              />
            </div>

            <div>
              <label className="block text-[11.5px] font-medium text-gray-800 mb-1">
                Template Description <span className="text-[#EB4B36]">*</span>
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Briefly describe this template..."
                className="w-full px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EB4B36] transition"
              />
            </div>
          </div>

          <div className="border-t border-gray-100" />

          {/* Section 2: Page Setup */}
          <div className="space-y-2.5">
            <h3 className="text-[12.5px] font-semibold text-[#EB4B36]">
              Page Setup
            </h3>

            <div className="grid grid-cols-2 gap-3.5 items-end">
              <div>
                <label className="block text-[11.5px] font-medium text-gray-800 mb-1">
                  Page Size <span className="text-[#EB4B36]">*</span>
                </label>
                <ModalDropdown
                  value={pageSize}
                  options={PAGE_SIZES}
                  onChange={setPageSize}
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-medium text-gray-800 mb-1">
                  Orientation <span className="text-[#EB4B36]">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOrientation('Portrait')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                      orientation === 'Portrait'
                        ? 'bg-[#EB4B36] border-[#EB4B36] text-white shadow-xs'
                        : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <rect x="6" y="3" width="12" height="18" rx="2" />
                    </svg>
                    <span>Portrait</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOrientation('Landscape')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                      orientation === 'Landscape'
                        ? 'bg-[#EB4B36] border-[#EB4B36] text-white shadow-xs'
                        : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <rect x="3" y="6" width="18" height="12" rx="2" />
                    </svg>
                    <span>Landscape</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Number of Pages Stepper */}
            <div>
              <label className="block text-[11.5px] font-medium text-gray-800 mb-1">
                Number of Pages <span className="text-[#EB4B36]">*</span>
              </label>
              <div className="inline-flex items-center rounded-lg border border-gray-200 overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => setPages((p) => Math.max(1, Number(p) - 1))}
                  className="w-8 h-7 flex items-center justify-center text-gray-500 hover:bg-gray-50 hover:text-gray-800 border-r border-gray-200 transition cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={pages}
                  onChange={(e) => setPages(Math.max(1, Number(e.target.value) || 1))}
                  className="w-14 h-7 text-center text-xs font-medium text-gray-800 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  onClick={() => setPages((p) => Math.min(500, Number(p) + 1))}
                  className="w-8 h-7 flex items-center justify-center text-gray-500 hover:bg-gray-50 hover:text-gray-800 border-l border-gray-200 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-gray-100" />

          {/* Section 3: Template Thumbnail */}
          <div className="space-y-1.5">
            <h3 className="text-[12.5px] font-semibold text-[#EB4B36]">
              Template Thumbnail
            </h3>

            <div className="flex items-end gap-3">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="group relative cursor-pointer rounded-xl overflow-hidden"
                title="Click to upload custom thumbnail"
              >
                <DesignerTemplateThumbnail
                  title={title || 'Template Thumbnail'}
                  accentColor={initialTemplate?.accentColor || '#EC5137'}
                  thumbnailUrl={thumbnailUrl}
                  className="w-[96px] h-[68px]"
                />
                <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                  <span className="text-[11px] font-medium text-white">Change</span>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              {thumbnailUrl && (
                <button
                  type="button"
                  onClick={() => setThumbnailUrl('')}
                  className="text-xs text-gray-400 hover:text-[#EB4B36] cursor-pointer"
                >
                  Reset thumbnail
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3 border-t border-gray-100 bg-white rounded-b-2xl">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-600 hover:bg-gray-50 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5 text-gray-400" />
            <span>Close</span>
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-1.5 px-5 py-1.5 rounded-lg bg-[#EB4B36] hover:bg-[#d9422e] disabled:opacity-60 text-xs font-semibold text-white shadow-xs transition cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {isSubmitting
                ? 'Saving...'
                : initialTemplate
                ? 'Save Changes'
                : 'Create Template'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
