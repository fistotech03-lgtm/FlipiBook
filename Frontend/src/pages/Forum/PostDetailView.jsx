// Frontend/src/pages/Forum/PostDetailView.jsx
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  ArrowLeft, 
  Bookmark, 
  Send 
} from 'lucide-react';
import { formatForumDate } from './utils';
import { ProfileAvatarImage } from '../../components/Settings/ProfileMedia';
import { resolveAuthorAvatar, isSameUser, getAvatarColor, getUserAvatarColor } from '../../utils/profile/profileMedia';
import { useToast } from '../../components/CustomToast';
import CustomScrollbar from '../../components/CustomScrollbar';
import TypingBubble from '../../components/common/TypingBubble';
import { useTypingIndicator } from '../../hooks/useTypingIndicator';
import forumAdminLogo from '../../assets/forum/forum_admin_logo.webp';

const formatDayLabel = (dateValue) => {
  if (!dateValue) return 'TODAY';
  const d = new Date(dateValue);
  const now = new Date();
  const isSameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (isSameDay(d, now)) return 'TODAY';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(d, yesterday)) return 'YESTERDAY';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
};

const formatBubbleTime = (dateValue) => {
  if (!dateValue) return '';
  const d = new Date(dateValue);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (isToday) return `Today at ${timeStr}`;
  const weekday = d.toLocaleDateString('en-US', { weekday: 'long' });
  return `${weekday} at ${timeStr}`;
};

export default function PostDetailView({ 
  post, 
  allPosts = [],
  onBack, 
  onAddUserComment,
  onToggleSave,
  currentUserId, 
  currentUser
}) {
  const toast = useToast();
  const [commentText, setCommentText] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const chatEndRef = useRef(null);

  // Live "admin is typing" bubble; the author's keystrokes ping the admins
  const { isOtherTyping, notifyTyping, stopTyping, hideTyping } = useTypingIndicator({
    kind: 'forum',
    id: post?.id
  });
  const threadLength = (post?.messages?.length || 0) + (post?.comments?.length || 0);
  useEffect(() => { hideTyping(); }, [threadLength]);
  useEffect(() => {
    if (isOtherTyping) chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOtherTyping]);

  const normalizedUserId = (currentUserId || '').trim().toLowerCase();
  const isSaved = Array.isArray(post?.savedBy)
    ? post.savedBy.some((e) => (e || '').trim().toLowerCase() === normalizedUserId)
    : false;

  useEffect(() => {
    if (!post?.id) return;
    window.__ACTIVE_FORUM_POST_ID__ = post.id;
    return () => {
      if (window.__ACTIVE_FORUM_POST_ID__ === post.id) {
        window.__ACTIVE_FORUM_POST_ID__ = null;
      }
    };
  }, [post?.id]);

  // Render only the selected post inside its conversation detail view
  const userGroups = useMemo(() => {
    if (!post) return [];
    const authorKey = post.author?.email || post.author?.name || 'author';
    return [
      {
        authorKey,
        author: post.author,
        createdAt: post.createdAt,
        posts: [post],
        isPrimary: true
      }
    ];
  }, [post]);

  if (!post) return null;

  const normalizedCallerEmail = String(currentUser?.emailId || currentUser?.email || currentUserId || '').trim().toLowerCase();
  const normalizedAuthorEmail = String(post.author?.email || '').trim().toLowerCase();
  const isPostAuthor = isSameUser(post.author, currentUser) ||
    Boolean(!post.author?.userID && normalizedCallerEmail && normalizedAuthorEmail && normalizedCallerEmail === normalizedAuthorEmail);
  const isAdminUser = Boolean(currentUser?.isAdmin || currentUser?.role === 'admin');
  const canReply = (isPostAuthor || isAdminUser) && !post.isLocked;

  const getThreadMessages = (postItem) => {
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
          map.set(fuKey, {
            id: fuKey,
            senderRole: 'author',
            author: fu.author,
            content: fu.question,
            createdAt: fu.createdAt
          });
        }
        if (fu.adminReply && !map.has(fu.adminReply.id || `fu-rep-${idx}`)) {
          const repKey = fu.adminReply.id || `fu-rep-${idx}`;
          map.set(repKey, {
            id: repKey,
            senderRole: 'admin',
            author: fu.adminReply.author,
            content: fu.adminReply.content,
            createdAt: fu.adminReply.createdAt
          });
        }
      });
    }
    if (Array.isArray(postItem.comments)) {
      postItem.comments.forEach((c, idx) => {
        const key = c.id || `c-${idx}`;
        if (!map.has(key)) {
          map.set(key, {
            id: key,
            senderRole: c.author?.isAdmin ? 'admin' : 'author',
            author: c.author,
            content: c.content,
            createdAt: c.createdAt
          });
        }
      });
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || isSubmittingComment) return;

    try {
      setIsSubmittingComment(true);
      const newComment = {
        content: commentText.trim(),
        author: {
          name: currentUser?.name || currentUser?.email?.split('@')[0] || 'Community Member',
          email: currentUserId,
          initials: currentUser?.name ? currentUser.name.slice(0, 2).toUpperCase() : 'ME',
          avatarColor: getUserAvatarColor(currentUser)
        }
      };

      if (onAddUserComment) {
        await onAddUserComment(post.id, newComment);
      }
      setCommentText('');
      if (toast?.showToast) toast.showToast('Reply posted successfully!', 'success');
    } catch (err) {
      console.error('Error posting comment:', err);
      if (toast?.showToast) toast.showToast('Failed to post reply', 'error');
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const threadMessages = getThreadMessages(post);

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-white rounded-xl md:rounded-[0.85vw] border border-stone-200/90 shadow-xs overflow-hidden h-[calc(100vh-210px)] md:h-full min-h-[460px] md:min-h-0 font-sans">
      {/* Top Navigation Bar (matching Admin) */}
      <div className="px-4 sm:px-5 py-3 border-b border-stone-100 flex items-center justify-between gap-3 bg-[#fafafa] shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-stone-700 hover:text-[#ec5137] transition-colors cursor-pointer"
        >
          <ArrowLeft size={16} />
          <span>Back to Discussions</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleSave && onToggleSave(post.id)}
          className="px-2.5 sm:px-3 py-1 rounded-md md:rounded-[0.4vw] border border-[#ec5137] text-[#ec5137] hover:bg-orange-50/50 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <Bookmark size={13} className={isSaved ? "fill-[#ec5137]" : ""} />
          <span>{isSaved ? 'Saved' : 'Save'}</span>
        </button>
      </div>

      {/* Original Post Header (matching Admin) */}
      <div className="px-4 sm:px-5 py-3 border-b border-stone-100 space-y-1 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-orange-50 text-[#ec5137] border border-orange-200">
            {post.moduleName || post.moduleId}
          </span>
          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 uppercase border border-stone-200">
            {post.postType || 'question'}
          </span>
          <span className="text-xs text-stone-400">
            by <strong className="text-stone-700 font-medium">{post.author?.name || 'Creator'}</strong> • {formatForumDate(post.createdAt)}
          </span>
        </div>
        <h2 className="text-sm sm:text-base font-semibold text-stone-900">
          {post.title}
        </h2>
        <p className="text-xs text-stone-500 leading-relaxed whitespace-pre-line">
          {post.description}
        </p>
      </div>

      {/* Scrollable Live Chat Area */}
      <CustomScrollbar width="5px" className="p-4 sm:p-5 bg-white space-y-[0.45vw] flex-1 min-h-0">
        {threadMessages.length === 0 ? (
          <div className="py-10 text-center text-xs text-stone-400">
            No messages yet. Send a message below or wait for FlipiBook Support Admin to reply.
          </div>
        ) : (
          threadMessages.map((msg, mIdx) => {
            const isMsgAdmin = msg.senderRole === 'admin' || msg.author?.isAdmin;
            const isMine = isAdminUser ? isMsgAdmin : (!isMsgAdmin && isSameUser(msg.author, currentUser));
            const dayLabel = formatDayLabel(msg.createdAt);
            const prevMsg = mIdx > 0 ? threadMessages[mIdx - 1] : null;
            const prevDayLabel = prevMsg ? formatDayLabel(prevMsg.createdAt) : null;
            const showDayPill = mIdx === 0 || dayLabel !== prevDayLabel;
            const prevIsAdmin = prevMsg ? (prevMsg.senderRole === 'admin' || prevMsg.author?.isAdmin) : null;
            const prevIsMine = prevMsg ? (isAdminUser ? prevIsAdmin : (!prevIsAdmin && isSameUser(prevMsg.author, currentUser))) : null;
            const isGroupStart = mIdx === 0 || prevIsMine !== isMine || showDayPill;
            const parsedDate = msg.createdAt ? new Date(msg.createdAt) : null;
            const timeStr =
              parsedDate && !Number.isNaN(parsedDate.getTime())
                ? parsedDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
                : '';
            const senderDisplayName = isMsgAdmin
              ? (msg.author?.name || 'Flipibook Admin')
              : (msg.author?.name || 'User');
            const senderInitials = msg.author?.initials || (senderDisplayName ? senderDisplayName.trim().slice(0, 2).toUpperCase() : 'U');
            const { picture: senderPicture, pictureCrop: senderPictureCrop } = isMsgAdmin
              ? { picture: null, pictureCrop: null }
              : resolveAuthorAvatar(msg.author, currentUser, isMine);

            return (
              <React.Fragment key={msg.id || mIdx}>
                {showDayPill && (
                  <div className="flex justify-center my-[0.55vw]">
                    <span className="px-[0.75vw] py-[0.15vw] rounded-full bg-gray-200/70 text-[0.62vw] font-semibold tracking-wider text-gray-500">
                      {dayLabel}
                    </span>
                  </div>
                )}
                {isMine ? (
                  <div className={`flex flex-col items-end ${isGroupStart && !showDayPill ? 'mt-[0.85vw]' : ''}`}>
                    {isGroupStart && (
                      <div className="flex items-center gap-[0.5vw] text-[0.75vw] text-gray-400 mb-[0.35vw]">
                        <span className="font-semibold text-gray-800">{senderDisplayName}</span>
                        <div className="w-[1.6vw] h-[1.6vw] rounded-full overflow-hidden bg-gray-200 border border-gray-100 flex-shrink-0">
                          {isMsgAdmin ? (
                            <img src="/Login/relicon.svg" alt={senderDisplayName} className="w-full h-full object-cover" />
                          ) : senderPicture ? (
                            <ProfileAvatarImage picture={senderPicture} crop={senderPictureCrop} alt={senderDisplayName} />
                          ) : (
                            <div
                              className="w-full h-full flex items-center justify-center text-white text-[0.62vw] font-bold uppercase"
                              style={{ backgroundColor: getAvatarColor(msg.author?.name || msg.author?.email, msg.author?.avatarColor) }}
                            >
                              {senderInitials}
                            </div>
                          )}
                        </div>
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
                        {isMsgAdmin ? (
                          <img
                            src="/Login/relicon.svg"
                            alt={senderDisplayName}
                            className="w-[1.6vw] h-[1.6vw] rounded-full object-cover flex-shrink-0 shadow-xs"
                          />
                        ) : senderPicture ? (
                          <div className="w-[1.6vw] h-[1.6vw] rounded-full overflow-hidden border border-gray-100 flex-shrink-0">
                            <ProfileAvatarImage picture={senderPicture} crop={senderPictureCrop} alt={senderDisplayName} />
                          </div>
                        ) : (
                          <div
                            className="w-[1.6vw] h-[1.6vw] rounded-full text-white flex items-center justify-center text-[0.62vw] font-bold uppercase flex-shrink-0"
                            style={{ backgroundColor: getAvatarColor(msg.author?.name || msg.author?.email, msg.author?.avatarColor) }}
                          >
                            {senderInitials}
                          </div>
                        )}
                        <span className="font-semibold text-gray-800">{senderDisplayName}</span>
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
            label="Flipibook Admin is typing"
            className="pt-[0.5vw]"
            avatar={<img src={forumAdminLogo} alt="Flipibook Admin" className="w-full h-full object-cover" />}
          />
        )}
        <div ref={chatEndRef} />
      </CustomScrollbar>

      {/* Bottom Chat Input Bar or Read-Only / Ended Banner */}
      {canReply ? (
        <form
          onSubmit={(e) => { stopTyping(); handleCommentSubmit(e); }}
          className="bg-[#fff5f2] border-t border-[#ec5137]/15 px-4 py-2.5 flex items-end gap-3 shrink-0"
        >
          <textarea
            value={commentText}
            onChange={(e) => {
              setCommentText(e.target.value);
              if (e.target.value.trim()) notifyTyping();
              else stopTyping();
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
                e.preventDefault();
                if (commentText.trim() && !isSubmittingComment) {
                  stopTyping();
                  e.currentTarget.style.height = 'auto';
                  handleCommentSubmit(e);
                }
              }
            }}
            onBlur={stopTyping}
            placeholder="Type your message here"
            rows={1}
            className="flex-1 bg-transparent text-xs sm:text-sm leading-snug text-stone-800 placeholder-stone-400 focus:outline-none resize-none py-1.5 max-h-[120px] overflow-y-auto"
          />
          <button
            type="submit"
            disabled={!commentText.trim() || isSubmittingComment}
            className="p-2 rounded-lg md:rounded-[0.55vw] text-[#ec5137] hover:bg-orange-100/70 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer shrink-0"
            title="Send message (Enter) • New line (Shift+Enter)"
          >
            <Send size={18} />
          </button>
        </form>
      ) : (
        <div className="bg-stone-50 border-t border-stone-100 px-4 py-3 text-center text-xs text-stone-500 shrink-0">
          {post.isLocked
            ? 'Conversation ended by FlipiBook Support Admin.'
            : 'Read-only view — only the post author and FlipiBook support admins can reply to this thread.'}
        </div>
      )}
    </div>
  );
}
