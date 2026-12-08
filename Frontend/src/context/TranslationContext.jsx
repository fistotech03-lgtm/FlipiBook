import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import TranslateBookModal from '../components/Translation/TranslateBookModal';
import TranslationTaskWidget from '../components/Translation/TranslationTaskWidget';
import { useModernToast } from '../components/ModernToast';
import { queryClient } from '../queryClient';
import { useEntitlements } from '../store/hooks';
import { getFeaturePlanAccess } from '../utils/featureEntitlements';

// Preserve context identity across Vite HMR updates so consumers stay linked to the mounted provider.
const TranslationContext =
  globalThis.__FLIPIBOOK_TRANSLATION_CONTEXT__ ||
  (globalThis.__FLIPIBOOK_TRANSLATION_CONTEXT__ = createContext(null));
const ACTIVE_TASK_STORAGE_KEY = 'flipibook_active_translation_task';

export function TranslationProvider({ children }) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedBook, setSelectedBook] = useState(null);
  const [activeTask, setActiveTask] = useState(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_TASK_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [isMinimized, setIsMinimized] = useState(false);
  const pollIntervalRef = useRef(null);
  const toast = useModernToast();
  const entitlements = useEntitlements();
  const featureAccess = getFeaturePlanAccess(entitlements);

  const backendUrl = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/+$/, '');

  // Keep activeTask synced to localStorage so navigation/refresh never loses it
  useEffect(() => {
    try {
      if (activeTask) {
        localStorage.setItem(ACTIVE_TASK_STORAGE_KEY, JSON.stringify(activeTask));
      } else {
        localStorage.removeItem(ACTIVE_TASK_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [activeTask]);

  // Warn user with browser confirmation dialog if refreshing/closing during active translation
  useEffect(() => {
    if (activeTask?.status !== 'in_progress' && activeTask?.status !== 'queued') return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [activeTask?.status]);

  const startPolling = useCallback((jobId, newBookName, knownNewBookId = null) => {
    if (!jobId) return;
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    let consecutive404s = 0;

    pollIntervalRef.current = setInterval(async () => {
      try {
        const pollRes = await fetch(`${backendUrl}/api/myflipibook/translation-status/${jobId}`, {
          credentials: 'include'
        });
        if (pollRes.ok) {
          consecutive404s = 0;
          const pollData = await pollRes.json();
          if (pollData.success && pollData.job) {
            const updatedJob = pollData.job;
            setActiveTask(prev => ({
              ...(prev || {}),
              ...updatedJob
            }));

            if (updatedJob.status === 'completed') {
              clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
              queryClient.invalidateQueries({ queryKey: ['flipbook-books'] });
              queryClient.invalidateQueries({ queryKey: ['flipbook-folders'] });
              queryClient.refetchQueries({ queryKey: ['flipbook-books'], type: 'active' });
              queryClient.refetchQueries({ queryKey: ['flipbook-folders'], type: 'active' });
              toast.success(`✓ "${newBookName || updatedJob.newBookName || 'Translated Book'}" is ready!`);
            } else if (updatedJob.status === 'failed') {
              clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
              toast.error(updatedJob.error || 'Translation failed');
            }
          }
        } else if (pollRes.status === 404) {
          consecutive404s += 1;

          // Check if the translated book was already created (e.g. backend restarted or hit another replica)
          let recoveredBook = null;
          if (knownNewBookId && consecutive404s >= 3) {
            try {
              const checkRes = await fetch(
                `${backendUrl}/api/myflipibook/getBook?v_id=${encodeURIComponent(knownNewBookId)}`,
                { credentials: 'include' }
              );
              if (checkRes.ok) {
                const checkData = await checkRes.json();
                if (checkData?.book || checkData?.v_id || checkData?.data) {
                  recoveredBook = checkData.book || checkData.data || checkData;
                }
              }
            } catch (_) {}
          }

          if (recoveredBook) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
            queryClient.invalidateQueries({ queryKey: ['flipbook-books'] });
            queryClient.invalidateQueries({ queryKey: ['flipbook-folders'] });
            queryClient.refetchQueries({ queryKey: ['flipbook-books'], type: 'active' });
            setActiveTask(prev => ({
              ...(prev || {}),
              status: 'completed',
              percent: 100,
              current: prev?.total || 0,
              newBook: recoveredBook
            }));
            toast.success(`✓ "${newBookName || 'Translated Book'}" is ready!`);
          } else if (consecutive404s >= 45) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
            setActiveTask(prev => prev ? {
              ...prev,
              status: 'failed',
              error: 'Translation status was lost. Please check your folder.'
            } : null);
          }
        }
      } catch (pollErr) {
        console.warn('[TranslationContext] Polling warning:', pollErr);
      }
    }, 2000);
  }, [backendUrl, toast]);

  // Resume polling on mount if an in-progress/queued task was restored from storage
  useEffect(() => {
    if (
      (activeTask?.status === 'in_progress' || activeTask?.status === 'queued') &&
      activeTask?.jobId &&
      !pollIntervalRef.current
    ) {
      startPolling(activeTask.jobId, activeTask.newBookName, activeTask.newBookId);
    }
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openTranslateModal = useCallback((book) => {
    if (featureAccess.isLoaded && !featureAccess.canUseEntireBookTranslation) {
      window.dispatchEvent(
        new CustomEvent('entitlement-upgrade-prompt', {
          detail: {
            featureLabel: 'Entire Book Translation',
            requiredPlan: 'Gold',
            message: `Entire Book Translation is included on the Gold plan and above (current plan: ${featureAccess.planName}).`,
          },
        })
      );
      return;
    }
    setSelectedBook(book);
    setIsModalOpen(true);
  }, [featureAccess.isLoaded, featureAccess.canUseEntireBookTranslation, featureAccess.planName]);

  const closeTranslateModal = useCallback(() => {
    setIsModalOpen(false);
    setSelectedBook(null);
  }, []);

  const dismissTask = useCallback(() => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    setActiveTask(null);
    setIsMinimized(false);
  }, []);

  const startTranslation = useCallback(async ({
    v_id,
    src_lang,
    tgt_lang,
    tgt_name,
    newBookName,
    folderName,
    folder_id
  }) => {
    if (!v_id) return;

    try {
      const response = await fetch(`${backendUrl}/api/myflipibook/translate-clone`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'include',
        body: JSON.stringify({
          v_id,
          src_lang,
          tgt_lang,
          tgt_name,
          newBookName,
          folderName,
          folder_id
        })
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        toast.error(data.message || data.error || 'Failed to start translation');
        return;
      }

      const { jobId, newBookId } = data;
      const initialTotal =
        selectedBook?.pagesCount ||
        (Array.isArray(selectedBook?.pages)
          ? selectedBook.pages.length
          : Number(selectedBook?.pages) || 0);

      const initialTask = {
        jobId,
        newBookId,
        sourceBookName: selectedBook?.flipbookName || selectedBook?.title,
        newBookName,
        tgtName: tgt_name,
        status: 'in_progress',
        current: 0,
        total: initialTotal,
        percent: 0,
        error: null
      };

      setActiveTask(initialTask);
      setIsMinimized(false);
      toast.success(`Translation started into ${tgt_name}`);

      startPolling(jobId, newBookName, newBookId);
    } catch (err) {
      console.error('[TranslationContext] Error starting translation:', err);
      toast.error('Network error starting translation');
    }
  }, [backendUrl, selectedBook, startPolling, toast]);

  const value = {
    openTranslateModal,
    closeTranslateModal,
    startTranslation,
    activeTask,
    isMinimized,
    setIsMinimized,
    dismissTask
  };

  return (
    <TranslationContext.Provider value={value}>
      {children}

      {/* Global Translate Modal */}
      <TranslateBookModal
        isOpen={isModalOpen}
        onClose={closeTranslateModal}
        book={selectedBook}
        onStartTranslation={startTranslation}
      />

      {/* Global Minimized/Floating Progress Dock */}
      <TranslationTaskWidget
        task={activeTask}
        isMinimized={isMinimized}
        setIsMinimized={setIsMinimized}
        onDismiss={dismissTask}
      />
    </TranslationContext.Provider>
  );
}

export function useTranslation() {
  const context = useContext(TranslationContext);
  if (!context) {
    throw new Error('useTranslation must be used within a TranslationProvider');
  }
  return context;
}
