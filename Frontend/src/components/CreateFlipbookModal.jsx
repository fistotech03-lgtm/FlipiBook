import React, { useState } from 'react';
import { X, Upload, ChevronLeft, ChevronRight, Minus, Plus, GripVertical } from 'lucide-react';
import { Icon } from '@iconify/react';
import { useModernToast } from '@shared/ui';
import { motion, AnimatePresence } from 'framer-motion';
import { getPdfPageCount, getPdfDetails, getDocumentDetails, isOfficeDocument, getOfficeDocType } from '../utils/pdf/pdfUtils';
import { AlertModal } from '@shared/ui';
import { validateStorageBeforeUpload } from '../utils/storage/storageValidation';
import { checkIsLegacyOfficeDocument } from './PageEditor/PageEditorModule/extractor/officeExtractor';
import LegacyFormatModal from './LegacyFormatModal';
import { useEntitlements } from '../store/hooks';
import { getFeaturePlanAccess } from '../utils/featureEntitlements';

const CreateFlipbookModal = ({
  isOpen,
  onClose,
  onUpload,
  onTemplate,
  initialView = 'upload',
  initialTemplateId = 'corporate',
  initialPageCount = 4,
  existingFlipbooks = [],
  currentFolder = 'My Flipbooks',
  initialFiles = null,
  storage = null,
  emailId = '',
  onStorageExceeded = null
}) => {
  const [view, setView] = useState(initialView);
  const [alertState, setAlertState] = useState({ isOpen: false, title: '', message: '', type: 'info', onConfirm: null, showCancel: false, confirmText: 'Okay' });
  const [legacyModalState, setLegacyModalState] = useState({ isOpen: false, file: null, legacyType: 'doc' });

  const entitlements = useEntitlements();
  const featureAccess = getFeaturePlanAccess(entitlements);
  const maxPagesLimit = React.useMemo(() => {
    const raw = entitlements?.limits?.maxPagesPerBook;
    if (raw === undefined || raw === null || raw === '') return -1;
    const str = String(raw).trim();
    if (str.toLowerCase().includes('unlimited') || str === '-1') return -1;
    const matches = str.match(/\d+/g);
    if (!matches || matches.length === 0) return -1;
    return Number(matches[matches.length - 1]);
  }, [entitlements?.limits?.maxPagesPerBook]);

  // Template View State
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialTemplateId);
  const [pageCount, setPageCount] = useState(initialPageCount || 4);
  const [orientation, setOrientation] = useState('portrait');
  const [customWidth, setCustomWidth] = useState(210);
  const [customHeight, setCustomHeight] = useState(297);
  const [isPageSizeOpen, setIsPageSizeOpen] = useState(false);
  const pageSizeDropdownRef = React.useRef(null);

  // Flipbook name and debounced duplicate detection
  const [flipbookName, setFlipbookName] = useState('');
  const [isDuplicate, setIsDuplicate] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filter books in the current folder only
  const booksInCurrentFolder = React.useMemo(() => {
    if (!Array.isArray(existingFlipbooks)) return [];
    const targetFolder = (!currentFolder || currentFolder === 'All Flipbook' || currentFolder === 'All Flipbooks' || currentFolder === 'Recent Book' || currentFolder === 'Recent' || currentFolder === 'Trash' || currentFolder === 'Favorites') ? 'My Flipbooks' : currentFolder;

    return existingFlipbooks.filter(item => {
      if (!item) return false;
      if (typeof item === 'string') return true;
      if (item.trash || item.folder === 'Trash' || item.isOtherUserBook) return false;
      const itemFolder = item.folder || item.folderName || 'My Flipbooks';
      return itemFolder.trim().toLowerCase() === targetFolder.trim().toLowerCase();
    });
  }, [existingFlipbooks, currentFolder]);

  const templateNameInputRef = React.useRef(null);
  const uploadNameInputRef = React.useRef(null);

  // Auto-generate smart default name ensuring uniqueness in current folder
  const generateDefaultName = React.useCallback((baseName = 'Untitled Flipbook') => {
    const existingNames = new Set(
      booksInCurrentFolder.map(item => {
        const name = (typeof item === 'string' ? item : item?.realName || item?.title || item?.flipbookName || '').trim().toLowerCase();
        return name;
      }).filter(Boolean)
    );

    if (!existingNames.has(baseName.toLowerCase())) {
      return baseName;
    }

    let counter = 1;
    while (existingNames.has(`${baseName} ${counter}`.toLowerCase())) {
      counter++;
    }
    return `${baseName} ${counter}`;
  }, [booksInCurrentFolder]);

  // Debounce check for duplicate name in current folder (300ms)
  React.useEffect(() => {
    const trimmed = flipbookName.trim().toLowerCase();
    if (!trimmed) {
      setIsDuplicate(false);
      return;
    }

    const timer = setTimeout(() => {
      const exists = booksInCurrentFolder.some(item => {
        const name = (typeof item === 'string' ? item : item?.realName || item?.title || item?.flipbookName || '').trim().toLowerCase();
        return name && name === trimmed;
      });
      setIsDuplicate(exists);
    }, 300);

    return () => clearTimeout(timer);
  }, [flipbookName, booksInCurrentFolder]);

  React.useEffect(() => {
    if (isOpen) {
      setIsSubmitting(false);
      const targetView = initialView === 'selection' ? 'upload' : initialView;
      setView(targetView);
      setSelectedTemplateId(initialTemplateId);
      setCustomWidth(210);
      setCustomHeight(297);
      setIsPageSizeOpen(false);
      if (initialPageCount && initialPageCount >= 4) {
        setPageCount(initialPageCount);
      }
      setUploadedFiles([]);
      const defaultName = generateDefaultName('Untitled Flipbook');
      setFlipbookName(defaultName);
      setIsDuplicate(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setTimeout(() => {
        if (targetView === 'template' && templateNameInputRef.current) {
          templateNameInputRef.current.focus();
          templateNameInputRef.current.select();
        } else if (targetView === 'upload' && uploadNameInputRef.current) {
          uploadNameInputRef.current.focus();
          uploadNameInputRef.current.select();
        }
      }, 100);
    }
  }, [isOpen, initialView, initialTemplateId, initialPageCount, generateDefaultName]);

  const handleNameChange = (e) => {
    setFlipbookName(e.target.value);
  };
  const fileInputRef = React.useRef(null);
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [isDragActive, setIsDragActive] = useState(false);
  
  // Drag and drop state for reordering files
  const dragItem = React.useRef(null);
  const dragOverItem = React.useRef(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  
  const handleDragStart = (e, index) => { 
      dragItem.current = index; 
      setDragOverIndex(null);
  };
  
  const handleDragEnter = (e, index) => { 
      dragOverItem.current = index; 
      setDragOverIndex(index);
  };
  
  const handleDragEnd = () => {
      if (dragItem.current !== null && dragOverItem.current !== null && dragItem.current !== dragOverItem.current) {
          setUploadedFiles(prev => {
              const _files = [...prev];
              const draggedItem = _files[dragItem.current];
              if (!draggedItem) return prev; // Prevent undefined if index is out of bounds
              _files.splice(dragItem.current, 1);
              _files.splice(dragOverItem.current, 0, draggedItem);
              return _files;
          });
      }
      dragItem.current = null;
      dragOverItem.current = null;
      setDragOverIndex(null);
  };

  const carouselRef = React.useRef(null);
  const toast = useModernToast();

  const [templateUnit, setTemplateUnit] = useState('Cm');
  const [isUnitDropdownOpen, setIsUnitDropdownOpen] = useState(false);
  const unitRef = React.useRef(null);

  React.useEffect(() => {
    const handleClickOutside = (e) => {
      if (unitRef.current && !unitRef.current.contains(e.target)) {
        setIsUnitDropdownOpen(false);
      }
      if (pageSizeDropdownRef.current && !pageSizeDropdownRef.current.contains(e.target)) {
        setIsPageSizeOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getFormattedDim = (dimStr) => {
    const match = dimStr.match(/\(([\d.]+)\s*x\s*([\d.]+)\s*Cm\)/i);
    if (!match) return dimStr;
    const wCm = parseFloat(match[1]);
    const hCm = parseFloat(match[2]);
    if (templateUnit === 'Cm') return `(${wCm} x ${hCm} Cm)`;
    if (templateUnit === 'Mm') return `(${Math.round(wCm * 10)} x ${Math.round(hCm * 10)} Mm)`;
    if (templateUnit === 'Px') return `(${Math.round(wCm * 10 * 96 / 25.4)} x ${Math.round(hCm * 10 * 96 / 25.4)} Px)`;
    return dimStr;
  };

  const templates = [
    { id: 'corporate', label: 'A4', title: 'A4 Page', dim: '210 × 297 mm', wCss: '4vw', hCss: '5.8vw' },
    { id: 'large_catalogue', label: 'A3', title: 'A3 Page', dim: '297 × 420 mm', wCss: '4.6vw', hCss: '6.5vw' },
    { id: 'mini', label: 'A5', title: 'A5 Page', dim: '148 × 210 mm', wCss: '3.2vw', hCss: '4.5vw' },
    { id: 'letter', label: 'Letter', title: 'Letter Page', dim: '216 × 279 mm', wCss: '4.2vw', hCss: '5.5vw' },
    { id: 'legal', label: 'Legal', title: 'Legal Page', dim: '216 × 356 mm', wCss: '4vw', hCss: '6.6vw' },
    { id: 'dl', label: 'DL', title: 'DL Flyer', dim: '99 × 210 mm', wCss: '2.3vw', hCss: '4.9vw' },
    { id: 'square', label: 'Square', title: 'Square Page', dim: '210 × 210 mm', wCss: '4.2vw', hCss: '4.2vw' },
    { id: 'custom', label: 'Custom', title: 'Custom Size', dim: 'Custom', wCss: '4.2vw', hCss: '5.8vw' },
  ];

  const scrollLeft = () => {
    if (carouselRef.current) {
      carouselRef.current.scrollBy({ left: -200, behavior: 'smooth' });
    }
  };

  const scrollRight = () => {
    if (carouselRef.current) {
      carouselRef.current.scrollBy({ left: 200, behavior: 'smooth' });
    }
  };

  // Simulate progress for new files
  React.useEffect(() => {
    if (uploadedFiles.length > 0) {
      const timers = uploadedFiles.map(fileObj => {
        if (fileObj.progress < 100) {
          return setInterval(() => {
            setUploadedFiles(prev => prev.map(f => {
              if (f.id === fileObj.id && f.progress < 100) {
                return { ...f, progress: Math.min(f.progress + 10, 100) };
              }
              return f;
            }));
          }, 200);
        }
        return null;
      });

      return () => timers.forEach(t => t && clearInterval(t));
    }
  }, [uploadedFiles]);

  const [isProcessingFiles, setIsProcessingFiles] = useState(false);

  const handleFileChange = async (event) => {
    const files = Array.from(event?.target?.files || []);
    if (!files.length) return;

    // Clear input so same file can be selected again
    if (event?.target && event.target.value !== undefined) {
      event.target.value = '';
    }

    if (
      featureAccess.isLoaded &&
      !featureAccess.canBatchConvert &&
      (files.length > 1 || uploadedFiles.length >= 1)
    ) {
      window.dispatchEvent(
        new CustomEvent('entitlement-upgrade-prompt', {
          detail: {
            featureLabel: 'Multiple File Convert to Flipbook',
            requiredPlan: 'Gold',
            message: `Converting multiple files into a single flipbook is included on the Gold plan and above (current plan: ${featureAccess.planName}).`,
          },
        })
      );
      return;
    }

    for (const file of files) {
      const docType = getOfficeDocType(file.name);
      if (docType === 'word' && featureAccess.isLoaded && !featureAccess.canConvertWord) {
        window.dispatchEvent(
          new CustomEvent('entitlement-upgrade-prompt', {
            detail: {
              featureLabel: 'Word File Conversion',
              requiredPlan: 'Silver',
              message: `Converting Word documents is included on the Silver plan and above (current plan: ${featureAccess.planName}).`,
            },
          })
        );
        return;
      }
      if (docType === 'powerpoint' && featureAccess.isLoaded && !featureAccess.canConvertPpt) {
        window.dispatchEvent(
          new CustomEvent('entitlement-upgrade-prompt', {
            detail: {
              featureLabel: 'PowerPoint File Conversion',
              requiredPlan: 'Gold',
              message: `Converting PowerPoint presentations is included on the Gold plan and above (current plan: ${featureAccess.planName}).`,
            },
          })
        );
        return;
      }
    }

    if (files.length > 0 && (!flipbookName.trim() || flipbookName.startsWith('Untitled Flipbook'))) {
      const baseFromFile = files[0].name.replace(/\.[^/.]+$/, "");
      if (baseFromFile) {
        setFlipbookName(generateDefaultName(baseFromFile));
      }
    }

    // Calculate current total size
    const currentTotalSize = uploadedFiles.reduce((sum, f) => sum + f.file.size, 0);
    let newTotalSize = currentTotalSize;

    const validFiles = [];
    for (const file of files) {
      validFiles.push(file);
      newTotalSize += file.size;
    }

    if (validFiles.length === 0) return;

    // Validate actual storage space occupied by user before processing
    const incomingNewBytes = validFiles.reduce((sum, f) => sum + (f.size || 0), 0);
    const validation = await validateStorageBeforeUpload(emailId, currentTotalSize + incomingNewBytes, storage);
    if (validation.exceeds) {
      if (onStorageExceeded) {
        onStorageExceeded({
          isOpen: true,
          storage: { used: validation.used, total: validation.total },
          requiredSize: currentTotalSize + incomingNewBytes,
          isFull: validation.isFull
        });
      } else {
        toast.error('Storage limit exceeded. No more space available. Please upgrade your plan.');
      }
      return;
    }

    setIsProcessingFiles(true);

    try {
      // Determine baseline dimensions from existing uploaded files, if any
      let baselineWidth = uploadedFiles.length > 0 && uploadedFiles[0].width ? uploadedFiles[0].width : null;
      let baselineHeight = uploadedFiles.length > 0 && uploadedFiles[0].height ? uploadedFiles[0].height : null;

      const acceptedFiles = [];

      for (const file of validFiles) {
        // Instant check for legacy binary Word (.doc) and PowerPoint (.ppt) formats
        const legacyCheck = await checkIsLegacyOfficeDocument(file);
        if (legacyCheck.isLegacy) {
          setIsProcessingFiles(false);
          setLegacyModalState({
            isOpen: true,
            file,
            legacyType: legacyCheck.type
          });
          return;
        }

        const docType = getOfficeDocType(file.name);
        const docLabel = docType === 'word' ? 'Word document' : docType === 'powerpoint' ? 'PowerPoint presentation' : 'PDF';

        if (file.size === 0) {
          setAlertState({
            isOpen: true,
            title: `Empty ${docLabel}`,
            message: `The ${docLabel} "${file.name}" is empty (0 bytes) and cannot be processed.`,
            type: 'error',
            showCancel: false,
            confirmText: 'Okay',
            onConfirm: () => setAlertState(prev => ({ ...prev, isOpen: false }))
          });
          return;
        }

        const backendUrl = import.meta.env.VITE_BACKEND_URL || '';
        let details;
        try {
          details = await getDocumentDetails(file, backendUrl);
        } catch (err) {
          console.error("Error inspecting document:", err);
          if (err.isLegacyFormat) {
            setIsProcessingFiles(false);
            setLegacyModalState({
              isOpen: true,
              file,
              legacyType: err.legacyType
            });
            return;
          }
          const isCorrupt = /corrupt|damaged|unreadable|password|could not be loaded|broken/i.test(err?.message || '');
          setAlertState({
            isOpen: true,
            title: isCorrupt ? 'File Corrupted' : `Invalid ${docLabel}`,
            message: (err?.message && (isCorrupt || err.message.toLowerCase().includes('corrupt')))
              ? err.message
              : `Your file "${file.name}" is corrupted, unreadable, or password-protected. Please check your document and try again.`,
            type: 'error',
            showCancel: false,
            confirmText: 'Okay',
            onConfirm: () => setAlertState(prev => ({ ...prev, isOpen: false }))
          });
          return;
        }

        if (!details || details.count === 0) {
          setAlertState({
            isOpen: true,
            title: `Empty ${docLabel}`,
            message: `The ${docLabel} "${file.name}" contains no ${docType === 'powerpoint' ? 'slides' : 'pages'}.`,
            type: 'error',
            showCancel: false,
            confirmText: 'Okay',
            onConfirm: () => setAlertState(prev => ({ ...prev, isOpen: false }))
          });
          return;
        }

        // 1. Check internal uniformity of this document's pages
        if (!details.isUniform) {
          setAlertState({
            isOpen: true,
            title: 'Uniformity Error',
            message: `The file "${file.name}" contains ${docType === 'powerpoint' ? 'slides' : 'pages'} with different dimensions. All pages in a flipbook must have the same size to ensure a professional layout.`,
            type: 'error',
            showCancel: false,
            confirmText: 'Okay',
            onConfirm: () => setAlertState(prev => ({ ...prev, isOpen: false }))
          });
          return;
        }

        // 2. Check if this document matches baseline dimensions
        if (baselineWidth !== null && baselineHeight !== null) {
          const widthMatch = Math.abs(details.width - baselineWidth) <= 2;
          const heightMatch = Math.abs(details.height - baselineHeight) <= 2;

          if (!widthMatch || !heightMatch) {
            setAlertState({
              isOpen: true,
              title: 'Dimension Mismatch',
              message: `The file "${file.name}" has dimensions (${details.width.toFixed(1)} × ${details.height.toFixed(1)} mm) that do not match the existing uploaded file(s) (${baselineWidth.toFixed(1)} × ${baselineHeight.toFixed(1)} mm). All pages must have identical dimensions.`,
              type: 'error',
              showCancel: false,
              confirmText: 'Okay',
              onConfirm: () => setAlertState(prev => ({ ...prev, isOpen: false }))
            });
            return;
          }
        } else {
          baselineWidth = details.width;
          baselineHeight = details.height;
        }

        acceptedFiles.push({
          file,
          id: Math.random().toString(36).substr(2, 9),
          progress: 0,
          pages: details.count,
          width: details.width,
          height: details.height,
          docType: docType
        });
      }

      if (acceptedFiles.length > 0) {
        setUploadedFiles(prev => [...prev, ...acceptedFiles]);
      }
    } finally {
      setIsProcessingFiles(false);
    }
  };

  React.useEffect(() => {
    if (isOpen && initialFiles && initialFiles.length > 0) {
      handleFileChange({ target: { files: initialFiles } });
    }
  }, [isOpen, initialFiles]);

  if (!isOpen) return null;

  const handleRemoveFile = (id) => {
    setUploadedFiles(prev => prev.filter(f => f.id !== id));
  };

  const handleCreateFlipbook = async () => {
    if (isSubmitting) return;
    let trimmed = flipbookName.trim();
    if (!trimmed) {
      const fallbackBase = uploadedFiles[0]?.file?.name ? uploadedFiles[0].file.name.replace(/\.[^/.]+$/, "") : 'Untitled Flipbook';
      trimmed = generateDefaultName(fallbackBase);
      setFlipbookName(trimmed);
    }
    const isDup = booksInCurrentFolder.some(n => {
      const existingName = (typeof n === 'string' ? n : n?.realName || n?.title || n?.flipbookName || '').trim().toLowerCase();
      return existingName && existingName === trimmed.toLowerCase();
    });
    if (isDup) {
      setIsDuplicate(true);
      toast.error('This name already exists in this folder.');
      return;
    }

    setIsSubmitting(true);

    try {
      // Validate actual storage space before starting flipbook creation
      const totalBytes = uploadedFiles.reduce((sum, f) => sum + (f.file.size || 0), 0);
      const validation = await validateStorageBeforeUpload(emailId, totalBytes, storage);
      if (validation.exceeds) {
        setIsSubmitting(false);
        if (onStorageExceeded) {
          onStorageExceeded({
            isOpen: true,
            storage: { used: validation.used, total: validation.total },
            requiredSize: totalBytes,
            isFull: validation.isFull
          });
        } else {
          toast.error('Storage limit exceeded. No more space available. Please upgrade your plan.');
        }
        return;
      }

      onUpload(uploadedFiles.map(f => {
        f.file._pageCount = f.pages;
        f.file._docWidth = f.width;
        f.file._docHeight = f.height;
        f.file._docType = f.docType;
        return f.file;
      }), trimmed);
    } catch (err) {
      setIsSubmitting(false);
    }
  };

  const getTemplateDimensions = (tmplId, orient) => {
    if (tmplId === 'custom') {
      const w = Math.min(2000, Math.max(10, parseInt(customWidth, 10) || 210));
      const h = Math.min(2000, Math.max(10, parseInt(customHeight, 10) || 297));
      return { width: w, height: h };
    }

    let w = 210, h = 297;
    if (tmplId === 'corporate') { w = 210; h = 297; }
    else if (tmplId === 'large_catalogue') { w = 297; h = 420; }
    else if (tmplId === 'mini') { w = 148; h = 210; }
    else if (tmplId === 'letter') { w = 216; h = 279; }
    else if (tmplId === 'legal') { w = 216; h = 356; }
    else if (tmplId === 'dl') { w = 99; h = 210; }
    else if (tmplId === 'square') { w = 210; h = 210; }

    if (tmplId !== 'square' && orient === 'landscape') {
      return { width: h, height: w };
    }
    return { width: w, height: h };
  };

  const handleCreateFromTemplate = () => {
    let trimmed = flipbookName.trim();
    if (!trimmed) {
      trimmed = generateDefaultName('Untitled Flipbook');
      setFlipbookName(trimmed);
    }
    const isDup = booksInCurrentFolder.some(n => {
      const existingName = (typeof n === 'string' ? n : n?.realName || n?.title || n?.flipbookName || '').trim().toLowerCase();
      return existingName && existingName === trimmed.toLowerCase();
    });
    if (isDup) {
      setIsDuplicate(true);
      toast.error('This name already exists in this folder.');
      return;
    }
    const finalPageCount = Math.max(4, parseInt(pageCount, 10) || 4);
    if (finalPageCount !== pageCount) setPageCount(finalPageCount);
    if (maxPagesLimit !== -1 && finalPageCount > maxPagesLimit) {
      toast.error(`Your ${entitlements?.planName || 'current'} plan allows up to ${maxPagesLimit} pages per flipbook.`);
      setPageCount(maxPagesLimit);
      return;
    }
    const template = templates.find(t => t.id === selectedTemplateId) || templates[0];
    const dims = getTemplateDimensions(selectedTemplateId, orientation);
    console.log("Creating from template:", template, "Pages:", finalPageCount, "Orientation:", orientation, "Dims:", dims);
    const isSquare = selectedTemplateId === 'square';
    const isCustom = selectedTemplateId === 'custom';
    const finalOrientation = isCustom
      ? (dims.width === dims.height ? 'square' : dims.width > dims.height ? 'landscape' : 'portrait')
      : (isSquare ? 'square' : orientation);
    onTemplate({
      templateId: selectedTemplateId,
      pageCount: finalPageCount,
      flipbookName: trimmed,
      orientation: finalOrientation,
      width: dims.width,
      height: dims.height,
      bookType: 'plain',
      isTemplate: false
    });
  };

  const handleUploadClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleDragEnterBox = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(true);
  };
  const handleDragLeaveBox = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
  };
  const handleDragOverBox = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragActive) setIsDragActive(true);
  };
  const handleDropBox = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const eMock = { target: { files: e.dataTransfer.files, value: '' } };
      handleFileChange(eMock);
    }
  };



  // Render Upload View
  const renderUploadView = () => (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
          e.preventDefault();
          if (
            !isSubmitting &&
            !isProcessingFiles &&
            uploadedFiles.length > 0 &&
            uploadedFiles.every(f => f.progress === 100) &&
            !isDuplicate &&
            flipbookName.trim()
          ) {
            handleCreateFlipbook();
          }
        }
      }}
      className="bg-white rounded-[1vw] p-[1.25vw] md:p-[1.5vw] w-full max-w-[26vw] mx-auto flex flex-col shadow-2xl relative border border-gray-100"
    >

      {/* Header */}
      <div className="flex items-center justify-between pb-[0.75vw] mb-[0.5vw] border-b border-gray-200">
        <h2 className="text-[1.25vw] font-bold text-gray-900">Upload Document</h2>
        <button
          onClick={onClose}
          className="absolute top-[1vw] right-[1vw] text-[#ea543a] hover:text-[#d9482f] transition-colors z-50 p-[0.25vw] hover:bg-[#ea543a]/10 rounded-[0.35vw] border border-[#ea543a]"
        >
          <X size="1.05vw" strokeWidth={2} />
        </button>
      </div>

      {/* Subtitle */}
      <p className="text-[0.65vw] text-gray-500 mb-[1vw] leading-relaxed pr-[1vw]">
        Free plan supports up to <span className="font-bold text-gray-700">12 pages</span> per flipbook. If your document exceeds the limit, extra pages will be automatically removed.
      </p>

      {/* Drag & Drop Box */}
      <div
        className={`w-full border-[0.15vw] border-dashed rounded-[0.75vw] flex flex-col items-center justify-center py-[1.25vw] mb-[1vw] transition-colors ${
          isProcessingFiles
            ? 'border-orange-300 bg-orange-50/40 cursor-wait'
            : isDragActive
            ? 'border-green-500 bg-green-50/50 scale-[1.02] cursor-pointer'
            : 'border-[#ea543a] hover:bg-orange-50/30 cursor-pointer'
        }`}
        onClick={isProcessingFiles ? undefined : handleUploadClick}
        onDragEnter={isProcessingFiles ? undefined : handleDragEnterBox}
        onDragLeave={isProcessingFiles ? undefined : handleDragLeaveBox}
        onDragOver={isProcessingFiles ? undefined : handleDragOverBox}
        onDrop={isProcessingFiles ? undefined : handleDropBox}
      >
        <input
          type="file"
          ref={fileInputRef}
          className="hidden"
          accept=".pdf,.ppt,.pptx,.doc,.docx"
          onChange={handleFileChange}
          multiple={featureAccess.canBatchConvert}
          disabled={isProcessingFiles}
        />
        {isProcessingFiles ? (
          <div className="flex flex-col items-center justify-center py-[0.2vw]">
            <div className="w-[1.4vw] h-[1.4vw] border-[0.18vw] border-orange-200 border-t-[#ea543a] rounded-full animate-spin mb-[0.4vw]" />
            <p className="text-[0.72vw] text-[#ea543a] font-medium">Checking document dimensions...</p>
          </div>
        ) : (
          <>
            <Upload size="1.5vw" className="text-gray-400 mb-[0.25vw]" strokeWidth={1.5} />
            <p className="text-[0.75vw] text-gray-500 mb-[0.5vw]">Drag & Drop or <span className="text-[#ea543a] font-semibold">Upload</span></p>
            <div className="flex items-center gap-[0.5vw] text-[0.6vw] text-gray-600">
              Supported File format-
              <div className="flex items-center gap-[0.4vw] ml-[0.25vw]">
                <Icon icon="vscode-icons:file-type-pdf2" className="w-[1.1vw] h-[1.1vw]" />
                <span className="relative inline-flex items-center">
                  <Icon icon="vscode-icons:file-type-word" className="w-[1.1vw] h-[1.1vw]" />
                  {featureAccess.isLoaded && !featureAccess.canConvertWord && (
                    <Icon icon="solar:crown-bold" className="w-[0.65vw] h-[0.65vw] text-[#F59E0B] -ml-[0.25vw] -mt-[0.55vw]" />
                  )}
                </span>
                <span className="relative inline-flex items-center">
                  <Icon icon="vscode-icons:file-type-powerpoint" className="w-[1.1vw] h-[1.1vw]" />
                  {featureAccess.isLoaded && !featureAccess.canConvertPpt && (
                    <Icon icon="solar:crown-bold" className="w-[0.65vw] h-[0.65vw] text-[#F59E0B] -ml-[0.25vw] -mt-[0.55vw]" />
                  )}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Flipbook Name */}
      <div className="mb-[1vw]">
        <label className="block text-[0.7vw] font-bold text-gray-800 mb-[0.4vw]">
          Flipbook Name <span className="text-[#ea543a]">*</span>
        </label>
        <input
          ref={uploadNameInputRef}
          type="text"
          value={flipbookName}
          onChange={handleNameChange}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (
                !isSubmitting &&
                !isProcessingFiles &&
                uploadedFiles.length > 0 &&
                uploadedFiles.every(f => f.progress === 100) &&
                !isDuplicate
              ) {
                handleCreateFlipbook();
              }
            }
          }}
          placeholder="Enter flipbook name..."
          className={`w-full border rounded-[0.5vw] px-[0.75vw] py-[0.5vw] text-[0.75vw] font-medium focus:outline-none transition-all ${
            isDuplicate 
              ? 'border-red-500 text-red-500 focus:border-red-500 bg-red-50/50' 
              : 'border-gray-300 text-gray-800 hover:border-gray-400 focus:border-[#ea543a] focus:ring-2 focus:ring-[#ea543a]/20 shadow-sm'
          }`}
        />
        {isDuplicate && <p className="text-red-500 text-[0.65vw] mt-[0.3vw] font-medium">This name already exists</p>}
      </div>

      {/* Uploaded Files List */}
      <div className="flex flex-col gap-[0.5vw] max-h-[12vw] overflow-y-auto custom-scrollbar mb-[1.5vw] pr-[0.5vw]">
        {uploadedFiles.filter(Boolean).map((fileObj, index) => {
          const isDragOver = dragOverIndex === index && dragItem.current !== index;
          const dropPosition = dragItem.current !== null && dragItem.current > index ? 'top' : 'bottom';
          
          return (
          <div key={fileObj.id} className="relative">
            {isDragOver && dropPosition === 'top' && (
                <div className="absolute -top-[0.25vw] left-0 right-0 h-[0.2vw] bg-[#ea543a] rounded-full z-10"></div>
            )}
            <div 
              draggable
              onDragStart={(e) => handleDragStart(e, index)}
              onDragEnter={(e) => handleDragEnter(e, index)}
              onDragEnd={handleDragEnd}
              onDragOver={(e) => e.preventDefault()}
              className={`group flex flex-col p-[0.75vw] border rounded-[0.5vw] bg-white cursor-grab active:cursor-grabbing transition-colors ${isDragOver ? 'border-[#ea543a] bg-orange-50/30' : 'border-gray-100 hover:border-[#ea543a] shadow-sm'}`}
            >
              <div className="flex items-center justify-between">
                <div className="relative flex items-center flex-1 min-w-0">
                  <div className="absolute left-0 flex items-center text-gray-400 opacity-0 group-hover:opacity-100 transition-all duration-300 cursor-grab active:cursor-grabbing">
                      <GripVertical size="0.9vw" />
                  </div>
                  
                  <div className="flex items-center gap-[0.75vw] transition-transform duration-300 ease-in-out group-hover:translate-x-[1vw]">
                    {fileObj.docType === 'word' ? (
                      <Icon icon="vscode-icons:file-type-word" className="w-[1.25vw] h-[1.25vw] flex-shrink-0" />
                    ) : fileObj.docType === 'powerpoint' ? (
                      <Icon icon="vscode-icons:file-type-powerpoint" className="w-[1.25vw] h-[1.25vw] flex-shrink-0" />
                    ) : (
                      <Icon icon="bi:file-earmark-pdf-fill" className="text-[#FF4444] w-[1.25vw] h-[1.25vw] flex-shrink-0" />
                    )}
                    <div className="flex flex-col min-w-0">
                      <span className="text-[0.75vw] font-bold text-gray-900 block truncate" title={fileObj.file?.name}>
                        {fileObj.file?.name?.length > 35 ? fileObj.file?.name.substring(0, 35) + '...' : fileObj.file?.name}
                      </span>
                      <span className="text-[0.55vw] text-gray-500 font-medium">
                        {(fileObj.file.size / (1024 * 1024)).toFixed(2)} MB - {fileObj.pages ? `${fileObj.pages} ${fileObj.docType === 'powerpoint' ? (fileObj.pages === 1 ? 'Slide' : 'Slides') : (fileObj.pages === 1 ? 'Page' : 'Pages')}` : 'Loading...'}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-[0.75vw]">
                  {fileObj.progress >= 100 ? (
                    <div className="w-[1.1vw] h-[1.1vw] bg-green-100 text-green-500 rounded-full flex items-center justify-center">
                      <Icon icon="lucide:check" width="0.75vw" height="0.75vw" strokeWidth={4} />
                    </div>
                  ) : null}
                  <button
                    onClick={(e) => { e.stopPropagation(); handleRemoveFile(fileObj.id); }}
                    className="text-red-400 hover:text-red-600 transition-colors"
                  >
                    {fileObj.progress >= 100 ? (
                      <Icon icon="lucide:trash-2" width="1vw" height="1vw" />
                    ) : (
                      <X size="1vw" />
                    )}
                  </button>
                </div>
              </div>
              {fileObj.progress < 100 && (
                <div className="w-full h-[0.15vw] bg-gray-100 rounded-full mt-[0.5vw] overflow-hidden">
                  <div className="h-full bg-[#ea543a] transition-all duration-300" style={{ width: `${fileObj.progress}%` }}></div>
                </div>
              )}
            </div>
            {isDragOver && dropPosition === 'bottom' && (
                <div className="absolute -bottom-[0.25vw] left-0 right-0 h-[0.2vw] bg-[#ea543a] rounded-full z-10"></div>
            )}
          </div>
        )})}
      </div>

      {/* Action Buttons */}
      <div className="flex items-center justify-center gap-[1vw] mt-auto">
        <button
          onClick={onClose}
          className="flex-1 py-[0.6vw] cursor-pointer border border-gray-300 text-gray-700 font-semibold rounded-[0.5vw] text-[0.85vw] hover:bg-gray-50 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={handleCreateFlipbook}
          disabled={isSubmitting || isProcessingFiles || uploadedFiles.length === 0 || !uploadedFiles.every(f => f.progress === 100) || isDuplicate}
          className={`flex-1 py-[0.6vw] font-semibold cursor-pointer rounded-[0.5vw] text-[0.85vw] transition-all flex items-center justify-center gap-[0.5vw] ${
            !isSubmitting && !isProcessingFiles && uploadedFiles.length > 0 && uploadedFiles.every(f => f.progress === 100) && !isDuplicate
              ? 'bg-[#ea543a] text-white hover:bg-[#d9482f] shadow-lg shadow-orange-500/20 active:scale-95'
              : 'bg-[#ffedea] text-[#ea543a]/40 cursor-not-allowed'
          }`}
        >
          {isSubmitting ? (
            <>
              <div className="w-[1vw] h-[1vw] border-[0.14vw] border-white/30 border-t-white rounded-full animate-spin" />
              <span>Uploading...</span>
            </>
          ) : (
            'Create Flipbook'
          )}
        </button>
      </div>

    </div>
  );

  // Render Template View
  const renderTemplateView = () => {
    if (maxPagesLimit !== -1 && pageCount > maxPagesLimit) {
      toast.error(`Your ${entitlements?.planName || 'current'} plan allows up to ${maxPagesLimit} pages per flipbook.`);
      setPageCount(maxPagesLimit);
      return;
    }
    const template = templates.find(t => t.id === selectedTemplateId) || templates[0];
    const isSquare = template.id === 'square';
    const isCustom = template.id === 'custom';
    const isOrientationDisabled = isSquare || isCustom;

    const dims = getTemplateDimensions(selectedTemplateId, orientation);
    const maxPreviewW = 10;
    const maxPreviewH = 11.5;
    const scale = Math.min(maxPreviewW / dims.width, maxPreviewH / dims.height);
    const previewWidth = `${(dims.width * scale).toFixed(2)}vw`;
    const previewHeight = `${(dims.height * scale).toFixed(2)}vw`;

    const handleCustomDimChange = (setter, raw) => {
      if (raw === '') {
        setter('');
        return;
      }
      const parsed = parseInt(raw.replace(/[^0-9]/g, ''), 10);
      if (!isNaN(parsed)) {
        setter(Math.min(2000, parsed));
      }
    };

    const handleCustomDimBlur = (val, setter, fallback) => {
      const parsed = parseInt(val, 10);
      if (isNaN(parsed) || parsed < 10) {
        setter(fallback);
      } else {
        setter(Math.min(2000, parsed));
      }
    };

    const stepCustomDim = (val, setter, delta, fallback) => {
      const current = parseInt(val, 10) || fallback;
      setter(Math.min(2000, Math.max(10, current + delta)));
    };

    const handleCustomDimKeyDown = (e, val, setter, fallback) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1);
        stepCustomDim(val, setter, delta, fallback);
      }
    };

    return (
      <div className="relative bg-white rounded-[1vw] p-[1.5vw] shadow-2xl flex flex-col w-full max-w-[46vw] h-[34vw] mx-auto border border-gray-100/80">
        {/* Header */}
        <div className="mb-[1.1vw] flex-shrink-0">
          <div className="flex items-center justify-between mb-[0.25vw]">
            <div className="flex items-center flex-1 mr-[0.75vw]">
              <h2 className="text-[1.3vw] font-bold text-gray-900 tracking-tight pr-[0.75vw] whitespace-nowrap">Built From Scratch</h2>
              <div className="flex-1 h-[1px] bg-gray-200 mt-[0.1vw]"></div>
            </div>
            {/* Red / Coral Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="text-[#ea543a] border border-[#ea543a] hover:bg-[#ea543a]/10 transition-colors p-[0.3vw] rounded-[0.4vw] cursor-pointer flex items-center justify-center"
              aria-label="Close"
            >
              <X size="1.1vw" strokeWidth={2} />
            </button>
          </div>
          <p className="text-[0.68vw] text-gray-500 font-normal">Create your flipbook from scratch and design every page your way</p>
        </div>

        {/* Two-Column Body */}
        <div className="grid grid-cols-2 gap-[1.1vw] items-stretch flex-1 min-h-0">
          {/* Left Form Card */}
          <div className="border border-gray-200 rounded-[0.8vw] p-[1.2vw] bg-white flex flex-col gap-[0.9vw] overflow-y-auto custom-scrollbar min-h-0">
            {/* Flipbook Name */}
            <div>
              <label className="block text-[0.75vw] font-bold text-gray-900 mb-[0.4vw]">
                Flipbook Name
              </label>
              <input
                ref={templateNameInputRef}
                type="text"
                value={flipbookName}
                onChange={handleNameChange}
                onFocus={(e) => requestAnimationFrame(() => e.target?.select?.())}
                placeholder="Flipbook Name"
                className={`w-full bg-white border rounded-[0.45vw] px-[0.75vw] py-[0.5vw] text-[0.78vw] font-medium placeholder:text-gray-400 placeholder:font-normal focus:outline-none transition-colors ${
                  isDuplicate
                    ? 'border-red-500 text-red-600 focus:border-red-600'
                    : 'border-gray-200 text-gray-900 focus:border-[#ea543a]'
                }`}
              />
              {isDuplicate && <p className="text-red-500 text-[0.65vw] mt-[0.3vw] font-medium">This name already exists in this folder</p>}
            </div>

            {/* Flipbook Page Size Dropdown */}
            <div ref={pageSizeDropdownRef} className="relative">
              <label className="block text-[0.75vw] font-bold text-gray-900 mb-[0.4vw]">
                Flipbook Page Size
              </label>
              <button
                type="button"
                onClick={() => setIsPageSizeOpen(prev => !prev)}
                className="w-full flex items-center justify-between bg-white border border-gray-200 hover:border-gray-300 rounded-[0.45vw] px-[0.75vw] py-[0.5vw] text-[0.78vw] font-medium text-gray-800 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-[0.5vw] truncate">
                  <Icon icon="heroicons:document" className="w-[1vw] h-[1vw] text-gray-400 flex-shrink-0" />
                  <span className="truncate">
                    {isCustom ? 'Custom Size' : `${template.label} (${template.dim})`}
                  </span>
                </span>
                <Icon
                  icon="heroicons:chevron-down"
                  className={`w-[0.95vw] h-[0.95vw] text-gray-500 flex-shrink-0 transition-transform duration-150 ${isPageSizeOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {isPageSizeOpen && (
                <div className="absolute left-0 right-0 top-full mt-[0.3vw] bg-white border border-gray-200 rounded-[0.5vw] shadow-xl z-30 py-[0.3vw] max-h-[13vw] overflow-y-auto custom-scrollbar">
                  {templates.map((t) => {
                    const isSelected = t.id === selectedTemplateId;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelectedTemplateId(t.id);
                          setIsPageSizeOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-[0.75vw] py-[0.45vw] text-left text-[0.75vw] transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#fff8f6] text-[#ea543a] font-semibold'
                            : 'text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <span className="flex items-center gap-[0.45vw]">
                          <Icon
                            icon="heroicons:document"
                            className={`w-[0.9vw] h-[0.9vw] ${isSelected ? 'text-[#ea543a]' : 'text-gray-400'}`}
                          />
                          <span>{t.id === 'custom' ? 'Custom Size' : t.label}</span>
                        </span>
                        {t.id !== 'custom' && (
                          <span className="text-[0.68vw] text-gray-400 font-normal">{t.dim}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Custom Size Inputs (Width & Height in mm) */}
            {isCustom && (
              <div>
                <div className="flex items-center justify-between mb-[0.4vw]">
                  <label className="block text-[0.75vw] font-bold text-gray-900">Enter Size in mm</label>
                  <span className="text-[0.58vw] text-gray-400 font-normal">10 – 2000 mm</span>
                </div>
                <div className="flex items-center gap-[0.6vw]">
                  {/* Width */}
                  <div className="flex-1 flex items-center gap-[0.25vw]">
                    <button
                      type="button"
                      onClick={() => stepCustomDim(customWidth, setCustomWidth, -1, 210)}
                      className="text-gray-400 hover:text-gray-800 cursor-pointer p-[0.15vw] transition-colors"
                      aria-label="Decrease width"
                    >
                      <ChevronLeft size="0.85vw" />
                    </button>
                    <div className="flex-1 flex items-center justify-between border border-gray-200 focus-within:border-[#ea543a] rounded-[0.4vw] px-[0.5vw] py-[0.38vw] bg-white transition-colors">
                      <span className="text-[0.72vw] font-semibold text-gray-800 select-none">Width</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={customWidth}
                        onFocus={(e) => requestAnimationFrame(() => e.target?.select?.())}
                        onKeyDown={(e) => handleCustomDimKeyDown(e, customWidth, setCustomWidth, 210)}
                        onChange={(e) => handleCustomDimChange(setCustomWidth, e.target.value)}
                        onBlur={() => handleCustomDimBlur(customWidth, setCustomWidth, 210)}
                        className="w-[3vw] text-right text-[0.72vw] font-medium text-gray-600 outline-none bg-transparent"
                        maxLength={4}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => stepCustomDim(customWidth, setCustomWidth, 1, 210)}
                      className="text-gray-400 hover:text-gray-800 cursor-pointer p-[0.15vw] transition-colors"
                      aria-label="Increase width"
                    >
                      <ChevronRight size="0.85vw" />
                    </button>
                  </div>

                  {/* Height */}
                  <div className="flex-1 flex items-center gap-[0.25vw]">
                    <button
                      type="button"
                      onClick={() => stepCustomDim(customHeight, setCustomHeight, -1, 297)}
                      className="text-gray-400 hover:text-gray-800 cursor-pointer p-[0.15vw] transition-colors"
                      aria-label="Decrease height"
                    >
                      <ChevronLeft size="0.85vw" />
                    </button>
                    <div className="flex-1 flex items-center justify-between border border-gray-200 focus-within:border-[#ea543a] rounded-[0.4vw] px-[0.5vw] py-[0.38vw] bg-white transition-colors">
                      <span className="text-[0.72vw] font-semibold text-gray-800 select-none">Height</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={customHeight}
                        onFocus={(e) => requestAnimationFrame(() => e.target?.select?.())}
                        onKeyDown={(e) => handleCustomDimKeyDown(e, customHeight, setCustomHeight, 297)}
                        onChange={(e) => handleCustomDimChange(setCustomHeight, e.target.value)}
                        onBlur={() => handleCustomDimBlur(customHeight, setCustomHeight, 297)}
                        className="w-[3vw] text-right text-[0.72vw] font-medium text-gray-600 outline-none bg-transparent"
                        maxLength={4}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => stepCustomDim(customHeight, setCustomHeight, 1, 297)}
                      className="text-gray-400 hover:text-gray-800 cursor-pointer p-[0.15vw] transition-colors"
                      aria-label="Increase height"
                    >
                      <ChevronRight size="0.85vw" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Pages Orientation - Disabled for Square and Custom */}
            <div className={isOrientationDisabled ? 'opacity-50 cursor-not-allowed select-none' : ''}>
              <div className="flex items-center justify-between mb-[0.4vw]">
                <label className={`block text-[0.75vw] font-bold ${isOrientationDisabled ? 'text-gray-400' : 'text-gray-900'}`}>Pages Orientation</label>
                {isSquare && (
                  <span className="text-[0.58vw] text-gray-400 font-medium italic">Not applicable for Square</span>
                )}
                {isCustom && (
                  <span className="text-[0.58vw] text-gray-400 font-medium italic">Determined by Width &amp; Height</span>
                )}
              </div>
              <div className={`flex gap-[0.75vw] ${isOrientationDisabled ? 'pointer-events-none' : ''}`}>
                {/* Portrait Option */}
                <div
                  onClick={() => !isOrientationDisabled && setOrientation('portrait')}
                  className={`flex-1 flex items-center gap-[0.55vw] p-[0.5vw] rounded-[0.45vw] transition-all ${
                    isOrientationDisabled
                      ? 'border border-gray-200 bg-gray-50 cursor-not-allowed'
                      : orientation === 'portrait'
                      ? 'border-[1.5px] border-[#ea543a] bg-[#fff8f6] cursor-pointer'
                      : 'border border-gray-200 bg-white hover:border-gray-300 cursor-pointer'
                  }`}
                >
                  <div className={`w-[1.25vw] h-[1.6vw] border-[1.5px] ${isOrientationDisabled ? 'border-gray-400 text-gray-400' : 'border-gray-800 text-gray-800'} rounded-[0.15vw] flex items-center justify-center flex-shrink-0`}>
                    <svg width="0.65vw" height="0.85vw" viewBox="0 0 12 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M6 2v12M3 5l3-3 3 3M3 11l3 3 3-3" />
                    </svg>
                  </div>
                  <div className="flex flex-col leading-tight">
                    <span className={`text-[0.72vw] font-bold ${isOrientationDisabled ? 'text-gray-500' : 'text-gray-900'}`}>Portrait</span>
                    <span className="text-[0.55vw] text-gray-400 font-normal">Vertical</span>
                  </div>
                </div>

                {/* Landscape Option */}
                <div
                  onClick={() => !isOrientationDisabled && setOrientation('landscape')}
                  className={`flex-1 flex items-center gap-[0.55vw] p-[0.5vw] rounded-[0.45vw] transition-all ${
                    isOrientationDisabled
                      ? 'border border-gray-200 bg-gray-50 cursor-not-allowed'
                      : orientation === 'landscape'
                      ? 'border-[1.5px] border-[#ea543a] bg-[#fff8f6] cursor-pointer'
                      : 'border border-gray-200 bg-white hover:border-gray-300 cursor-pointer'
                  }`}
                >
                  <div className={`w-[1.6vw] h-[1.25vw] border-[1.5px] ${isOrientationDisabled ? 'border-gray-400 text-gray-400' : 'border-gray-800 text-gray-800'} rounded-[0.15vw] flex items-center justify-center flex-shrink-0`}>
                    <svg width="0.85vw" height="0.65vw" viewBox="0 0 16 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2 6h12M5 3L2 6l3 3M11 3l3 3-3 3" />
                    </svg>
                  </div>
                  <div className="flex flex-col leading-tight">
                    <span className={`text-[0.72vw] font-bold ${isOrientationDisabled ? 'text-gray-500' : 'text-gray-900'}`}>Landscape</span>
                    <span className="text-[0.55vw] text-gray-400 font-normal">Horizontal</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Number of Pages */}
            <div>
              <div className="flex items-center gap-[0.4vw] mb-[0.4vw]">
                <span className="text-[0.75vw] font-bold text-gray-900">Number of Pages</span>
                <span className="text-[0.6vw] text-gray-500 font-normal">
                  Minimum 4 Pages<span className="text-[#ea543a]">*</span>
                  {maxPagesLimit !== -1 && ` • Max ${maxPagesLimit} (${entitlements?.planName || 'Free'})`}
                </span>
              </div>
              <div className="flex items-center gap-[0.35vw]">
                <button
                  type="button"
                  onClick={() => setPageCount(Math.max(4, (parseInt(pageCount, 10) || 4) - 1))}
                  disabled={(parseInt(pageCount, 10) || 4) <= 4}
                  className="w-[2vw] h-[2vw] rounded-[0.35vw] border border-gray-200 flex items-center justify-center text-gray-400 hover:text-gray-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer bg-white transition-colors"
                >
                  <Minus size="0.8vw" />
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  value={pageCount}
                  onFocus={(e) => requestAnimationFrame(() => e.target?.select?.())}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9]/g, '');
                    if (cleaned === '') {
                      setPageCount('');
                      return;
                    }
                    const parsed = parseInt(cleaned, 10);
                    if (!isNaN(parsed)) {
                      setPageCount(maxPagesLimit !== -1 ? Math.min(maxPagesLimit, parsed) : parsed);
                    }
                  }}
                  onBlur={() => {
                    const parsed = Math.max(4, parseInt(pageCount, 10) || 4);
                    setPageCount(maxPagesLimit !== -1 ? Math.min(maxPagesLimit, parsed) : parsed);
                  }}
                  className="w-[6vw] h-[2vw] rounded-[0.35vw] border border-gray-200 text-center text-[0.75vw] font-semibold text-gray-800 outline-none focus:border-[#ea543a] bg-white"
                />
                <button
                  type="button"
                  disabled={maxPagesLimit !== -1 && (parseInt(pageCount, 10) || 4) >= maxPagesLimit}
                  onClick={() => {
                    const current = Math.max(4, parseInt(pageCount, 10) || 4);
                    setPageCount(maxPagesLimit !== -1 ? Math.min(maxPagesLimit, current + 1) : current + 1);
                  }}
                  className="w-[2vw] h-[2vw] rounded-[0.35vw] border border-gray-200 flex items-center justify-center text-gray-400 hover:text-gray-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer bg-white transition-colors"
                >
                  <Plus size="0.8vw" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Page Preview & Action Buttons */}
          <div className="flex flex-col justify-between gap-[0.9vw] min-h-0">
            {/* Page Preview Card */}
            <div className="flex-1 min-h-0 border border-gray-200 rounded-[0.8vw] p-[1.2vw] bg-white flex flex-col justify-between">
              <span className="text-[0.75vw] font-bold text-gray-900">Page Preview</span>

              <div className="flex-1 flex items-center justify-center py-[1vw]">
                <div
                  style={{ width: previewWidth, height: previewHeight }}
                  className="border-2 border-[#ea543a] bg-white text-[#ea543a] flex items-center justify-center font-normal text-[1.4vw] rounded-none transition-all duration-200 select-none"
                >
                  {template.label}
                </div>
              </div>

              <p className="text-center text-[0.78vw] text-gray-700 font-normal">
                {dims.width} × {dims.height} mm
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-[0.75vw]">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 border border-gray-300 rounded-[0.5vw] py-[0.55vw] text-[0.8vw] font-semibold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateFromTemplate}
                disabled={isDuplicate}
                className={`flex-1 bg-[#ea543a] hover:bg-[#d9482f] text-white rounded-[0.5vw] py-[0.55vw] text-[0.8vw] font-semibold shadow-md transition-all cursor-pointer flex items-center justify-center gap-[0.35vw] ${
                  isDuplicate ? 'opacity-50 cursor-not-allowed' : 'active:scale-95'
                }`}
              >
                <span>Create Flipbook</span>
                <Icon icon="heroicons:arrow-right" className="w-[0.9vw] h-[0.9vw]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-[1vw]">
          {/* Dark Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={onClose}
          ></motion.div>

          {/* The Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative z-10 w-full flex justify-center"
          >
            {view === 'upload' && renderUploadView()}
            {view === 'template' && renderTemplateView()}
          </motion.div>
          <AlertModal
            isOpen={alertState.isOpen}
            onClose={() => setAlertState(prev => ({ ...prev, isOpen: false }))}
            onConfirm={alertState.onConfirm}
            type={alertState.type}
            title={alertState.title}
            message={alertState.message}
            showCancel={alertState.showCancel}
            confirmText={alertState.confirmText}
          />
          <LegacyFormatModal
            isOpen={legacyModalState.isOpen}
            onClose={() => setLegacyModalState(prev => ({ ...prev, isOpen: false }))}
            file={legacyModalState.file}
            legacyType={legacyModalState.legacyType}
          />
        </div>
      )}
    </AnimatePresence>
  );
};

export default CreateFlipbookModal;
