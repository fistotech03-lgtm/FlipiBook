import React, { useState, useEffect, useRef } from 'react';
import { X, Check, Minus, Plus, ChevronDown, FilePlus2, FilePenLine } from 'lucide-react';
import CategoryInput from './CategoryInput';
import { getDesignerTemplateCategories } from '../services/api/designerApi';
import { matchCategory, uniqueCategories } from '../utils/categorySuggestions';
import { resolvePageSetup } from '../utils/editorRedirect';

const TEMPLATE_TYPES = [
  { value: 'book', label: 'Book Template' },
  { value: 'popup', label: 'Pop-up Template' },
];

const TEMPLATE_CATEGORIES = [
  'Product Based',
  'Product Catalogue',
  'Business',
  'Portfolio',
  'Brochure',
  'Magazine',
  'Others',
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
function ModalDropdown({ value, options, onChange, formatOption, disabled = false }) {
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
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`w-full flex items-center justify-between px-[0.83vw] py-[0.42vw] rounded-[0.4vw] border text-[0.8vw] transition ${
          disabled
            ? 'bg-gray-50/70 text-gray-500 border-gray-200 cursor-not-allowed'
            : open
            ? 'text-gray-800 bg-white border-[#EB4B36] ring-2 ring-[#EB4B36]/15 cursor-pointer'
            : 'text-gray-800 bg-white border-gray-200 hover:border-gray-300 cursor-pointer'
        }`}
      >
        <span className={`truncate font-medium ${disabled ? 'text-gray-500' : 'text-gray-800'}`}>{displayText}</span>
        <ChevronDown
          className={`w-[0.97vw] h-[0.97vw] text-gray-400 shrink-0 ml-[0.56vw] transition-transform duration-150 ${
            open ? 'rotate-180 text-[#EB4B36]' : ''
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-[60] bg-white rounded-[0.4vw] border border-gray-200 shadow-[0_10px_28px_rgba(17,24,39,0.12)] py-[0.28vw] max-h-[14.58vw] overflow-y-auto">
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
                className={`w-full flex items-center justify-between px-[0.83vw] py-[0.42vw] text-[0.8vw] transition cursor-pointer text-left ${
                  isSelected
                    ? 'bg-[#FEF2F2] text-[#EB4B36] font-semibold'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <span className="flex items-center gap-[0.56vw] truncate">
                  <span>{opt.label}</span>
                  {opt.dims && (
                    <span
                      className={`text-[0.76vw] font-normal ${
                        isSelected ? 'text-[#EB4B36]/80' : 'text-gray-400'
                      }`}
                    >
                      ({opt.dims})
                    </span>
                  )}
                </span>
                {isSelected && <Check className="w-[0.97vw] h-[0.97vw] text-[#EB4B36] shrink-0" />}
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
  defaultTemplateCode = 'DESIG-TP01',
  defaultTemplateType = 'book',
  folders = [],
  defaultFolderId = null,
}) {
  const isEditMode = Boolean(initialTemplate);
  const [title, setTitle] = useState('');
  const [templateCode, setTemplateCode] = useState(defaultTemplateCode);
  const [templateType, setTemplateType] = useState('book');
  const [category, setCategory] = useState('Product Based');
  const [customCategory, setCustomCategory] = useState('');
  const [knownCategories, setKnownCategories] = useState(() => uniqueCategories(TEMPLATE_CATEGORIES));
  const [folderId, setFolderId] = useState(defaultFolderId || '');
  const [description, setDescription] = useState('');
  const [pageSize, setPageSize] = useState('A4 (210 × 297 mm)');
  const [orientation, setOrientation] = useState('Portrait');
  const [pages, setPages] = useState(4);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const fallbackFolderId =
      defaultFolderId ||
      (folders || []).find((f) => f.isDefault)?.id ||
      (folders || [])[0]?.id ||
      '';
    if (initialTemplate) {
      setTitle(initialTemplate.title || '');
      setTemplateCode(initialTemplate.templateCode || defaultTemplateCode);
      setTemplateType(initialTemplate.templateType === 'popup' ? 'popup' : 'book');
      const initCat = initialTemplate.category || 'Product Based';
      const isPresetCat = TEMPLATE_CATEGORIES.some((c) => c !== 'Others' && c === initCat);
      setCategory(isPresetCat ? initCat : 'Others');
      setCustomCategory(isPresetCat ? '' : initCat);
      setDescription(initialTemplate.description || '');
      setPageSize(
        initialTemplate.pageSize === 'US Letter (216 × 279 mm)'
          ? 'Letter (216 × 279 mm)'
          : initialTemplate.pageSize || 'A4 (210 × 297 mm)'
      );
      setOrientation(initialTemplate.orientation || 'Portrait');
      setPages(initialTemplate.pages || 4);
      setFolderId(initialTemplate.folderId || fallbackFolderId);
    } else {
      const initType = defaultTemplateType === 'popup' ? 'popup' : 'book';
      setTitle(initType === 'popup' ? 'Untitled Pop' : 'Untitled Book');
      setTemplateCode(defaultTemplateCode);
      setTemplateType(initType);
      setCategory('Product Based');
      setCustomCategory('');
      setDescription('');
      setPageSize('A4 (210 × 297 mm)');
      setOrientation('Portrait');
      setPages(initType === 'popup' ? 1 : 4);
      setFolderId(fallbackFolderId);
    }
    setError('');
  }, [isOpen, initialTemplate, defaultTemplateCode, defaultTemplateType, defaultFolderId, folders]);

  useEffect(() => {
    if (!isOpen) return undefined;
    let isActive = true;
    getDesignerTemplateCategories()
      .then((used) => {
        if (isActive) setKnownCategories(uniqueCategories([...TEMPLATE_CATEGORIES, ...used]));
      })
      .catch(() => {}); // the standard categories are still suggested
    return () => {
      isActive = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a template name.');
      return;
    }
    const finalCategory = category === 'Others' ? matchCategory(knownCategories, customCategory) : category;
    if (!finalCategory) {
      setError('Please enter a template category.');
      return;
    }
    if (!description.trim()) {
      setError('Please enter a template description.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError('');
      const setup = resolvePageSetup(pageSize, orientation);
      await onSave({
        title: title.trim(),
        ...(isEditMode ? { templateCode: templateCode.trim() || defaultTemplateCode } : {}),
        templateType,
        category: finalCategory,
        description: description.trim(),
        pageSize,
        orientation,
        editorWidth: setup.width,
        editorHeight: setup.height,
        pages: templateType === 'popup' ? 1 : Math.max(4, Number(pages) || 4),
        accentColor: initialTemplate?.accentColor || '#EC5137',
        thumbnailUrl: initialTemplate?.thumbnailUrl || '',
        status: initialTemplate?.status || 'Draft',
        folderId: folderId || null,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-[0.83vw]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[40.97vw] bg-white rounded-[0.8vw] shadow-2xl border border-gray-200/90"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between px-[1.39vw] pt-[0.97vw] pb-[0.83vw] border-b border-gray-100 rounded-t-[0.8vw] bg-white">
          <div className="flex items-center gap-[0.83vw]">
            <div className="w-[2.5vw] h-[2.5vw] rounded-[0.4vw] bg-[#FEF2F2] border border-[#FECACA]/70 flex items-center justify-center text-[#EB4B36] shrink-0">
              {initialTemplate ? (
                <FilePenLine className="w-[1.25vw] h-[1.25vw]" strokeWidth={1.8} />
              ) : (
                <FilePlus2 className="w-[1.25vw] h-[1.25vw]" strokeWidth={1.8} />
              )}
            </div>
            <div>
              <h2 className="text-[1.11vw] font-bold text-[#111827] leading-tight">
                {initialTemplate ? 'Edit Template' : 'Create New Template'}
              </h2>
              <p className="text-[0.76vw] text-gray-400 mt-0.5">
                Enter the template details and configure your page setup.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-[1.94vw] h-[1.94vw] rounded-[0.4vw] flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
          >
            <X className="w-[1.11vw] h-[1.11vw]" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="px-[1.39vw] py-[0.97vw] space-y-[0.83vw]">
          {error && (
            <div className="px-[0.83vw] py-[0.56vw] rounded-[0.4vw] bg-red-50 border border-red-200 text-[0.8vw] font-medium text-red-600">
              {error}
            </div>
          )}

          {initialTemplate?.hasCorrections && initialTemplate?.correctionNote && (
            <div className="px-[0.83vw] py-[0.56vw] rounded-[0.4vw] bg-rose-50 border border-rose-200 text-[0.8vw] text-rose-700">
              <span className="font-semibold">Reviewer Corrections: </span>
              {initialTemplate.correctionNote}
            </div>
          )}

          {/* Section 1: Basic Information */}
          <div className="space-y-[0.69vw]">
            <h3 className="text-[0.87vw] font-semibold text-[#EB4B36]">
              Basic Information
            </h3>

            <div className="grid grid-cols-2 gap-[0.97vw]">
              <div>
                <label className="block text-[0.8vw] font-medium text-gray-800 mb-[0.28vw]">
                  Template Name <span className="text-[#EB4B36]">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onFocus={(e) => {
                    const input = e.target;
                    requestAnimationFrame(() => input.select());
                  }}
                  placeholder="Enter template name"
                  className="w-full px-[0.83vw] py-[0.42vw] rounded-[0.4vw] border border-gray-200 text-[0.8vw] text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EB4B36] transition"
                />
              </div>

              <div>
                <label className="block text-[0.8vw] font-medium text-gray-800 mb-[0.28vw]">
                  Template Id
                </label>
                <input
                  type="text"
                  value={templateCode}
                  disabled
                  readOnly
                  className="w-full px-[0.83vw] py-[0.42vw] rounded-[0.4vw] border border-gray-200 bg-gray-50/70 text-[0.8vw] text-gray-500 cursor-not-allowed focus:outline-none transition"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-[0.97vw]">
              <div>
                <label className="block text-[0.8vw] font-medium text-gray-800 mb-[0.28vw]">
                  Template Type <span className="text-[#EB4B36]">*</span>
                </label>
                <ModalDropdown
                  value={templateType}
                  options={TEMPLATE_TYPES}
                  disabled={Boolean(initialTemplate)}
                  onChange={(val) => {
                    if (initialTemplate) return;
                    setTemplateType(val);
                    const trimmed = title.trim();
                    if (!trimmed || trimmed === 'Untitled Book' || trimmed === 'Untitled Pop') {
                      setTitle(val === 'popup' ? 'Untitled Pop' : 'Untitled Book');
                    }
                    if (val === 'popup') {
                      setPages(1);
                    } else if (pages === 1) {
                      setPages(4);
                    }
                  }}
                />
              </div>

              <div>
                <label className="block text-[0.8vw] font-medium text-gray-800 mb-[0.28vw]">
                  Template Category <span className="text-[#EB4B36]">*</span>
                </label>
                {category === 'Others' ? (
                  <CategoryInput
                    value={customCategory}
                    categories={knownCategories}
                    onChange={setCustomCategory}
                    onBack={() => {
                      setCategory('Product Based');
                      setCustomCategory('');
                    }}
                  />
                ) : (
                  <ModalDropdown
                    value={category}
                    options={TEMPLATE_CATEGORIES}
                    onChange={(val) => {
                      setCategory(val);
                      if (val !== 'Others') setCustomCategory('');
                    }}
                  />
                )}
              </div>
            </div>

            <div>
              <label className="block text-[0.8vw] font-medium text-gray-800 mb-[0.28vw]">
                Template Description <span className="text-[#EB4B36]">*</span>
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Briefly describe this template..."
                className="w-full px-[0.83vw] py-[0.42vw] rounded-[0.4vw] border border-gray-200 text-[0.8vw] text-gray-800 placeholder-gray-400 focus:outline-none focus:border-[#EB4B36] transition"
              />
            </div>
          </div>

          <div className="border-t border-gray-100" />

          {/* Section 2: Page Setup */}
          <div className="space-y-[0.69vw]">
            <h3 className="text-[0.87vw] font-semibold text-[#EB4B36]">
              Page Setup
            </h3>

            <div className="grid grid-cols-2 gap-[0.97vw] items-end">
              <div>
                <label className="block text-[0.8vw] font-medium text-gray-800 mb-[0.28vw]">
                  Page Size <span className="text-[#EB4B36]">*</span>
                </label>
                <ModalDropdown
                  value={pageSize}
                  options={PAGE_SIZES}
                  disabled={Boolean(initialTemplate)}
                  onChange={setPageSize}
                />
              </div>

              <div>
                <label className="block text-[0.8vw] font-medium text-gray-800 mb-[0.28vw]">
                  Orientation <span className="text-[#EB4B36]">*</span>
                </label>
                <div className="grid grid-cols-2 gap-[0.56vw]">
                  <button
                    type="button"
                    disabled={Boolean(initialTemplate)}
                    onClick={() => {
                      if (!initialTemplate) setOrientation('Portrait');
                    }}
                    className={`flex items-center justify-center gap-[0.42vw] py-[0.42vw] px-[0.69vw] rounded-[0.4vw] text-[0.8vw] font-medium border transition ${
                      initialTemplate ? 'opacity-60 cursor-not-allowed ' : 'cursor-pointer '
                    }${
                      orientation === 'Portrait'
                        ? 'bg-[#EB4B36] border-[#EB4B36] text-white shadow-xs'
                        : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <svg
                      className="w-[0.97vw] h-[0.97vw]"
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
                    disabled={Boolean(initialTemplate)}
                    onClick={() => {
                      if (!initialTemplate) setOrientation('Landscape');
                    }}
                    className={`flex items-center justify-center gap-[0.42vw] py-[0.42vw] px-[0.69vw] rounded-[0.4vw] text-[0.8vw] font-medium border transition ${
                      initialTemplate ? 'opacity-60 cursor-not-allowed ' : 'cursor-pointer '
                    }${
                      orientation === 'Landscape'
                        ? 'bg-[#EB4B36] border-[#EB4B36] text-white shadow-xs'
                        : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <svg
                      className="w-[0.97vw] h-[0.97vw]"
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
              <label className="block text-[0.8vw] font-medium text-gray-800 mb-[0.28vw]">
                Number of Pages <span className="text-[#EB4B36]">*</span>
                <span className="ml-[0.42vw] text-[0.73vw] font-normal text-gray-400">
                  {templateType === 'popup'
                    ? '(Pop-up templates are single-page)'
                    : '(Minimum 4 pages)'}
                </span>
              </label>
              <div className={`inline-flex items-center rounded-[0.4vw] border border-gray-200 overflow-hidden bg-white ${templateType === 'popup' || Boolean(initialTemplate) ? 'opacity-60' : ''}`}>
                <button
                  type="button"
                  disabled={Boolean(initialTemplate) || templateType === 'popup' || Number(pages) <= 4}
                  onClick={() => setPages((p) => Math.max(4, (Number(p) || 4) - 1))}
                  className="w-[2.22vw] h-[1.94vw] flex items-center justify-center text-gray-500 hover:bg-gray-50 hover:text-gray-800 border-r border-gray-200 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Minus className="w-[0.97vw] h-[0.97vw]" />
                </button>
                <input
                  type="number"
                  min={4}
                  max={500}
                  disabled={Boolean(initialTemplate) || templateType === 'popup'}
                  value={templateType === 'popup' ? 1 : pages}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '') {
                      setPages('');
                    } else {
                      setPages(Math.min(500, Number(val) || 4));
                    }
                  }}
                  onBlur={() => setPages((p) => Math.max(4, Math.min(500, Number(p) || 4)))}
                  className="w-[3.89vw] h-[1.94vw] text-center text-[0.8vw] font-medium text-gray-800 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:bg-gray-50 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  disabled={Boolean(initialTemplate) || templateType === 'popup' || Number(pages) >= 500}
                  onClick={() => setPages((p) => Math.min(500, Math.max(4, (Number(p) || 4) + 1)))}
                  className="w-[2.22vw] h-[1.94vw] flex items-center justify-center text-gray-500 hover:bg-gray-50 hover:text-gray-800 border-l border-gray-200 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Plus className="w-[0.97vw] h-[0.97vw]" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-[0.69vw] px-[1.39vw] py-[0.83vw] border-t border-gray-100 bg-white rounded-b-[0.8vw]">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-[0.42vw] px-[1.11vw] py-[0.42vw] rounded-[0.4vw] border border-gray-200 bg-white text-[0.8vw] font-medium text-gray-600 hover:bg-gray-50 transition cursor-pointer"
          >
            <X className="w-[0.97vw] h-[0.97vw] text-gray-400" />
            <span>Close</span>
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-[0.42vw] px-[1.39vw] py-[0.42vw] rounded-[0.4vw] bg-[#EB4B36] hover:bg-[#d9422e] disabled:opacity-60 text-[0.8vw] font-semibold text-white shadow-xs transition cursor-pointer"
          >
            <Check className="w-[0.97vw] h-[0.97vw]" />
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
