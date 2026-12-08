import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  Search,
  Pin,
  Lock,
  Send,
  Trash2,
  CheckCircle2,
  Clock,
  Sparkles,
  Loader2,
  RefreshCw,
  HelpCircle,
  ShieldCheck,
  ChevronDown,
  ArrowLeft
} from 'lucide-react';
import {
  getForumDiscussions,
  replyToDiscussion,
  updateDiscussionStatus,
  toggleDiscussionFlags,
  deleteDiscussion,
  getForumStats
} from '../services/adminApi';
import { useAdmin } from '../context/AdminContext';
import AdminHeaderActions from '../components/AdminHeaderActions';
import AlertModal from '../components/AlertModal';
import { ProfileAvatarImage } from '../components/profile/ProfileMedia';
import { getAvatarColor } from '../utils/profile/profileMedia';
import TypingBubble from '../components/TypingBubble';
import { useTypingIndicator } from '../hooks/useTypingIndicator';

export default function ForumModerationPage() {
  const { adminUser, showToast } = useAdmin();
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [discussions, setDiscussions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [stats, setStats] = useState(null);

  // Active reply composer & selected post view states
  const [selectedPostId, setSelectedPostId] = useState(null);
  const [activeReplyId, setActiveReplyId] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [replyStatus, setReplyStatus] = useState('answered');
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);

  const selectedPost = discussions.find((d) => d.id === selectedPostId) || null;

  // Live "author is typing" bubble; admin keystrokes ping only the post author
  const typingEndRef = useRef(null);
  const { isOtherTyping, notifyTyping, stopTyping, hideTyping } = useTypingIndicator({
    kind: 'forum',
    id: selectedPost?.id,
    toUserID: selectedPost?.author?.userID || '',
    toEmail: selectedPost?.author?.email || ''
  });
  const selectedThreadLength = (selectedPost?.messages?.length || 0) + (selectedPost?.comments?.length || 0);
  useEffect(() => { hideTyping(); }, [selectedThreadLength]);
  useEffect(() => {
    if (isOtherTyping) typingEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [isOtherTyping]);

  const getThreadMessages = (postItem) => {
    if (!postItem) return [];
    const map = new Map();
    if (Array.isArray(postItem.messages)) {
      postItem.messages.forEach((m, idx) => {
        const key = m.id || `msg-${idx}`;
        map.set(key, { ...m, id: key, senderRole: m.senderRole || (m.author?.isAdmin ? 'admin' : 'author') });
      });
    }
    if (postItem.adminReply && !map.has(postItem.adminReply.id || 'legacy-admin')) {
      const key = postItem.adminReply.id || 'legacy-admin';
      map.set(key, {
        id: key,
        senderRole: 'admin',
        author: postItem.adminReply.author,
        content: postItem.adminReply.content,
        createdAt: postItem.adminReply.createdAt || postItem.updatedAt
      });
    }
    if (Array.isArray(postItem.authorFollowUps)) {
      postItem.authorFollowUps.forEach((fu, idx) => {
        const fuKey = fu.id || `fu-${idx}`;
        if (!map.has(fuKey)) {
          map.set(fuKey, { id: fuKey, senderRole: 'author', author: fu.author, content: fu.question, createdAt: fu.createdAt });
        }
        if (fu.adminReply && !map.has(fu.adminReply.id || `fu-rep-${idx}`)) {
          const repKey = fu.adminReply.id || `fu-rep-${idx}`;
          map.set(repKey, { id: repKey, senderRole: 'admin', author: fu.adminReply.author, content: fu.adminReply.content, createdAt: fu.adminReply.createdAt });
        }
      });
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
  };

  const fetchDiscussionsList = async () => {
    try {
      setLoading(true);
      const [discRes, statsRes] = await Promise.all([
        getForumDiscussions({ search: search.trim() || undefined, status: statusFilter }),
        getForumStats()
      ]);
      setDiscussions(discRes.posts || []);
      setStats(statsRes.stats);
    } catch (err) {
      showToast(err.message || 'Failed to load discussions', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDiscussionsList();
  }, [statusFilter]);

  useEffect(() => {
    if (!selectedPostId) {
      if (typeof window !== 'undefined' && window.__ACTIVE_FORUM_POST_ID__) {
        window.__ACTIVE_FORUM_POST_ID__ = null;
      }
      return;
    }
    window.__ACTIVE_FORUM_POST_ID__ = selectedPostId;
    const poll = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const discRes = await getForumDiscussions({ search: search.trim() || undefined, status: statusFilter });
        if (Array.isArray(discRes?.posts)) {
          setDiscussions(discRes.posts);
        }
      } catch {}
    }, 3000);
    return () => {
      clearInterval(poll);
      if (typeof window !== 'undefined' && window.__ACTIVE_FORUM_POST_ID__ === selectedPostId) {
        window.__ACTIVE_FORUM_POST_ID__ = null;
      }
    };
  }, [selectedPostId, statusFilter, search]);

  const formatDayLabel = (dateValue) => {
    if (!dateValue) return 'TODAY';
    const d = new Date(dateValue);
    const now = new Date();
    const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (same(d, now)) return 'TODAY';
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (same(d, y)) return 'YESTERDAY';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
  };

  const formatBubbleTime = (dateValue) => {
    if (!dateValue) return '';
    const d = new Date(dateValue);
    const now = new Date();
    const isToday = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    if (isToday) return `Today at ${timeStr}`;
    return `${d.toLocaleDateString('en-US', { weekday: 'long' })} at ${timeStr}`;
  };

  const formatRelativeTime = (dateValue) => {
    if (!dateValue) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateValue).getTime()) / 1000));
    if (diffSec < 60) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchDiscussionsList();
  };

  const handleSendReply = async (post) => {
    if (!replyText.trim()) return;
    try {
      setIsSubmittingReply(true);
      const res = await replyToDiscussion(post.id, {
        content: replyText.trim(),
        status: replyStatus,
        author: {
          name: adminUser.name,
          email: adminUser.email,
          role: 'Official Reply',
          isAdmin: true
        }
      });

      setDiscussions((prev) =>
        prev.map((d) =>
          d.id === post.id
            ? {
                ...d,
                adminReply: res.adminReply,
                status: res.status,
                messages: res.post?.messages || [
                  ...(Array.isArray(d.messages) ? d.messages : []),
                  {
                    id: res.adminReply?.id || `msg-${Date.now()}`,
                    senderRole: 'admin',
                    author: res.adminReply?.author || { name: adminUser.name, isAdmin: true },
                    content: replyText.trim(),
                    createdAt: new Date().toISOString()
                  }
                ]
              }
            : d
        )
      );

      setReplyText('');
      setActiveReplyId(null);
      showToast('Reply sent to conversation', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to publish reply', 'error');
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const handleStatusUpdate = async (postId, newStatus) => {
    try {
      await updateDiscussionStatus(postId, newStatus);
      setDiscussions((prev) =>
        prev.map((d) => (d.id === postId ? { ...d, status: newStatus } : d))
      );
      showToast(`Status updated to ${newStatus}`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update status', 'error');
    }
  };

  const handleTogglePin = async (postId, currentPin) => {
    try {
      await toggleDiscussionFlags(postId, { isPinned: !currentPin });
      setDiscussions((prev) =>
        prev.map((d) => (d.id === postId ? { ...d, isPinned: !currentPin } : d))
      );
      showToast(!currentPin ? 'Discussion pinned to top' : 'Discussion unpinned', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to pin discussion', 'error');
    }
  };

  const handleToggleLock = async (postId, currentLock) => {
    try {
      await toggleDiscussionFlags(postId, { isLocked: !currentLock });
      setDiscussions((prev) =>
        prev.map((d) =>
          d.id === postId
            ? { ...d, isLocked: !currentLock, status: !currentLock ? 'answered' : d.status }
            : d
        )
      );
      showToast(!currentLock ? 'Conversation ended' : 'Conversation reopened', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to lock discussion', 'error');
    }
  };

  const handleDeleteDiscussion = (postId, title) => {
    setDeleteTarget({ postId, title });
  };

  const confirmDeleteDiscussion = async () => {
    if (!deleteTarget) return;
    const { postId } = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteDiscussion(postId);
      setDiscussions((prev) => prev.filter((d) => d.id !== postId));
      showToast('Discussion post deleted', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to delete discussion', 'error');
    }
  };

  return (
    <div className={`w-full font-sans text-slate-800 antialiased ${selectedPost ? '' : 'space-y-[1.1vw] pb-[2vw]'}`}>
      {!selectedPost && (
        <>
          {/* Top Header */}
          <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            Developer &amp; Community Forum
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Publish verified official answers, pin announcements, and manage feedback status.
          </p>
        </div>

        <div className="flex items-center gap-[0.65vw]">
          <button
            onClick={fetchDiscussionsList}
            disabled={loading}
            className="inline-flex items-center gap-[0.35vw] px-[0.85vw] py-[0.42vw] bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-950 border border-slate-300 rounded-[0.45vw] text-[0.74vw] font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-[0.85vw] h-[0.85vw] text-slate-600 ${loading ? 'animate-spin text-[#F05338]' : ''}`} />
            <span>Refresh</span>
          </button>
          <AdminHeaderActions />
        </div>
      </div>

      {/* Metric Cards Row (matching LeadFormAnalytics) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-[0.8vw]">
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow">
          <p className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">{stats?.total || 0}</p>
          <p className="text-[0.74vw] font-medium text-slate-600 mt-[0.15vw]">Total Discussions</p>
        </div>
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow">
          <p className="text-[1.45vw] font-semibold text-amber-600 leading-tight tracking-tight">{stats?.awaitingAdmin || 0}</p>
          <p className="text-[0.74vw] font-medium text-amber-700 mt-[0.15vw]">Awaiting Admin</p>
        </div>
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow">
          <p className="text-[1.45vw] font-semibold text-[#F05338] leading-tight tracking-tight">{stats?.underReview || 0}</p>
          <p className="text-[0.74vw] font-medium text-[#F05338] mt-[0.15vw]">Under Review</p>
        </div>
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow">
          <p className="text-[1.45vw] font-semibold text-emerald-600 leading-tight tracking-tight">{stats?.answered || 0}</p>
          <p className="text-[0.74vw] font-medium text-emerald-700 mt-[0.15vw]">Answered &amp; Solved</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[0.9vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-wrap items-center justify-between gap-[0.8vw]">
        {/* Search */}
        <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-[15vw] max-w-[24vw]">
          <Search className="absolute left-[0.8vw] top-1/2 -translate-y-1/2 w-[0.95vw] h-[0.95vw] text-[#F05338] pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search discussions by topic or author..."
            className="w-full pl-[2.4vw] pr-[0.8vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all shadow-xs"
          />
        </form>

        {/* Filter Pills */}
        <div className="flex items-center gap-[0.4vw] flex-wrap">
          {['all', 'unanswered', 'answered', 'under_review', 'planned'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-[0.85vw] py-[0.4vw] rounded-[0.5vw] text-[0.74vw] font-medium capitalize transition cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#F05338] text-white shadow-xs'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 shadow-xs'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>
        </>
      )}

      {/* Discussion Feed OR Selected Post Conversation View */}
      <div className="space-y-[0.8vw]">
        {loading ? (
          <div className="py-[4vw] text-center bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            <Loader2 className="animate-spin text-[#F05338] mx-auto mb-[0.5vw]" size="1.5vw" />
            <p className="text-[0.76vw] font-medium text-slate-600">Loading forum inquiries...</p>
          </div>
        ) : selectedPost ? (
          (() => {
            const post = selectedPost;
            const thread = getThreadMessages(post);
            return (
              <div className="bg-white rounded-[0.85vw] border border-gray-200 shadow-xs overflow-hidden flex flex-col h-[calc(100vh-4.2vw)] min-h-[440px]">
                {/* Top Navigation Bar */}
                <div className="px-[1.2vw] py-[0.75vw] border-b border-gray-100 flex flex-wrap items-center justify-between gap-[0.8vw] bg-[#fafafa] shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPostId(null);
                      setReplyText('');
                    }}
                    className="inline-flex items-center gap-[0.4vw] text-[0.8vw] font-semibold text-gray-700 hover:text-[#ec5137] transition cursor-pointer"
                  >
                    <ArrowLeft size="0.95vw" />
                    <span>Back to Discussions</span>
                  </button>

                  <div className="flex items-center gap-[0.45vw]">
                    <select
                      value={post.status}
                      onChange={(e) => handleStatusUpdate(post.id, e.target.value)}
                      className="text-[0.72vw] font-medium bg-white border border-gray-200 rounded-[0.4vw] px-[0.6vw] py-[0.3vw] text-gray-700 outline-none cursor-pointer"
                    >
                      <option value="awaiting_admin">Awaiting Admin</option>
                      <option value="answered">Answered</option>
                      <option value="under_review">Under Review</option>
                      <option value="planned">Planned</option>
                      <option value="implemented">Implemented</option>
                      <option value="declined">Declined</option>
                    </select>

                    <button
                      onClick={() => handleToggleLock(post.id, post.isLocked)}
                      className={`inline-flex items-center gap-[0.3vw] px-[0.7vw] py-[0.32vw] rounded-[0.4vw] border text-[0.72vw] font-medium transition cursor-pointer ${
                        post.isLocked
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100'
                      }`}
                    >
                      <Lock size="0.8vw" />
                      <span>{post.isLocked ? 'Reopen Conversation' : 'End Conversation'}</span>
                    </button>

                    <button
                      onClick={() => handleDeleteDiscussion(post.id, post.title)}
                      title="Delete discussion"
                      className="p-[0.35vw] rounded-[0.4vw] text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <Trash2 size="0.9vw" />
                    </button>
                  </div>
                </div>

                {/* Original Post Header */}
                <div className="px-[1.2vw] py-[0.85vw] border-b border-gray-100 space-y-[0.35vw] shrink-0">
                  <div className="flex items-center gap-[0.5vw] flex-wrap">
                    <span className="text-[0.68vw] font-medium px-[0.55vw] py-[0.12vw] rounded-full bg-orange-50 text-[#ec5137] border border-orange-200">
                      {post.moduleName || post.moduleId}
                    </span>
                    <span className="text-[0.66vw] font-medium px-[0.55vw] py-[0.12vw] rounded-full bg-gray-100 text-gray-600 uppercase border border-gray-200">
                      {post.postType}
                    </span>
                    <span className="text-[0.74vw] text-gray-500">
                      by <strong className="text-gray-800">{post.author?.name || 'User'}</strong> ({post.author?.email}) • {new Date(post.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <h2 className="text-[1.05vw] font-semibold text-gray-900">{post.title}</h2>
                  <p className="text-[0.8vw] text-gray-600 leading-relaxed whitespace-pre-line">{post.description}</p>
                </div>

                {/* Reference-style Live Chat Area */}
                <div className="p-[1.2vw] bg-white space-y-[0.45vw] flex-1 min-h-0 overflow-y-auto">
                  {thread.length === 0 ? (
                    <div className="py-[2.5vw] text-center text-[0.76vw] text-gray-400">
                      No messages yet. Send the first admin reply below to start the conversation.
                    </div>
                  ) : (
                    thread.map((msg, mIdx) => {
                      const isMsgAdmin = msg.senderRole === 'admin' || msg.author?.isAdmin;
                      const dayLabel = formatDayLabel(msg.createdAt);
                      const prevMsg = mIdx > 0 ? thread[mIdx - 1] : null;
                      const prevDayLabel = prevMsg ? formatDayLabel(prevMsg.createdAt) : null;
                      const showDayPill = mIdx === 0 || dayLabel !== prevDayLabel;
                      const prevIsAdmin = prevMsg ? (prevMsg.senderRole === 'admin' || prevMsg.author?.isAdmin) : null;
                      const isGroupStart = mIdx === 0 || prevIsAdmin !== isMsgAdmin || showDayPill;
                      const parsedDate = msg.createdAt ? new Date(msg.createdAt) : null;
                      const timeStr =
                        parsedDate && !Number.isNaN(parsedDate.getTime())
                          ? parsedDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
                          : '';
                      const senderName = isMsgAdmin
                        ? (msg.author?.name || 'Flipibook Admin')
                        : (msg.author?.name || post.author?.name || 'User');
                      const initials = msg.author?.initials || (senderName ? senderName.trim().slice(0, 2).toUpperCase() : 'AU');
                      const userPicture = msg.author?.picture || post.author?.picture || null;
                      const userPictureCrop = msg.author?.picture ? (msg.author?.pictureCrop || null) : (post.author?.pictureCrop || null);

                      return (
                        <React.Fragment key={msg.id || mIdx}>
                          {showDayPill && (
                            <div className="flex justify-center my-[0.55vw]">
                              <span className="px-[0.75vw] py-[0.15vw] rounded-full bg-gray-200/70 text-[0.62vw] font-semibold tracking-wider text-gray-500">
                                {dayLabel}
                              </span>
                            </div>
                          )}
                          {isMsgAdmin ? (
                            <div className={`flex flex-col items-end ${isGroupStart && !showDayPill ? 'mt-[0.85vw]' : ''}`}>
                              {isGroupStart && (
                                <div className="flex items-center gap-[0.5vw] text-[0.75vw] text-gray-400 mb-[0.35vw]">
                                  <span className="font-semibold text-gray-800">{senderName}</span>
                                  <img
                                    src="/Logo/flipibook.svg"
                                    alt={senderName}
                                    className="w-[1.6vw] h-[1.6vw] rounded-full object-cover shrink-0 shadow-xs"
                                  />
                                </div>
                              )}
                              <div
                                className={`max-w-[75%] min-w-[7vw] bg-[#F5F5F7] text-gray-800 text-[0.8vw] px-[1vw] pt-[0.8vw] pb-[0.55vw] rounded-[0.75vw] ${
                                  isGroupStart ? 'rounded-tr-none' : ''
                                } leading-relaxed font-normal whitespace-pre-wrap shadow-2xs`}
                              >
                                <div>{msg.content}</div>
                                {timeStr && (
                                  <div className="text-[0.62vw] text-gray-400 text-right mt-[0.2vw] leading-none">
                                    {timeStr}
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className={`flex flex-col items-start max-w-[85%] ${isGroupStart && !showDayPill ? 'mt-[0.85vw]' : ''}`}>
                              {isGroupStart && (
                                <div className="flex items-center gap-[0.5vw] text-[0.75vw] text-gray-400 mb-[0.35vw]">
                                  {userPicture ? (
                                    <div className="w-[1.6vw] h-[1.6vw] rounded-full overflow-hidden border border-gray-100 shrink-0"><ProfileAvatarImage picture={userPicture} crop={userPictureCrop} alt={senderName} /></div>
                                  ) : (
                                    <div
                                      className="w-[1.6vw] h-[1.6vw] rounded-full text-white flex items-center justify-center text-[0.62vw] font-bold uppercase shrink-0"
                                      style={{ backgroundColor: getAvatarColor(msg.author?.name || msg.author?.email, msg.author?.avatarColor) }}
                                    >
                                      {initials}
                                    </div>
                                  )}
                                  <span className="font-semibold text-gray-800">{senderName}</span>
                                </div>
                              )}
                              <div
                                className={`bg-[#FFF5F3] border border-red-50 text-gray-800 text-[0.8vw] px-[1vw] pt-[0.8vw] pb-[0.55vw] rounded-[0.75vw] ${
                                  isGroupStart ? 'rounded-tl-none' : ''
                                } leading-relaxed font-normal whitespace-pre-wrap shadow-2xs inline-block min-w-[7vw] max-w-full`}
                              >
                                <div>{msg.content}</div>
                                {timeStr && (
                                  <div className="text-[0.62vw] text-gray-400 text-right mt-[0.2vw] leading-none">
                                    {timeStr}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                  {isOtherTyping && !post.isLocked && (
                    <TypingBubble
                      label={`${post.author?.name || 'User'} is typing`}
                      className="pt-[0.5vw]"
                      avatar={
                        post.author?.picture ? (
                          <ProfileAvatarImage picture={post.author.picture} crop={post.author.pictureCrop || null} alt={post.author?.name || 'User'} />
                        ) : (
                          <div className="w-full h-full text-white flex items-center justify-center text-[0.62vw] font-bold uppercase" style={{ backgroundColor: getAvatarColor(post.author?.name || post.author?.email, post.author?.avatarColor) }}>
                            {(post.author?.name || 'U').trim().slice(0, 2).toUpperCase()}
                          </div>
                        )
                      }
                    />
                  )}
                  <div ref={typingEndRef} />
                </div>

                {/* Bottom Chat Composer or Ended Banner */}
                {post.isLocked ? (
                  <div className="px-[1.2vw] py-[0.9vw] bg-rose-50/60 border-t border-rose-100 text-center text-[0.76vw] text-rose-600 font-medium">
                    Conversation ended — replies are disabled. Click &ldquo;Reopen Conversation&rdquo; above to resume.
                  </div>
                ) : (
                  <div className="px-[1.1vw] py-[0.7vw] bg-[#fff5f2] border-t border-[#ec5137]/15 flex items-end gap-[0.7vw]">
                    <textarea
                      rows={1}
                      value={replyText}
                      onChange={(e) => {
                        setReplyText(e.target.value);
                        if (e.target.value.trim()) notifyTyping();
                        else stopTyping();
                        e.target.style.height = 'auto';
                        e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                      }}
                      onBlur={stopTyping}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
                          e.preventDefault();
                          if (replyText.trim() && !isSubmittingReply) {
                            e.currentTarget.style.height = 'auto';
                            stopTyping();
                            handleSendReply(post);
                          }
                        }
                      }}
                      placeholder="Type your message here"
                      className="flex-1 py-[0.45vw] text-[0.8vw] leading-snug bg-transparent focus:outline-none text-gray-800 placeholder-gray-400 resize-none max-h-[120px] overflow-y-auto"
                    />
                    <button
                      type="button"
                      onClick={() => { stopTyping(); handleSendReply(post); }}
                      disabled={!replyText.trim() || isSubmittingReply}
                      className="p-[0.5vw] rounded-[0.55vw] text-[#ec5137] hover:bg-orange-100/70 transition cursor-pointer disabled:opacity-40 shrink-0"
                      title="Send reply (Enter) • New line (Shift+Enter)"
                    >
                      <Send size="1.05vw" />
                    </button>
                  </div>
                )}
              </div>
            );
          })()
        ) : discussions.length === 0 ? (
          <div className="py-[3vw] text-center bg-white rounded-[0.75vw] border border-slate-200/90 p-[1.5vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            <MessageSquare size="2vw" className="mx-auto text-slate-300 mb-[0.4vw]" />
            <p className="text-[0.84vw] font-medium text-slate-800">No discussions found matching criteria</p>
          </div>
        ) : (
          discussions.map((post) => {
            const thread = getThreadMessages(post);
            const lastMsg = thread.length > 0 ? thread[thread.length - 1] : null;
            const authorName = post.author?.name || 'User';
            const authorInitials = post.author?.initials || authorName.trim().slice(0, 2).toUpperCase();
            const authorPicture = post.author?.picture || null;
            const authorPictureCrop = post.author?.pictureCrop || null;
            const lastIsAdmin = lastMsg ? (lastMsg.senderRole === 'admin' || lastMsg.author?.isAdmin) : false;
            const lastSenderName = lastMsg?.author?.name || (lastIsAdmin ? 'Flipibook Admin' : authorName);
            const lastInitials = lastMsg?.author?.initials || (lastSenderName ? lastSenderName.trim().slice(0, 2).toUpperCase() : 'AD');
            const lastPicture = lastIsAdmin ? null : (lastMsg?.author?.picture || null);
            const lastPictureCrop = lastIsAdmin ? null : (lastMsg?.author?.pictureCrop || null);

            return (
              <div
                key={post.id}
                onClick={() => {
                  setSelectedPostId(post.id);
                  setReplyText('');
                }}
                className="bg-white rounded-[0.9vw] border border-gray-200/80 p-[1.15vw] shadow-2xs hover:shadow-xs hover:border-gray-300 transition cursor-pointer space-y-[0.85vw]"
              >
                {/* Top Row: Avatar + Title/Description/Meta + Right Badges & Actions */}
                <div className="flex items-start justify-between gap-[0.8vw]">
                  <div className="flex items-start gap-[0.75vw] min-w-0 flex-1">
                    {authorPicture ? (
                      <div className="w-[2.1vw] h-[2.1vw] rounded-full overflow-hidden border border-gray-100 shrink-0 mt-[0.1vw]"><ProfileAvatarImage picture={authorPicture} crop={authorPictureCrop} alt={authorName} /></div>
                    ) : (
                      <div className="w-[2.1vw] h-[2.1vw] rounded-full text-white flex items-center justify-center font-bold text-[0.76vw] shrink-0 mt-[0.1vw]" style={{ backgroundColor: getAvatarColor(authorName || post.author?.email, post.author?.avatarColor) }}>
                        {authorInitials}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[0.95vw] font-semibold text-[#ec5137] leading-snug">
                        {post.title}
                      </h3>
                      <p className="mt-[0.2vw] text-[0.78vw] text-gray-500 leading-relaxed font-normal line-clamp-2">
                        {post.description}
                      </p>
                      <div className="flex items-center gap-[0.6vw] mt-[0.5vw] text-[0.72vw] text-gray-400 flex-wrap">
                        <span className="text-gray-600 font-normal">{authorName}</span>
                        <span>{formatRelativeTime(post.createdAt)}</span>
                        <span className="px-[0.65vw] py-[0.12vw] rounded-full bg-[#EEF4FF] text-[#2563EB] font-medium text-[0.68vw]">
                          {post.moduleName || post.moduleId}
                        </span>
                        {post.isLocked && (
                          <span className="px-[0.55vw] py-[0.12vw] rounded-full bg-rose-50 text-rose-600 font-medium text-[0.68vw] border border-rose-200">
                            Ended
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Type badge + reply count + End/Delete actions */}
                  <div className="flex items-center gap-[0.5vw] shrink-0" onClick={(e) => e.stopPropagation()}>
                    <span className={`px-[0.6vw] py-[0.15vw] rounded-full text-[0.68vw] font-medium border ${
                      post.postType === 'suggestion'
                        ? 'bg-[#FFF8DF] text-[#D97706] border-[#FDE68A]'
                        : 'bg-blue-50 text-blue-600 border-blue-200'
                    }`}>
                      {post.postType === 'suggestion' ? 'Suggestions' : 'Questions'}
                    </span>

                    <span className="inline-flex items-center gap-[0.25vw] text-[0.74vw] text-gray-500 px-[0.3vw]">
                      <MessageSquare size="0.85vw" className="text-[#ec5137]" />
                      <span>{thread.length}</span>
                    </span>

                    <button
                      onClick={() => handleToggleLock(post.id, post.isLocked)}
                      title={post.isLocked ? 'Reopen conversation' : 'End conversation'}
                      className={`inline-flex items-center gap-[0.25vw] px-[0.55vw] py-[0.25vw] rounded-[0.4vw] border text-[0.68vw] font-medium transition cursor-pointer ${
                        post.isLocked
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100'
                      }`}
                    >
                      <Lock size="0.72vw" />
                      <span>{post.isLocked ? 'Reopen' : 'End'}</span>
                    </button>

                    <button
                      onClick={() => handleDeleteDiscussion(post.id, post.title)}
                      title="Delete discussion"
                      className="p-[0.3vw] rounded-[0.4vw] text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <Trash2 size="0.85vw" />
                    </button>
                  </div>
                </div>

                {/* Last Conversation Message Preview (like Client PostCard) */}
                {lastMsg && (
                  <div className="ml-[2.85vw] border-t border-gray-100 pt-[0.75vw] flex items-start gap-[0.65vw]">
                    {lastIsAdmin ? (
                      <img
                        src="/Logo/flipibook.svg"
                        alt={lastSenderName}
                        className="w-[1.7vw] h-[1.7vw] rounded-full object-cover shrink-0 mt-[0.05vw]"
                      />
                    ) : lastPicture ? (
                      <div className="w-[1.7vw] h-[1.7vw] rounded-full overflow-hidden border border-gray-100 shrink-0 mt-[0.05vw]"><ProfileAvatarImage picture={lastPicture} crop={lastPictureCrop} alt={lastSenderName} /></div>
                    ) : (
                      <div
                        className="w-[1.7vw] h-[1.7vw] rounded-full text-white flex items-center justify-center font-bold text-[0.65vw] shrink-0 mt-[0.05vw]"
                        style={{ backgroundColor: getAvatarColor(lastSenderName, lastMsg?.author?.avatarColor || post.author?.avatarColor) }}
                      >
                        {lastInitials}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.78vw] text-gray-700 leading-relaxed truncate">
                        {lastMsg.content}
                      </p>
                      <div className="flex items-center gap-[0.5vw] mt-[0.15vw] text-[0.68vw] text-gray-400">
                        <span>{lastSenderName}</span>
                        <span>{formatRelativeTime(lastMsg.createdAt)}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <AlertModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteDiscussion}
        type="danger"
        title="Delete Discussion"
        message={deleteTarget ? `Are you sure you want to delete "${deleteTarget.title}"? This action cannot be undone.` : ''}
        showCancel
        confirmText="Delete"
        cancelText="Cancel"
      />
    </div>
  );
}
