import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import TranslateBookModal from '../components/Translation/TranslateBookModal';
import TranslationTaskWidget from '../components/Translation/TranslationTaskWidget';
import { useModernToast } from '@shared/ui';
import { queryClient } from '../queryClient';
import { useEntitlements, useAuth } from '../store/hooks';
import { getFeaturePlanAccess } from '../utils/featureEntitlements';
import { apiFetch } from '../utils/auth/tokenRefreshCoordinator';

// Preserve context identity across Vite HMR updates so consumers stay linked to the mounted provider.
const TranslationContext =
  globalThis.__FLIPIBOOK_TRANSLATION_CONTEXT__ ||
  (globalThis.__FLIPIBOOK_TRANSLATION_CONTEXT__ = createContext(null));
const ACTIVE_TASK_STORAGE_PREFIX = 'flipibook_active_translation_task_';

export function TranslationProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const ownerScope = String(user?.userID || user?.userId || user?.emailId || 'guest').toLowerCase();
  const storageKey = `${ACTIVE_TASK_STORAGE_PREFIX}${ownerScope}`;

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedBook, setSelectedBook] = useState(null);
  const [activeTask, setActiveTask] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [isMinimized, setIsMinimized] = useState(false);
  const pollTimerRef = useRef(null);
  const toast = useModernToast();
  const entitlements = useEntitlements();
  const featureAccess = getFeaturePlanAccess(entitlements);

  const backendUrl = (import.meta.env.VITE_BACKEND_URL || '').replace(/\/+$/, '');

  // Reload scoped task cleanly when active account changes
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setActiveTask(saved ? JSON.parse(saved) : null);
    } catch {
      setActiveTask(null);
    }
  }, [storageKey]);

  // Keep activeTask synced per user in localStorage
  useEffect(() => {
    try {
      if (activeTask) {
        localStorage.setItem(storageKey, JSON.stringify(activeTask));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // ignore storage errors
    }
  }, [activeTask, storageKey]);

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

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  // Poll backend status with bounded exponential backoff + jitter (even during server restarts)
  const startPolling = useCallback((jobId, newBookName, knownNewBookId = null) => {
    if (!jobId) return;
    stopPolling();
    let consecutive404s = 0;
    let delayMs = 2000;
    let cancelled = false;

    const tick = async () => {
      if (cancelled) return;
      try {
        const pollRes = await apiFetch(
          `${backendUrl}/api/myflipibook/translation-status/${encodeURIComponent(jobId)}`,
          { credentials: 'include' },
          { backendUrl }
        );

        if (pollRes.ok) {
          consecutive404s = 0;
          delayMs = 2000;
          const pollData = await pollRes.json();
          if (pollData.success && pollData.job) {
            const updatedJob = pollData.job;
            setActiveTask((prev) => ({
              ...(prev || {}),
              ...updatedJob,
              reconnecting: false
            }));

            if (updatedJob.status === 'completed') {
              stopPolling();
              queryClient.invalidateQueries({ queryKey: ['flipbook-books'] });
              queryClient.invalidateQueries({ queryKey: ['flipbook-folders'] });
              queryClient.refetchQueries({ queryKey: ['flipbook-books'], type: 'active' });
              queryClient.refetchQueries({ queryKey: ['flipbook-folders'], type: 'active' });
              toast.success(`✓ "${newBookName || updatedJob.newBookName || 'Translated Book'}" is ready!`);
              return;
            }
            if (updatedJob.status === 'failed' || updatedJob.status === 'cancelled') {
              stopPolling();
              if (updatedJob.status === 'failed') {
                toast.error(updatedJob.error || 'Translation failed');
              }
              return;
            }
          }
        } else if (pollRes.status === 401 || pollRes.status === 403) {
          stopPolling();
          setActiveTask((prev) => prev ? { ...prev, status: 'paused_auth', error: 'Sign in required to resume tracking.' } : null);
          return;
        } else if (pollRes.status >= 500) {
          delayMs = Math.min(15000, Math.round(delayMs * 1.5));
          setActiveTask((prev) => prev ? { ...prev, reconnecting: true } : null);
        } else if (pollRes.status === 404) {
          consecutive404s += 1;
          let recoveredBook = null;
          if (knownNewBookId && consecutive404s >= 3) {
            try {
              const checkRes = await apiFetch(
                `${backendUrl}/api/myflipibook/getBook?v_id=${encodeURIComponent(knownNewBookId)}`,
                { credentials: 'include' },
                { backendUrl }
              );
              if (checkRes.ok) {
                const checkData = await checkRes.json();
                if (checkData?.book || checkData?.v_id || checkData?.data) {
                  recoveredBook = checkData.book || checkData.data || checkData;
                }
              }
            } catch {}
          }

          if (recoveredBook) {
            stopPolling();
            queryClient.invalidateQueries({ queryKey: ['flipbook-books'] });
            queryClient.invalidateQueries({ queryKey: ['flipbook-folders'] });
            queryClient.refetchQueries({ queryKey: ['flipbook-books'], type: 'active' });
            setActiveTask((prev) => ({
              ...(prev || {}),
              status: 'completed',
              percent: 100,
              reconnecting: false,
              current: prev?.total || 0,
              newBook: recoveredBook
            }));
            toast.success(`✓ "${newBookName || 'Translated Book'}" is ready!`);
            return;
          }
          if (consecutive404s >= 45) {
            stopPolling();
            setActiveTask((prev) => prev ? {
              ...prev,
              status: 'failed',
              reconnecting: false,
              error: 'Translation status was lost. Please check your folder.'
            } : null);
            return;
          }
        }
      } catch {
        delayMs = Math.min(15000, Math.round(delayMs * 1.5));
        setActiveTask((prev) => prev ? { ...prev, reconnecting: true } : null);
      }

      const jittered = Math.round(delayMs * (0.8 + Math.random() * 0.4));
      pollTimerRef.current = setTimeout(tick, jittered);
    };

    pollTimerRef.current = setTimeout(tick, 1500);
    return () => { cancelled = true; };
  }, [backendUrl, stopPolling, toast]);

  // Stop timers immediately on sign-out or unmount
  useEffect(() => {
    if (!isAuthenticated) {
      stopPolling();
    }
  }, [isAuthenticated, stopPolling]);

  // Resume polling on mount if an in-progress/queued task was restored from storage
  useEffect(() => {
    if (
      (activeTask?.status === 'in_progress' || activeTask?.status === 'queued') &&
      activeTask?.jobId &&
      !pollTimerRef.current
    ) {
      startPolling(activeTask.jobId, activeTask.newBookName, activeTask.newBookId);
    }
    return () => stopPolling();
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
    stopPolling();
    setActiveTask(null);
    setIsMinimized(false);
  }, [stopPolling]);

  const retryActiveTranslation = useCallback(async () => {
    if (!activeTask?.jobId) return;
    try {
      const res = await apiFetch(
        `${backendUrl}/api/myflipibook/translation-retry/${encodeURIComponent(activeTask.jobId)}`,
        { method: 'POST', credentials: 'include' },
        { backendUrl }
      );
      if (res.ok) {
        const data = await res.json();
        setActiveTask((prev) => ({ ...(prev || {}), ...(data.job || {}), status: 'queued', error: null, reconnecting: false }));
        startPolling(activeTask.jobId, activeTask.newBookName, activeTask.newBookId);
      }
    } catch {}
  }, [activeTask, backendUrl, startPolling]);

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

    const operationId = `trans_${ownerScope}_${v_id}_${tgt_lang}_${String(newBookName || '').trim()}`;

    try {
      const response = await apiFetch(`${backendUrl}/api/myflipibook/translate-clone`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': operationId
        },
        credentials: 'include',
        body: JSON.stringify({
          v_id,
          src_lang,
          tgt_lang,
          tgt_name,
          newBookName,
          folderName,
          folder_id,
          operationId
        })
      }, { backendUrl });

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
        status: data.status || 'queued',
        reconnecting: false,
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
  }, [backendUrl, ownerScope, selectedBook, startPolling, toast]);

  const value = {
    openTranslateModal,
    closeTranslateModal,
    startTranslation,
    retryActiveTranslation,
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
