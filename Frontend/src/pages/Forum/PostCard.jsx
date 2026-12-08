// Frontend/src/pages/Forum/PostCard.jsx
import React from 'react';
import { 
  Bookmark, 
  Eye,
  HelpCircle
} from 'lucide-react';
import { Icon } from '@iconify/react';
import { formatForumDate } from './utils';
import { ProfileAvatarImage } from '../../components/Settings/ProfileMedia';
import { resolveAuthorAvatar, isSameUser, getAvatarColor } from '../../utils/profile/profileMedia';
import forumAdminLogo from '../../assets/forum/forum_admin_logo.webp';

export default function PostCard({ 
  group, 
  post: singlePost,
  onSelectPost,
  onToggleSave,
  currentUserId,
  currentUser
}) {
  // Normalize whether passed as group or single post
  const postsList = group ? group.posts : [singlePost];
  const primaryPost = postsList[0];
  if (!primaryPost) return null;

  const normalizedUserId = (currentUserId || '').trim().toLowerCase();
  const isBookmarked = Array.isArray(primaryPost.savedBy)
    ? primaryPost.savedBy.some((e) => (e || '').trim().toLowerCase() === normalizedUserId)
    : false;

  const author = group ? group.author : primaryPost.author;
  const authorName = author?.name || 'Pradeepa S';
  const authorInitials = author?.initials || (authorName ? authorName.trim().slice(0, 2).toUpperCase() : 'PS');
  const isCurrentUserAuthor = isSameUser(author, currentUser);
  const { picture: authorPicture, pictureCrop: authorPictureCrop } = resolveAuthorAvatar(author, currentUser, isCurrentUserAuthor);
  const isSuggestion = (group ? group.postType : primaryPost.postType) === 'suggestion';

  // Collect replies chronologically (including continuous messages[]) and show the latest one by default
  const replyMap = new Map();
  postsList.forEach((postItem) => {
    if (Array.isArray(postItem.messages)) {
      postItem.messages.forEach((m, idx) => {
        const key = m.id || `msg-${idx}`;
        const isAdm = m.senderRole === 'admin' || m.author?.isAdmin;
        const name = m.author?.name || (isAdm ? 'FlipBook Admin' : 'User');
        const isCurrentUserReply = isSameUser(m.author, currentUser);
        const replyAv = isAdm ? { picture: null, pictureCrop: null } : resolveAuthorAvatar(m.author, currentUser, isCurrentUserReply);
        replyMap.set(key, {
          id: key,
          author: name,
          initials: m.author?.initials || name.trim().slice(0, 2).toUpperCase(),
          color: getAvatarColor(m.author?.name || m.author?.email, m.author?.avatarColor),
          picture: replyAv.picture,
          pictureCrop: replyAv.pictureCrop,
          content: m.content,
          createdAt: m.createdAt,
          isAdmin: isAdm
        });
      });
    }
    if (postItem.adminReply && postItem.adminReply.content && !replyMap.has(postItem.adminReply.id || 'admin-main')) {
      const key = postItem.adminReply.id || 'admin-main';
      replyMap.set(key, {
        id: key,
        author: postItem.adminReply.author?.name || 'FlipBook Admin',
        initials: 'FL',
        content: postItem.adminReply.content,
        createdAt: postItem.adminReply.createdAt || postItem.updatedAt,
        isAdmin: true
      });
    }
    if (Array.isArray(postItem.authorFollowUps)) {
      postItem.authorFollowUps.forEach((fu, idx) => {
        if (fu.adminReply && fu.adminReply.content && !replyMap.has(fu.adminReply.id || `fu-${idx}`)) {
          const key = fu.adminReply.id || `fu-${idx}`;
          replyMap.set(key, {
            id: key,
            author: fu.adminReply.author?.name || 'FlipBook Support',
            initials: 'FL',
            content: fu.adminReply.content,
            createdAt: fu.adminReply.createdAt,
            isAdmin: true
          });
        }
      });
    }
    if (Array.isArray(postItem.comments)) {
      postItem.comments.forEach((c, idx) => {
        const key = c.id || `c-${idx}`;
        if (!replyMap.has(key)) {
          const name = c.author?.name || 'User';
          const isCurrentUserComment = isSameUser(c.author, currentUser);
          const commentAv = c.author?.isAdmin ? { picture: null, pictureCrop: null } : resolveAuthorAvatar(c.author, currentUser, isCurrentUserComment);
          replyMap.set(key, {
            id: key,
            author: name,
            initials: name.trim().slice(0, 2).toUpperCase(),
            color: getAvatarColor(c.author?.name || c.author?.email, c.author?.avatarColor),
            picture: commentAv.picture,
            pictureCrop: commentAv.pictureCrop,
            content: c.content,
            createdAt: c.createdAt,
            isAdmin: Boolean(c.author?.isAdmin)
          });
        }
      });
    }
  });

  const replies = Array.from(replyMap.values()).sort(
    (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
  );
  const totalComments = replies.length;

  const hasReplies = replies.length > 0;
  const visibleReplies = replies.slice(-1);

  const viewsCount = primaryPost.viewsCount || 0;
  const formattedViews = viewsCount >= 1000 ? `${(viewsCount / 1000).toFixed(1)} K` : viewsCount;

  return (
    <article className="bg-white border border-stone-200/80 rounded-xl md:rounded-[0.9vw] p-4 md:p-[1.15vw] transition-all hover:shadow-xs space-y-3.5 md:space-y-[0.85vw]">
      {/* Top Main Question Row */}
      <div className="flex items-start justify-between gap-3 md:gap-[0.8vw]">
        <div className="flex items-start gap-3 md:gap-[0.75vw] min-w-0 flex-1">
          {/* Author Profile Pic or Initials Circle */}
          {authorPicture ? (
            <div className="w-8 h-8 md:w-[2.1vw] md:h-[2.1vw] rounded-full overflow-hidden shrink-0 mt-0.5 md:mt-[0.1vw] border border-stone-200">
              <ProfileAvatarImage picture={authorPicture} crop={authorPictureCrop} alt={authorName} />
            </div>
          ) : (
            <div
              className="w-8 h-8 md:w-[2.1vw] md:h-[2.1vw] rounded-full text-white flex items-center justify-center font-bold text-xs md:text-[0.76vw] shrink-0 mt-0.5 md:mt-[0.1vw]"
              style={{ backgroundColor: getAvatarColor(author?.name || author?.email, author?.avatarColor) }}
            >
              {authorInitials}
            </div>
          )}

          <div className="min-w-0 flex-1">
            {/* Title */}
            <h3 
              onClick={() => onSelectPost(primaryPost.id)}
              className="text-sm md:text-[0.95vw] font-semibold text-stone-900 hover:text-[#ec5137] cursor-pointer transition-colors leading-snug"
            >
              {primaryPost.title}
            </h3>

            {/* Description / Question Details */}
            <p className="mt-1 md:mt-[0.25vw] text-xs md:text-[0.78vw] text-stone-500 leading-relaxed font-normal">
              {primaryPost.description}
            </p>

            {/* Author meta + Highlighted Module Tag (Screenshot 3) */}
            <div className="flex items-center gap-2.5 md:gap-[0.6vw] mt-2 md:mt-[0.5vw] text-[11px] md:text-[0.72vw] text-stone-400 flex-wrap">
              <span className="font-normal text-stone-500">{authorName}</span>
              <span>{formatForumDate(primaryPost.createdAt) || '2 Days Ago'}</span>
              <span className="px-2.5 md:px-[0.65vw] py-0.5 md:py-[0.15vw] rounded-full bg-[#EEF4FF] text-[#2563EB] font-medium text-[11px] md:text-[0.7vw]">
                {primaryPost.moduleName || 'My Flipbook'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Badges & Actions */}
        <div className="flex items-center gap-3 md:gap-[0.8vw] shrink-0">
          {/* Badge: Questions or Suggestions */}
          {isSuggestion ? (
            <span className="inline-flex items-center gap-1 md:gap-[0.25vw] px-2.5 md:px-[0.65vw] py-0.5 md:py-[0.18vw] rounded-full bg-[#FFF8DF] text-[#D97706] border border-[#FDE68A] text-[11px] md:text-[0.72vw] font-medium">
              <Icon icon="humbleicons:bulb" className="w-3.5 h-3.5 md:w-[0.9vw] md:h-[0.9vw]" />
              Suggestions
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 md:gap-[0.25vw] px-2.5 md:px-[0.65vw] py-0.5 md:py-[0.18vw] rounded-full bg-blue-50 text-blue-600 border border-blue-200 text-[11px] md:text-[0.72vw] font-medium">
              <HelpCircle className="w-3 h-3 md:w-[0.8vw] md:h-[0.8vw]" />
              Questions
            </span>
          )}

          {/* Comments count */}
          <div className="flex items-center gap-1 md:gap-[0.25vw] text-stone-500 text-xs md:text-[0.78vw] font-normal">
            <Icon icon="stash:comments" className="w-4 h-4 md:w-[1vw] md:h-[1vw] text-[#ec5137]" />
            <span>{totalComments > 0 ? totalComments : (primaryPost.commentsCount || 1)}</span>
          </div>

          {/* Views count */}
          <div className="flex items-center gap-1 md:gap-[0.25vw] text-stone-400 text-xs md:text-[0.78vw] font-normal">
            <Eye className="w-3.5 h-3.5 md:w-[0.95vw] md:h-[0.95vw] text-[#ec5137]" />
            <span>{formattedViews}</span>
          </div>

          {/* Bookmark */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (onToggleSave) {
                onToggleSave(primaryPost.id);
              }
            }}
            className="text-stone-300 hover:text-[#ec5137] transition-colors p-0.5 md:p-[0.15vw] cursor-pointer"
            title={isBookmarked ? "Remove bookmark" : "Save Discussion"}
          >
            <Bookmark 
              className={`w-3.5 h-3.5 md:w-[0.95vw] md:h-[0.95vw] ${isBookmarked ? "fill-[#ec5137] text-[#ec5137]" : "text-stone-300 hover:text-stone-500"}`} 
            />
          </button>
        </div>
      </div>

      {/* Embedded Replies & Answers (Matching Screenshot 2) */}
      {hasReplies && (
        <div className="ml-11 md:ml-[2.85vw] border-t border-stone-100 pt-3 md:pt-[0.8vw] space-y-3.5 md:space-y-[0.9vw]">
          {visibleReplies.map((reply, rIdx) => (
            <div key={reply.id || rIdx} className="flex items-start gap-3 md:gap-[0.75vw] text-xs md:text-[0.8vw]">
              {/* Admin Logo / User Avatar */}
              {reply.isAdmin ? (
                <img
                  src="/Login/relicon.svg"
                  alt={reply.author || 'FlipBook Admin'}
                  className="w-7 h-7 md:w-[1.85vw] md:h-[1.85vw] rounded-full object-cover shrink-0 mt-0.5"
                />
              ) : reply.picture ? (
                <div className="w-7 h-7 md:w-[1.85vw] md:h-[1.85vw] rounded-full overflow-hidden shrink-0 mt-0.5 border border-stone-200">
                  <ProfileAvatarImage picture={reply.picture} crop={reply.pictureCrop} alt={reply.author || 'User'} />
                </div>
              ) : (
                <div
                  className="w-7 h-7 md:w-[1.85vw] md:h-[1.85vw] rounded-full text-white flex items-center justify-center font-bold text-[10px] md:text-[0.7vw] shrink-0 mt-0.5"
                  style={{ backgroundColor: reply.color || getAvatarColor(reply.author) }}
                >
                  {reply.initials}
                </div>
              )}

              <div className="flex-1 min-w-0">
                <p className="text-stone-700 text-xs md:text-[0.8vw] leading-relaxed font-normal">
                  {reply.content}
                </p>
                <div className="flex items-center gap-2.5 md:gap-[0.6vw] mt-1.5 md:mt-[0.35vw] text-[11px] md:text-[0.72vw] text-stone-400">
                  <span>{reply.isAdmin ? (reply.author || 'FlipBook Team') : reply.author}</span>
                  <span>{formatForumDate(reply.createdAt) || '2 Days Ago'}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
