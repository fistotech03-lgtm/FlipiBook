// Frontend/src/pages/Forum/PostCard.jsx
import React, { useState } from 'react';
import { 
  Bookmark, 
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Eye,
  HelpCircle,
  Lightbulb
} from 'lucide-react';
import { formatForumDate } from './utils';

export default function PostCard({ 
  group, 
  post: singlePost,
  onSelectPost
}) {
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  // Normalize whether passed as group or single post
  const postsList = group ? group.posts : [singlePost];
  const primaryPost = postsList[0];
  if (!primaryPost) return null;

  const author = group ? group.author : primaryPost.author;
  const authorName = author?.name || 'Pradeepa S';
  const authorInitials = author?.initials || (authorName ? authorName.slice(0, 2).toUpperCase() : 'PS');
  const isSuggestion = (group ? group.postType : primaryPost.postType) === 'suggestion';

  // Count all replies across the user's questions in this card
  let totalComments = 0;
  postsList.forEach(p => {
    if (p.adminReply && p.adminReply.content) totalComments += 1;
    if (Array.isArray(p.authorFollowUps)) {
      p.authorFollowUps.forEach(fu => {
        if (fu.adminReply && fu.adminReply.content) totalComments += 1;
      });
    }
    if (Array.isArray(p.comments)) totalComments += p.comments.length;
  });

  const viewsCount = primaryPost.viewsCount || 12400;
  const formattedViews = viewsCount >= 1000 ? `${(viewsCount / 1000).toFixed(1)} K` : viewsCount;

  // Collect replies
  const replies = [];
  postsList.forEach((postItem) => {
    if (postItem.adminReply && postItem.adminReply.content) {
      replies.push({
        id: postItem.adminReply.id || 'admin-main',
        author: postItem.adminReply.author?.name || 'FlipBook Admin',
        initials: 'FL',
        content: postItem.adminReply.content,
        createdAt: postItem.adminReply.createdAt || postItem.updatedAt,
        isAdmin: true
      });
    }
    if (Array.isArray(postItem.authorFollowUps)) {
      postItem.authorFollowUps.forEach((fu, idx) => {
        if (fu.adminReply && fu.adminReply.content) {
          replies.push({
            id: fu.adminReply.id || `fu-${idx}`,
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
      postItem.comments.forEach((c) => {
        replies.push({
          id: c.id,
          author: c.author?.name || 'User',
          initials: (c.author?.name || 'US').slice(0, 2).toUpperCase(),
          content: c.content,
          createdAt: c.createdAt,
          isAdmin: false
        });
      });
    }
  });

  const hasReplies = replies.length > 0;
  const visibleReplies = isExpanded ? replies : replies.slice(0, 1);

  return (
    <article className="bg-white border border-stone-200/80 rounded-2xl p-4 sm:p-5 transition-all hover:shadow-xs space-y-3.5">
      {/* Top Main Question Row */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          {/* Author Initial Circle (Navy Blue #1e1b4b / #2a1b6e) */}
          <div className="w-8 h-8 rounded-full bg-[#201c58] text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
            {authorInitials}
          </div>

          <div className="min-w-0 flex-1">
            {/* Title */}
            <h3 
              onClick={() => onSelectPost(primaryPost.id)}
              className="text-sm sm:text-[15px] font-semibold text-stone-900 hover:text-[#ec5137] cursor-pointer transition-colors leading-snug"
            >
              {primaryPost.title}
            </h3>

            {/* Description / Question Details */}
            <p className="mt-1 text-xs text-stone-500 leading-relaxed font-normal">
              {primaryPost.description}
            </p>

            {/* Author meta + Tag */}
            <div className="flex items-center gap-2 mt-2 text-[11px] text-stone-400">
              <span className="font-medium text-stone-600">{authorName}</span>
              <span>•</span>
              <span>{formatForumDate(primaryPost.createdAt) || '2 Days Ago'}</span>
              <span>•</span>
              <span className="text-blue-500 font-medium">
                {primaryPost.moduleName || 'My Flipbook'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Badges & Actions */}
        <div className="flex items-center gap-3 shrink-0">
          {/* Badge: Questions or Suggestions */}
          {isSuggestion ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-600 border border-amber-200 text-[11px] font-medium">
              <Lightbulb className="w-3 h-3" />
              Suggestions
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-600 border border-blue-200 text-[11px] font-medium">
              <HelpCircle className="w-3 h-3" />
              Questions
            </span>
          )}

          {/* Comments count */}
          <div className="flex items-center gap-1 text-stone-400 text-xs font-normal">
            <MessageSquare className="w-3.5 h-3.5 text-[#ec5137]" />
            <span>{totalComments > 0 ? totalComments : (primaryPost.commentsCount || 1)}</span>
          </div>

          {/* Views count */}
          <div className="flex items-center gap-1 text-stone-400 text-xs font-normal">
            <Eye className="w-3.5 h-3.5 text-[#ec5137]" />
            <span>{formattedViews}</span>
          </div>

          {/* Bookmark */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsBookmarked(!isBookmarked);
            }}
            className="text-stone-300 hover:text-[#ec5137] transition-colors p-0.5 cursor-pointer"
            title={isBookmarked ? "Remove bookmark" : "Save Discussion"}
          >
            <Bookmark 
              size={15} 
              className={isBookmarked ? "fill-[#ec5137] text-[#ec5137]" : "text-stone-300 hover:text-stone-500"} 
            />
          </button>
        </div>
      </div>

      {/* Embedded Replies & Answers */}
      {hasReplies && (
        <div className="space-y-3 pt-2 pl-4 sm:pl-7 border-l-2 border-stone-100">
          {visibleReplies.map((reply, rIdx) => (
            <div key={reply.id || rIdx} className="flex items-start gap-2.5 text-xs">
              {/* Logo / Avatar */}
              {reply.isAdmin ? (
                <div className="w-6 h-6 rounded-md bg-[#ea4335] text-white flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5 shadow-2xs">
                  F
                </div>
              ) : (
                <div className="w-6 h-6 rounded-full bg-stone-200 text-stone-700 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                  {reply.initials}
                </div>
              )}

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-stone-800 text-[11px]">
                    {reply.isAdmin ? (reply.author || 'FlipBook Team') : reply.author}
                  </span>
                  <span className="text-stone-400 text-[10px]">
                    • {formatForumDate(reply.createdAt) || '2 Days Ago'}
                  </span>
                </div>
                <p className="mt-0.5 text-stone-600 text-xs leading-relaxed font-normal">
                  {reply.content}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* View All / View Less Accordion button */}
      {hasReplies && replies.length > 1 && (
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="inline-flex items-center gap-1 text-[11px] text-stone-500 hover:text-stone-800 font-medium cursor-pointer transition-colors"
          >
            {isExpanded ? (
              <>
                <span>View Less</span>
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <span>View All</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      )}
    </article>
  );
}
