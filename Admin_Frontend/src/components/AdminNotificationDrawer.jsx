import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, MessageSquare, LifeBuoy, CheckCheck, BellOff, LayoutTemplate, Volume2, VolumeX } from 'lucide-react';
import { getForumDiscussions, getAdminTickets } from '../services/adminApi';
import { useAdmin } from '../context/AdminContext';
import { useAdminNotifications } from '../context/AdminNotificationsContext';
import { useDesignerTemplates } from '../context/DesignerTemplatesContext';
import { openFrontendPageEditor } from '../utils/editorRedirect';
import { getNotificationByline } from '../utils/templateNotificationText';
import { playAdminNotificationSound } from '../utils/adminNotificationSound';

const getTemplateRoute = ({ audience, type, templateId, bookVId }) => {
  if (audience !== 'designer') return `/templates/${templateId}`;
  if (type.startsWith('corrections_') || type === 'template_reopened') {
    return `/designer/editor/default/${encodeURIComponent(bookVId)}`;
  }
  return ['template_approved', 'template_published', 'template_unpublished'].includes(type)
    ? '/designer/approved-templates'
    : '/designer/my-templates';
};

const formatRelativeTime = (dateValue) => {
  if (!dateValue) return '';
  const ts = new Date(dateValue).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
};

const isTodayDate = (dateValue) => {
  if (!dateValue) return true;
  const d = new Date(dateValue);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
};

export default function AdminNotificationDrawer({
  isOpen,
  onClose,
  onUnreadCountChange,
}) {
  const navigate = useNavigate();
  const { adminUser } = useAdmin();
  const {
    items: templateItems,
    unreadCount: templateUnreadCount,
    markRead: markTemplatesRead,
    isMuted,
    toggleMuted,
    userKey,
  } = useAdminNotifications();
  const { templates } = useDesignerTemplates();
  const [items, setItems] = useState([]);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'unread'
  const knownIdsRef = useRef(new Set());
  const hasLoadedInitialRef = useRef(false);
  const [readIds, setReadIds] = useState(() => {
    try {
      const key = `admin_read_notifs_${adminUser?.userId || 'admin'}`;
      const saved = localStorage.getItem(key);
      return new Set(saved ? JSON.parse(saved) : []);
    } catch {
      return new Set();
    }
  });

  const persistReadIds = useCallback(
    (nextSet) => {
      try {
        const key = `admin_read_notifs_${adminUser?.userId || 'admin'}`;
        localStorage.setItem(key, JSON.stringify(Array.from(nextSet)));
      } catch {
        // Ignore storage errors
      }
    },
    [adminUser?.userId]
  );

  const fetchAdminNotifications = useCallback(async () => {
    if (!adminUser) return;
    try {
      const [forumRes, ticketRes] = await Promise.allSettled([
        getForumDiscussions({ status: 'awaiting_admin', limit: 15 }),
        getAdminTickets({ status: 'open', limit: 15 }),
      ]);

      const combined = [];

      const forumPostsList = forumRes.status === 'fulfilled'
        ? (forumRes.value?.posts || forumRes.value?.data || [])
        : [];
      if (Array.isArray(forumPostsList)) {
        forumPostsList.forEach((post) => {
          const ts = post.updatedAt || post.createdAt || new Date().toISOString();
          const authorLabel = typeof post.author === 'string'
            ? post.author
            : (post.author?.name || post.author?.email || 'User');
          combined.push({
            id: `forum-${post.id || post._id}-${new Date(ts).getTime()}`,
            type: 'forum',
            title: post.title || 'Forum discussion awaiting admin reply',
            detail: `${authorLabel} • ${post.moduleName || post.moduleId || 'Forum'}`,
            time: formatRelativeTime(ts),
            timestamp: new Date(ts).getTime() || Date.now(),
            group: isTodayDate(ts) ? 'Today' : 'Earlier',
            route: '/forum',
          });
        });
      }

      if (ticketRes.status === 'fulfilled' && Array.isArray(ticketRes.value?.data)) {
        ticketRes.value.data.forEach((ticket) => {
          const messages = Array.isArray(ticket.messages) ? ticket.messages : [];
          const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
          const isLastFromAdmin = lastMsg && ['admin', 'agent', 'staff'].includes(String(lastMsg.sender || '').toLowerCase());
          if (isLastFromAdmin) return;

          const ticketKey = ticket.id || ticket._id;
          const ts = lastMsg?.createdAt || ticket.updatedAt || ticket.createdAt || new Date().toISOString();
          combined.push({
            id: `ticket-${ticketKey}-${new Date(ts).getTime()}`,
            type: 'ticket',
            title: ticket.subject || `Support Ticket #${ticket.id}`,
            detail: `${ticket.requester?.name || ticket.requester?.email || 'User'} • ${ticket.department || ticket.moduleName || ticket.module || 'Support'}`,
            time: formatRelativeTime(ts),
            timestamp: new Date(ts).getTime() || Date.now(),
            group: isTodayDate(ts) ? 'Today' : 'Earlier',
            route: `/tickets?ticket=${encodeURIComponent(String(ticketKey))}`,
          });
        });
      }

      combined.sort((a, b) => b.timestamp - a.timestamp);

      if (!hasLoadedInitialRef.current) {
        combined.forEach((item) => knownIdsRef.current.add(item.id));
        hasLoadedInitialRef.current = true;
      } else {
        const newlyArrived = combined.filter((item) => !knownIdsRef.current.has(item.id));
        newlyArrived.forEach((item) => knownIdsRef.current.add(item.id));
        const activeForumId = typeof window !== 'undefined' ? window.__ACTIVE_FORUM_POST_ID__ : null;
        const activeTicketId = typeof window !== 'undefined' ? window.__ACTIVE_ADMIN_TICKET_ID__ : null;
        const alertable = newlyArrived.filter(
          (item) =>
            !(activeForumId && item.type === 'forum' && item.id.startsWith(`forum-${activeForumId}-`)) &&
            !(activeTicketId && item.type === 'ticket' && item.id.startsWith(`ticket-${activeTicketId}-`))
        );
        if (alertable.length > 0) {
          playAdminNotificationSound(alertable[0].id, userKey);
        }
      }

      setItems(combined);
    } catch {
      // Ignore background fetch errors
    }
  }, [adminUser, userKey]);

  useEffect(() => {
    fetchAdminNotifications();
    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchAdminNotifications();
      }
    }, 10000);
    return () => clearInterval(intervalId);
  }, [fetchAdminNotifications]);

  useEffect(() => {
    if (isOpen) {
      fetchAdminNotifications();
    }
  }, [isOpen, fetchAdminNotifications]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const notifications = useMemo(
    () =>
      [
        ...items.map((item) => ({ ...item, unread: !readIds.has(item.id) })),
        ...templateItems.map((n) => ({
          id: n.id,
          type: 'template',
          title: n.title,
          detail: n.message,
          byline: getNotificationByline(n),
          time: formatRelativeTime(n.createdAt),
          timestamp: new Date(n.createdAt).getTime() || 0,
          group: isTodayDate(n.createdAt) ? 'Today' : 'Earlier',
          route: getTemplateRoute(n),
          bookVId: n.bookVId,
          unread: !n.isRead,
        })),
      ].sort((a, b) => b.timestamp - a.timestamp),
    // isOpen: the "5m ago" texts are worked out again when the drawer opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, readIds, templateItems, isOpen]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.unread && n.type !== 'template').length + templateUnreadCount,
    [notifications, templateUnreadCount]
  );

  useEffect(() => {
    if (typeof onUnreadCountChange === 'function') {
      onUnreadCountChange(unreadCount);
    }
  }, [unreadCount, onUnreadCountChange]);

  const filteredNotifications = useMemo(() => {
    if (activeTab === 'unread') {
      return notifications.filter((n) => n.unread);
    }
    return notifications;
  }, [notifications, activeTab]);

  const grouped = useMemo(() => {
    const today = filteredNotifications.filter((n) => n.group === 'Today');
    const earlier = filteredNotifications.filter((n) => n.group !== 'Today');
    return { today, earlier };
  }, [filteredNotifications]);

  const handleMarkAllAsRead = () => {
    if (templateUnreadCount > 0) markTemplatesRead();
    const next = new Set(readIds);
    items.forEach((item) => next.add(item.id));
    setReadIds(next);
    persistReadIds(next);
  };

  const handleItemClick = (item) => {
    if (item.unread && item.type === 'template') {
      markTemplatesRead([item.id]);
    } else if (item.unread) {
      const next = new Set(readIds);
      next.add(item.id);
      setReadIds(next);
      persistReadIds(next);
    }
    if (onClose) onClose();
    // With the template's own page size and folder when it is in the loaded list
    const template = item.route?.startsWith('/designer/editor')
      ? templates.find((t) => t.bookVId === item.bookVId)
      : null;
    if (template) openFrontendPageEditor(template, { isNew: false, navigate });
    else if (item.route) navigate(item.route);
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
      />

      {/* Slide-in Drawer */}
      <aside
        className="fixed top-0 right-0 z-50 h-screen w-[26vw] min-w-[22.22vw] max-w-[29.17vw] bg-white shadow-2xl border-l border-gray-200 flex flex-col select-none animate-in slide-in-from-right duration-200"
        aria-label="Admin Notifications"
      >
        {/* Header */}
        <div className="px-[1.39vw] py-[1.11vw] border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-[0.69vw]">
            <h2 className="text-[1.1vw] font-semibold text-gray-900">Notifications</h2>
            {unreadCount > 0 && (
              <span className="px-[0.56vw] py-0.5 rounded-full text-[0.76vw] font-semibold bg-[#ec5137]/10 text-[#ec5137]">
                {unreadCount} new
              </span>
            )}
          </div>
          <div className="flex items-center gap-[0.28vw]">
            <button
              type="button"
              onClick={toggleMuted}
              className="p-[0.42vw] rounded-[0.55vw] text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
              aria-label="Notification sound"
              aria-pressed={!isMuted}
              title={isMuted ? 'Sound is off' : 'Sound is on'}
            >
              {isMuted ? (
                <VolumeX className="w-[1.11vw] h-[1.11vw]" />
              ) : (
                <Volume2 className="w-[1.11vw] h-[1.11vw]" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-[0.42vw] rounded-[0.55vw] text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition cursor-pointer"
              aria-label="Close notifications"
            >
              <X className="w-[1.11vw] h-[1.11vw]" />
            </button>
          </div>
        </div>

        {/* Tabs & Mark All */}
        <div className="px-[1.39vw] py-[0.69vw] border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
          <div className="flex items-center gap-[0.28vw] bg-gray-100 p-0.5 rounded-[0.55vw]">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-[0.83vw] py-[0.28vw] rounded-[0.4vw] text-[0.8vw] font-medium transition cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-white text-gray-900 shadow-2xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('unread')}
              className={`px-[0.83vw] py-[0.28vw] rounded-[0.4vw] text-[0.8vw] font-medium transition cursor-pointer ${
                activeTab === 'unread'
                  ? 'bg-white text-gray-900 shadow-2xs'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              Unread
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllAsRead}
              className="inline-flex items-center gap-[0.28vw] text-[0.8vw] font-medium text-[#ec5137] hover:text-[#d6452d] cursor-pointer transition"
            >
              <CheckCheck className="w-[0.97vw] h-[0.97vw]" />
              <span>Mark all as read</span>
            </button>
          )}
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
          {filteredNotifications.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-[1.67vw] py-[3.33vw]">
              <div className="w-[3.06vw] h-[3.06vw] rounded-full bg-gray-100 flex items-center justify-center text-gray-400 mb-[0.83vw]">
                <BellOff className="w-[1.39vw] h-[1.39vw]" />
              </div>
              <p className="text-[0.95vw] font-medium text-gray-800">No notifications</p>
              <p className="text-[0.8vw] text-gray-400 mt-[0.28vw]">
                {activeTab === 'unread'
                  ? "You're all caught up on unread alerts."
                  : 'Template updates, pending forum posts and open support tickets will appear here.'}
              </p>
            </div>
          ) : (
            <>
              {[
                { label: 'Today', list: grouped.today },
                { label: 'Earlier', list: grouped.earlier },
              ].map(
                (section) =>
                  section.list.length > 0 && (
                    <div key={section.label} className="py-[0.56vw]">
                      <div className="px-[1.39vw] py-[0.42vw] text-[0.76vw] font-semibold uppercase tracking-wider text-gray-400">
                        {section.label}
                      </div>
                      {section.list.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleItemClick(item)}
                          className={`w-full text-left px-[1.39vw] py-[0.83vw] flex items-start gap-[0.83vw] hover:bg-gray-50 transition cursor-pointer ${
                            item.unread ? 'bg-orange-50/35' : ''
                          }`}
                        >
                          <div
                            className={`w-[2.5vw] h-[2.5vw] rounded-full flex items-center justify-center shrink-0 border ${
                              item.type === 'forum'
                                ? 'bg-amber-50 border-amber-200 text-amber-600'
                                : item.type === 'template'
                                ? 'bg-blue-50 border-blue-200 text-blue-600'
                                : 'bg-[#fff1ee] border-[#fecaca] text-[#ec5137]'
                            }`}
                          >
                            {item.type === 'forum' ? (
                              <MessageSquare className="w-[1.11vw] h-[1.11vw]" />
                            ) : item.type === 'template' ? (
                              <LayoutTemplate className="w-[1.11vw] h-[1.11vw]" />
                            ) : (
                              <LifeBuoy className="w-[1.11vw] h-[1.11vw]" />
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-[0.56vw]">
                              <p className="text-[0.8vw] font-semibold text-gray-900 line-clamp-1">
                                {item.title}
                              </p>
                              <span className="text-[0.69vw] text-gray-400 shrink-0">
                                {item.time}
                              </span>
                            </div>
                            <p className="text-[0.76vw] text-gray-500 mt-0.5 line-clamp-2">
                              {item.detail}
                            </p>
                            {item.byline && (
                              <p className="text-[0.72vw] font-medium text-gray-700 mt-[0.2vw] truncate" title={item.byline}>
                                {item.byline}
                              </p>
                            )}
                          </div>

                          {item.unread && (
                            <span className="w-[0.56vw] h-[0.56vw] rounded-full bg-[#ec5137] shrink-0 mt-[0.42vw]" />
                          )}
                        </button>
                      ))}
                    </div>
                  )
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
