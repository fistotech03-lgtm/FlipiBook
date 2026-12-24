import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../services/apiClient';
import { startAdminLive, subscribeAdminLive, isAdminLiveLeader } from '../services/adminLive';
import {
  initAdminNotificationSound,
  isAdminSoundMuted,
  playAdminNotificationSound,
  setAdminSoundMuted,
} from '../utils/adminNotificationSound';
import { getNotificationByline } from '../utils/templateNotificationText';
import { useAdmin } from './AdminContext';

const BASE = '/api/admin/notifications';
const PAGE_SIZE = 30;
const GROUP_MS = 250; // signals that arrive together cause one request
const FOCUS_REFRESH_MS = 30000;

const EMPTY = { items: [], unreadCount: 0 };

const AdminNotificationsContext = createContext(null);

export const useAdminNotifications = () => {
  const ctx = useContext(AdminNotificationsContext);
  if (!ctx) throw new Error('useAdminNotifications must be used within AdminNotificationsProvider');
  return ctx;
};

/** Template workflow notifications of the signed-in person, kept live. */
export function AdminNotificationsProvider({ children }) {
  const { adminUser, showToast } = useAdmin();
  const { pathname } = useLocation();
  const userKey = String(adminUser?.userId || adminUser?.email || '').toLowerCase();
  const [state, setState] = useState(EMPTY);
  const [isMuted, setIsMuted] = useState(false);
  const refreshRef = useRef(() => {});
  const uiRef = useRef({});
  // The full-screen editor has no bell, so a new alert is shown as a message there
  uiRef.current = { showToast, hasNoBell: pathname.startsWith('/designer/editor') };

  useEffect(() => initAdminNotificationSound(), []);

  useEffect(() => {
    setState(EMPTY);
    if (!userKey) return undefined;
    setIsMuted(isAdminSoundMuted(userKey));

    let stopped = false;
    const toAnnounce = new Set(); // events signalled live, not yet seen in a loaded list
    let running = false;
    let queued = false;
    let isStale = false;
    let lastLoad = 0;
    let timer = null;

    const announce = (items) => {
      const alerts = items.filter((n) => !n.isRead && !n.silent);
      if (alerts.length === 0) return;
      playAdminNotificationSound(alerts[0].id, userKey);
      if (uiRef.current.hasNoBell && document.visibilityState === 'visible') {
        uiRef.current.showToast(
          alerts.length > 1 ? `${alerts.length} new notifications` : [alerts[0].message, getNotificationByline(alerts[0])].filter(Boolean).join(' '),
          'info'
        );
      }
    };

    const load = async () => {
      if (running || stopped || !queued) return;
      queued = false;
      running = true;
      const signalled = [...toAnnounce];
      try {
        const { data } = await api.get(BASE, { params: { limit: PAGE_SIZE } });
        if (stopped) return;
        const items = Array.isArray(data?.notifications) ? data.notifications : [];
        lastLoad = Date.now();
        setState({ items, unreadCount: Number(data?.unreadCount) || 0 });
        // Only what arrived live makes a sound: not the first list, not a backlog after reconnecting
        announce(items.filter((n) => toAnnounce.has(n.eventId)));
        items.forEach((n) => toAnnounce.delete(n.eventId));
        signalled.forEach((eventId) => toAnnounce.delete(eventId));
      } catch {
        isStale = true; // tried again on the next signal, reconnect or focus
      } finally {
        running = false;
        if (queued) load();
      }
    };

    // Hidden tabs wait, except the one that holds the live connection: it plays the sound
    const canLoadNow = () => document.visibilityState === 'visible' || isAdminLiveLeader();

    const refresh = () => {
      if (!canLoadNow()) {
        isStale = true;
        return;
      }
      isStale = false;
      queued = true;
      clearTimeout(timer);
      timer = setTimeout(load, GROUP_MS);
    };
    refreshRef.current = refresh;

    const unsubscribe = subscribeAdminLive((message) => {
      if (message.resource === 'designer_template') {
        if (message.notify && canLoadNow()) toAnnounce.add(message.eventId);
        // A deleted template takes its entries with it
        if (message.notify || message.action === 'delete') refresh();
      } else {
        refresh();
      }
    });
    const stopLive = startAdminLive(userKey);

    const handleVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (isStale || Date.now() - lastLoad > FOCUS_REFRESH_MS) refresh();
    };
    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', handleVisible);
    refresh();

    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
      stopLive();
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', handleVisible);
    };
  }, [userKey]);

  const markRead = useCallback(async (ids) => {
    const target = ids ? new Set(ids) : null; // null = all
    setState((prev) => {
      const isHit = (n) => !n.isRead && (!target || target.has(n.id));
      const hits = prev.items.filter(isHit).length;
      return {
        items: prev.items.map((n) => (isHit(n) ? { ...n, isRead: true } : n)),
        unreadCount: target ? Math.max(0, prev.unreadCount - hits) : 0,
      };
    });
    try {
      await api.post(`${BASE}/read`, target ? { ids: [...target] } : { all: true });
    } catch {
      refreshRef.current(); // not saved: show the real state again
    }
  }, []);

  const toggleMuted = useCallback(() => {
    setIsMuted((prev) => {
      setAdminSoundMuted(userKey, !prev);
      return !prev;
    });
  }, [userKey]);

  const value = useMemo(
    () => ({ ...state, userKey, isMuted, toggleMuted, markRead }),
    [state, userKey, isMuted, toggleMuted, markRead]
  );

  return (
    <AdminNotificationsContext.Provider value={value}>{children}</AdminNotificationsContext.Provider>
  );
}
