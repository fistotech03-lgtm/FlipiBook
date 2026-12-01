import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { X, Languages, BookOpen, ArrowRight } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../../constants/languages';
import { useAuth } from '../../context/AuthContext';
import { fetchFlipbookFolders } from '../../queryClient';

const VIRTUAL_FOLDERS = new Set(['recent', 'recent book', 'all flipbooks', 'all flipbook', 'all books', 'favorites', 'trash']);

export default function TranslateBookModal({
  isOpen,
  onClose,
  book,
  onStartTranslation
}) {
  const { user } = useAuth();
  const emailId = user?.emailId || user?.email;

  const srcLang = 'eng_Latn';
  const [tgtLang, setTgtLang] = useState('');
  const [selectedFolder, setSelectedFolder] = useState('');
  const [newBookTitle, setNewBookTitle] = useState('');
  const [showLangError, setShowLangError] = useState(false);

  const { data: folders = [] } = useQuery({
    queryKey: ['flipbook-folders', emailId],
    queryFn: () => fetchFlipbookFolders(emailId),
    enabled: isOpen && !!emailId,
    staleTime: 30_000,
  });

  const originalTitle = book?.flipbookName || book?.title || book?.realName || 'Untitled Flipbook';
  const pageCount = book?.pages?.length || book?.total_pages || 0;

  const folderOptions = useMemo(() => {
    const list = Array.isArray(folders) ? folders.filter((f) => f?.name) : [];
    const bookFolder = book?.folder || book?.actualFolder || book?.folderName || '';
    if (
      bookFolder &&
      !VIRTUAL_FOLDERS.has(bookFolder.trim().toLowerCase()) &&
      !list.some((f) => f.name.trim().toLowerCase() === bookFolder.trim().toLowerCase())
    ) {
      return [...list, { id: book?.folder_id || bookFolder, name: bookFolder }];
    }
    return list;
  }, [folders, book]);

  // Reset form state when modal opens for a book
  useEffect(() => {
    if (isOpen && book) {
      setTgtLang('');
      setShowLangError(false);
    }
  }, [isOpen, book]);

  // Default folder to the book's created/current folder
  useEffect(() => {
    if (!isOpen || !book) return;
    const rawFolder = (book?.folder || book?.actualFolder || book?.folderName || '').trim();
    const isVirtual = !rawFolder || VIRTUAL_FOLDERS.has(rawFolder.toLowerCase());
    if (!isVirtual) {
      const matched = folderOptions.find((f) => f.name.trim().toLowerCase() === rawFolder.toLowerCase());
      setSelectedFolder(matched ? matched.name : rawFolder);
    } else {
      const def = folderOptions.find((f) => f.isDefault) || folderOptions[0];
      setSelectedFolder(def?.name || 'My Flipbooks');
    }
  }, [isOpen, book, folderOptions]);

  // Sync title when target language or book changes
  useEffect(() => {
    if (book) {
      const selectedTgt = SUPPORTED_LANGUAGES.find(l => l.code === tgtLang);
      setNewBookTitle(selectedTgt ? `[${selectedTgt.name}] ${originalTitle}` : originalTitle);
    }
  }, [book, tgtLang, originalTitle]);

  if (!isOpen || !book) return null;

  const handleStart = () => {
    if (!tgtLang) {
      setShowLangError(true);
      return;
    }

    const selectedSrc = SUPPORTED_LANGUAGES.find(l => l.code === srcLang);
    const selectedTgt = SUPPORTED_LANGUAGES.find(l => l.code === tgtLang);
    const matchedFolder = folderOptions.find(
      (f) => f.name.trim().toLowerCase() === (selectedFolder || '').trim().toLowerCase()
    );

    if (onStartTranslation) {
      const resolvedVId = book.v_id || book.book_v_id || (typeof book.id === 'string' && !book.id.startsWith('Recent_') ? book.id : null) || book._id;
      onStartTranslation({
        v_id: resolvedVId,
        src_lang: srcLang,
        tgt_lang: tgtLang,
        tgt_name: selectedTgt ? selectedTgt.name : tgtLang,
        src_name: selectedSrc ? selectedSrc.name : srcLang,
        newBookName: newBookTitle.trim() || `[${selectedTgt?.name || 'Translated'}] ${originalTitle}`,
        folderName: selectedFolder || 'My Flipbooks',
        folder_id: matchedFolder?.id || matchedFolder?._id || book?.folder_id || undefined,
      });
    }
    onClose();
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[99990] flex items-center justify-center p-[1vw] bg-black/45 backdrop-blur-xs">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          transition={{ type: 'spring', damping: 26, stiffness: 340 }}
          className="bg-white rounded-[1vw] shadow-2xl border border-gray-100 w-full max-w-[30vw] overflow-hidden flex flex-col font-sans"
        >
          {/* Minimalist Header */}
          <div className="flex items-center justify-between px-[1.4vw] py-[1vw] border-b border-gray-100">
            <div className="flex items-center gap-[0.65vw]">
              <div className="w-[2vw] h-[2vw] rounded-[0.55vw] bg-[#ea543a]/10 text-[#ea543a] flex items-center justify-center">
                <Languages className="w-[1.05vw] h-[1.05vw]" />
              </div>
              <h3 className="text-[0.98vw] font-bold text-gray-900">
                AI Translator
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 p-[0.3vw] rounded-[0.35vw] hover:bg-gray-100 transition-colors cursor-pointer"
            >
              <X className="w-[0.95vw] h-[0.95vw]" />
            </button>
          </div>

          {/* Body */}
          <div className="p-[1.5vw] space-y-[1.35vw]">
            {/* Minimalist Book Name Display (No Box) */}
            <div className="flex items-center justify-between gap-[0.75vw] pl-[0.75vw] border-l-2 border-[#ea543a]">
              <div className="flex items-center gap-[0.5vw] min-w-0">
                <BookOpen className="w-[0.95vw] h-[0.95vw] text-[#ea543a] flex-shrink-0" />
                <span className="text-[0.82vw] font-semibold text-gray-900 truncate">
                  {originalTitle}
                </span>
              </div>
              {pageCount > 0 && (
                <span className="text-[0.68vw] font-medium text-gray-400 flex-shrink-0">
                  {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                </span>
              )}
            </div>

            {/* Folder & Target Language */}
            <div className="grid grid-cols-2 gap-[0.9vw]">
              {/* Folder Dropdown */}
              <div>
                <label className="block text-[0.72vw] font-semibold text-gray-700 mb-[0.3vw]">
                  Folder
                </label>
                <select
                  value={selectedFolder}
                  onChange={(e) => setSelectedFolder(e.target.value)}
                  className="w-full text-[0.76vw] bg-white border border-gray-300 rounded-[0.5vw] px-[0.7vw] py-[0.5vw] focus:outline-none focus:ring-2 focus:ring-[#ea543a]/25 focus:border-[#ea543a] text-gray-800 font-medium cursor-pointer"
                >
                  {folderOptions.length > 0 ? (
                    folderOptions.map((f) => (
                      <option key={f.id || f.name} value={f.name}>
                        {f.name}
                      </option>
                    ))
                  ) : (
                    <option value={selectedFolder || 'My Flipbooks'}>
                      {selectedFolder || 'My Flipbooks'}
                    </option>
                  )}
                </select>
              </div>

              {/* Target Language (Mandatory, default unselected) */}
              <div>
                <label className="block text-[0.72vw] font-semibold text-gray-700 mb-[0.3vw]">
                  Target Language <span className="text-[#ea543a]">*</span>
                </label>
                <select
                  required
                  value={tgtLang}
                  onChange={(e) => {
                    setTgtLang(e.target.value);
                    if (e.target.value) setShowLangError(false);
                  }}
                  className={`w-full text-[0.76vw] bg-white border rounded-[0.5vw] px-[0.7vw] py-[0.5vw] focus:outline-none focus:ring-2 focus:ring-[#ea543a]/25 focus:border-[#ea543a] font-medium cursor-pointer ${
                    showLangError && !tgtLang
                      ? 'border-red-500 text-red-600'
                      : !tgtLang
                        ? 'border-gray-300 text-gray-400'
                        : 'border-gray-300 text-gray-800'
                  }`}
                >
                  <option value="">Select language...</option>
                  {SUPPORTED_LANGUAGES.filter(l => l.code !== 'eng_Latn').map((l) => (
                    <option key={l.code} value={l.code} className="text-gray-800">
                      {l.name} ({l.native})
                    </option>
                  ))}
                </select>
                {showLangError && !tgtLang && (
                  <span className="text-[0.62vw] text-red-500 mt-[0.2vw] block">
                    Please select a target language
                  </span>
                )}
              </div>
            </div>

            {/* New Flipbook Title */}
            <div>
              <label className="block text-[0.72vw] font-semibold text-gray-700 mb-[0.3vw]">
                New Flipbook Title
              </label>
              <input
                type="text"
                value={newBookTitle}
                onChange={(e) => setNewBookTitle(e.target.value)}
                placeholder="Enter new flipbook name..."
                className="w-full text-[0.76vw] bg-white border border-gray-300 rounded-[0.5vw] px-[0.75vw] py-[0.5vw] focus:outline-none focus:ring-2 focus:ring-[#ea543a]/25 focus:border-[#ea543a] text-gray-800 font-medium"
              />
              <span className="text-[0.63vw] text-gray-400 mt-[0.25vw] block">
                The original book will remain untouched; a new translated book will be added to your selected folder.
              </span>
            </div>
          </div>

          {/* Minimalist Footer */}
          <div className="flex items-center justify-end gap-[0.65vw] px-[1.4vw] py-[0.9vw] border-t border-gray-100 bg-gray-50/50">
            <button
              type="button"
              onClick={onClose}
              className="px-[0.95vw] py-[0.48vw] text-[0.74vw] font-semibold text-gray-600 hover:text-gray-800 rounded-[0.45vw] hover:bg-gray-200/50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleStart}
              className={`px-[1.2vw] py-[0.48vw] text-[0.74vw] font-semibold text-white rounded-[0.45vw] transition-all flex items-center gap-[0.35vw] cursor-pointer ${
                tgtLang
                  ? 'bg-[#ea543a] hover:bg-[#d9482f] shadow-md shadow-orange-500/20 active:scale-95'
                  : 'bg-[#ea543a]/60 hover:bg-[#ea543a]/80'
              }`}
            >
              <span>Translate & Create Book</span>
              <ArrowRight className="w-[0.8vw] h-[0.8vw]" />
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
