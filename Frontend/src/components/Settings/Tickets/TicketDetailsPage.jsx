import React, { useEffect, useRef } from 'react';
import { 
  ArrowLeft, 
  Download,
  MoreVertical,
  Check,
  Send,
  Paperclip, 
  Loader2, 
  FileText,
  AlertTriangle
} from 'lucide-react';
import { Icon } from '@iconify/react';
import { useTicketDetails } from './hooks';
import { ProfileAvatarImage } from '../ProfileMedia';
import { hasAvatarImage, getAvatarColor } from '../../../utils/profile/profileMedia';
import { formatDateTime, formatFileSize } from './utils';
import { resolveUploadsPath } from '../../../utils/assets/assetUtils';
import CustomScrollbar from '../../CustomScrollbar';
import TypingBubble from '../../common/TypingBubble';
import { useTypingIndicator } from '../../../hooks/useTypingIndicator';

const formatDayLabel = (dateValue) => {
  if (!dateValue) return 'TODAY';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return 'TODAY';
  const now = new Date();
  const isSameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (isSameDay(d, now)) return 'TODAY';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(d, yesterday)) return 'YESTERDAY';
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();
};

const formatBubbleTime = (dateValue) => {
  if (!dateValue) return '';
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  ) {
    return `Today at ${timeStr}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate()
  ) {
    return `Yesterday at ${timeStr}`;
  }
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${timeStr}`;
};

export default function TicketDetailsPage() {
  const {
    ticketId,
    currentTicket,
    isLoadingTicket,
    isAdminUser,
    currentUser,
    replyText,
    setReplyText,
    replyAttachments,
    isCompressingReply,
    replyError,
    isSubmitting,
    showCloseConfirm,
    setShowCloseConfirm,
    replyFileInputRef,
    handleBack,
    handleImageFilesChange,
    removeAttachment,
    handleAddReply,
    handleToggleStatus
  } = useTicketDetails();

  const chatEndRef = useRef(null);
  const messageCount = currentTicket?.messages?.length || 0;

  // Live "admin is typing" bubble; our own keystrokes ping the admins
  const { isOtherTyping, notifyTyping, stopTyping, hideTyping } = useTypingIndicator({
    kind: 'ticket',
    id: currentTicket?.id
  });

  // A new message replaces the typing bubble
  useEffect(() => { hideTyping(); }, [messageCount]);

  useEffect(() => {
    if (isOtherTyping) chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOtherTyping]);

  useEffect(() => {
    if (!isLoadingTicket && currentTicket) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [ticketId, messageCount, isLoadingTicket, Boolean(currentTicket)]);

  if (isLoadingTicket) {
    return (
      <div className="w-full min-h-[50vh] flex flex-col items-center justify-center p-[2vw] text-center select-none font-sans">
        <Loader2 className="w-[1.8vw] h-[1.8vw] animate-spin text-[#FF5733] mb-[0.6vw]" />
        <h2 className="text-[0.88vw] font-medium text-gray-800">Loading ticket #{ticketId}...</h2>
      </div>
    );
  }

  if (!currentTicket) {
    return (
      <div className="w-full min-h-[50vh] flex flex-col items-center justify-center p-[2vw] text-center select-none font-sans">
        <div className="w-[3vw] h-[3vw] rounded-[0.8vw] bg-orange-50 text-[#FF5733] flex items-center justify-center mb-[0.8vw]">
          <FileText className="w-[1.5vw] h-[1.5vw]" />
        </div>
        <h2 className="text-[1.1vw] font-semibold text-gray-800">Ticket not found</h2>
        <p className="text-[0.75vw] text-gray-500 mt-[0.2vw] max-w-[20vw] font-normal">
          Ticket #{ticketId} doesn't exist or may have been deleted.
        </p>
        <button
          type="button"
          onClick={handleBack}
          className="mt-[1vw] px-[1.2vw] py-[0.5vw] text-[0.78vw] font-medium text-white bg-[#FF5733] hover:bg-[#E04D2D] rounded-[0.5vw] cursor-pointer shadow-xs transition-all active:scale-[0.98]"
        >
          Back to Requests
        </button>
      </div>
    );
  }

  const ticket = currentTicket;
  const isResolved = ticket.status === 'closed' || ticket.status === 'resolved';
  const isWaiting = ticket.status === 'waiting' || (ticket.statusText && ticket.statusText.toLowerCase().includes('waiting'));
  
  let statusBadgeLabel = 'In Progress';
  let statusBadgeColor = 'bg-[#FF5733] text-white';
  if (isResolved) {
    statusBadgeLabel = 'Resolved';
    statusBadgeColor = 'bg-emerald-600 text-white';
  } else if (isWaiting) {
    statusBadgeLabel = 'Waiting for you';
    statusBadgeColor = 'bg-blue-600 text-white';
  }

  const ticketIdStr = String(ticket.id).startsWith('#') ? ticket.id : `#FB-${ticket.id}`;
  const categoryName = ticket.department || ticket.moduleName || 'Technical Issue';
  const createdDateStr = formatDateTime(ticket.createdAt || ticket.submittedAt);
  const lastUpdatedStr = formatDateTime(ticket.updatedAt || ticket.lastUpdated || ticket.createdAt || ticket.submittedAt);
  // Always the ticket owner's details (never the logged-in user's)
  const requesterName = ticket.requester?.name || 'User';
  const requesterEmail = ticket.requester?.email || '';
  const requesterPicture = ticket.userPicture || null;
  const requesterPictureCrop = ticket.userPictureCrop || null;

  const allMessages = ticket.messages && ticket.messages.length > 0
    ? ticket.messages
    : [
        {
          id: 'initial',
          sender: 'user',
          authorName: requesterName,
          email: requesterEmail,
          timestamp: ticket.submittedAt || ticket.createdAt || 'Earlier',
          content: ticket.description || ticket.subject,
          attachments: ticket.attachments
        }
      ];

  // Collect all unique attachments across ticket and replies for the right sidebar
  const allAttachmentsList = [];
  if (ticket.attachments && Array.isArray(ticket.attachments)) {
    allAttachmentsList.push(...ticket.attachments);
  }
  allMessages.forEach(m => {
    if (m.attachments && Array.isArray(m.attachments)) {
      m.attachments.forEach(att => {
        const attId = typeof att === 'object' ? (att.url || att.name) : att;
        if (!allAttachmentsList.some(item => (typeof item === 'object' ? (item.url || item.name) : item) === attId)) {
          allAttachmentsList.push(att);
        }
      });
    }
  });

  return (
    <div className="w-full h-full min-h-0 bg-white p-[0.6vw] flex flex-col overflow-hidden select-none font-sans">
      {/* Top Breadcrumb Navigation */}
      <div className="flex items-center gap-[0.4vw] text-[0.74vw] text-gray-400 mb-[0.9vw] shrink-0">
        <button 
          type="button"
          onClick={handleBack}
          className="hover:text-gray-700 transition-colors cursor-pointer"
        >
          Help & Support
        </button>
        <span>&gt;</span>
        <span className="text-[#FF5733] font-medium">New{ticketIdStr.toLowerCase()}</span>
      </div>

      {/* Main 2-Column Content Grid matching Screenshot 2 */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-[1.6vw] items-stretch">
        {/* Left / Center Section: Fixed-height Messages and Chat Feed */}
        <div className="xl:col-span-9 bg-white rounded-[0.85vw] border border-gray-200 shadow-xs flex flex-col h-full min-h-0 overflow-hidden">
          {/* Top Banner Row inside Card */}
          <div className="px-[1.3vw] pt-[1vw] pb-[0.85vw] border-b border-gray-100 bg-[#fafafa] shrink-0">
            {/* Top Navigation Row: Back to Requests & Status Badge */}
            <div className="flex items-center justify-between mb-[0.55vw]">
              <button
                type="button"
                onClick={handleBack}
                className="flex items-center gap-[0.4vw] text-gray-500 hover:text-gray-900 text-[0.78vw] font-medium transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-[0.85vw] h-[0.85vw]" />
                <span>Back to Requests</span>
              </button>

              <div className="flex items-center gap-[0.8vw]">
                {/* Status Pill matching Billing badges */}
                <div className="flex items-center gap-[0.35vw] px-[0.65vw] py-[0.18vw] rounded-full text-[0.68vw] font-medium shadow-xs bg-[#FF5733] text-white">
                  <span className="w-[0.35vw] h-[0.35vw] rounded-full bg-white animate-pulse" />
                  <span>{statusBadgeLabel}</span>
                </div>

                <button 
                  type="button" 
                  onClick={() => setShowCloseConfirm(true)}
                  className="p-[0.35vw] text-gray-400 hover:text-gray-600 rounded-[0.4vw] hover:bg-gray-50 transition-colors"
                  title="Ticket options"
                >
                  <MoreVertical className="w-[0.95vw] h-[0.95vw]" />
                </button>
              </div>
            </div>

            {/* Ticket Title Header with Message Icon */}
            <div className="flex items-start gap-[0.65vw]">
              <div className="w-[2.15vw] h-[2.15vw] rounded-[0.55vw] bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0 mt-[0.1vw]">
                <Icon icon="lucide:message-square" className="w-[1vw] h-[1vw]" />
              </div>
              <div>
                <h1 className="text-[1.1vw] font-bold text-gray-900 leading-snug">
                  {ticket.subject}
                </h1>
                <p className="text-[0.72vw] text-gray-400 mt-[0.1vw] font-normal">
                  {ticketIdStr} Created on {createdDateStr}
                </p>
              </div>
            </div>
          </div>

          {/* Scrollable Messages Thread: User bubbles on right, Admin/Support bubbles on left */}
          <CustomScrollbar width="5px" className="flex-1 min-h-0 p-[1.2vw] bg-white space-y-[0.45vw]">
              {allMessages.map((msg, index) => {
                const isAgent = msg.sender === 'agent' || msg.sender === 'staff' || msg.sender === 'admin';
                const messageAttachments = msg.attachments || (index === 0 ? ticket.attachments : null);
                const msgDate = msg.createdAt || msg.timestamp;
                const dayLabel = formatDayLabel(msgDate);
                const prevMsg = index > 0 ? allMessages[index - 1] : null;
                const prevDayLabel = prevMsg ? formatDayLabel(prevMsg.createdAt || prevMsg.timestamp) : null;
                const showDayPill = index === 0 || dayLabel !== prevDayLabel;
                const prevIsAgent = prevMsg
                  ? (prevMsg.sender === 'agent' || prevMsg.sender === 'staff' || prevMsg.sender === 'admin')
                  : null;
                const isGroupStart = index === 0 || prevIsAgent !== isAgent || showDayPill;
                const parsedDate = msgDate ? new Date(msgDate) : null;
                const timeStr =
                  parsedDate && !Number.isNaN(parsedDate.getTime())
                    ? parsedDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
                    : formatDateTime(msgDate);

                return (
                  <React.Fragment key={msg.id || index}>
                    {showDayPill && (
                      <div className="flex justify-center my-[0.55vw]">
                        <span className="px-[0.75vw] py-[0.15vw] rounded-full bg-gray-200/70 text-[0.62vw] font-semibold tracking-wider text-gray-500">
                          {dayLabel}
                        </span>
                      </div>
                    )}

                    {isAgent ? (
                      <div className={`flex flex-col items-start max-w-[85%] ${isGroupStart && !showDayPill ? 'mt-[0.85vw]' : ''}`}>
                        {isGroupStart && (
                          <div className="flex items-center gap-[0.5vw] text-[0.75vw] text-gray-400 mb-[0.35vw]">
                            <img
                              src="/Login/relicon.svg"
                              alt="Flipibook Admin"
                              className="w-[1.6vw] h-[1.6vw] rounded-full object-cover flex-shrink-0 shadow-xs"
                            />
                            <span className="font-semibold text-gray-800">Flipibook Admin</span>
                          </div>
                        )}
                        <div
                          className={`bg-[#FFF5F3] border border-red-50 text-gray-800 text-[0.8vw] px-[1vw] pt-[0.8vw] pb-[0.55vw] rounded-[0.75vw] ${
                            isGroupStart ? 'rounded-tl-none' : ''
                          } leading-relaxed font-normal whitespace-pre-line shadow-2xs inline-block min-w-[7vw] max-w-full`}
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
                      <div className={`flex flex-col items-end ${isGroupStart && !showDayPill ? 'mt-[0.85vw]' : ''}`}>
                        {isGroupStart && (
                          <div className="flex items-center gap-[0.5vw] text-[0.75vw] text-gray-400 mb-[0.35vw]">
                            <span className="font-semibold text-gray-800">{msg.authorName || requesterName}</span>
                            {/* User Avatar */}
                            <div className="w-[1.6vw] h-[1.6vw] rounded-full overflow-hidden bg-gray-200 border border-gray-100 flex-shrink-0">
                              {hasAvatarImage(msg.authorPicture || requesterPicture) ? (
                                <ProfileAvatarImage
                                  picture={msg.authorPicture || requesterPicture}
                                  crop={msg.authorPicture ? msg.authorPictureCrop : requesterPictureCrop}
                                  alt="Avatar"
                                />
                              ) : (
                                <div
                                  className="w-full h-full flex items-center justify-center text-white text-[0.62vw] font-bold uppercase"
                                  style={{ backgroundColor: getAvatarColor(requesterName || requesterEmail, ticket.userAvatarColor) }}
                                >
                                  {(msg.authorName || requesterName || 'U').trim().slice(0, 2).toUpperCase()}
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        <div
                          className={`max-w-[75%] min-w-[7vw] bg-[#F5F5F7] text-gray-800 text-[0.8vw] px-[1vw] pt-[0.8vw] pb-[0.55vw] rounded-[0.75vw] ${
                            isGroupStart ? 'rounded-tr-none' : ''
                          } leading-relaxed font-normal whitespace-pre-line shadow-2xs`}
                        >
                          <div>{msg.content}</div>
                          {timeStr && (
                            <div className="text-[0.62vw] text-gray-400 text-right mt-[0.2vw] leading-none">
                              {timeStr}
                            </div>
                          )}
                        </div>

                        {/* Inline Attachment Cards below message bubble */}
                        {messageAttachments && messageAttachments.length > 0 && (
                          <div className="flex flex-wrap justify-end gap-[0.6vw] max-w-[75%]">
                            {messageAttachments.map((att, attIdx) => {
                              const isObj = typeof att === 'object';
                              const name = isObj ? att.name : att;
                              const url = isObj ? att.url : (att.dataUrl || null);
                              const size = isObj ? formatFileSize(att.size) : null;
                              const resolvedUrl = url ? resolveUploadsPath(url) : null;
                              const isPdf = name?.toLowerCase().endsWith('.pdf');

                              return (
                                <div 
                                  key={attIdx}
                                  className="flex items-center gap-[0.6vw] bg-white border border-gray-200 rounded-[0.5vw] p-[0.4vw] pl-[0.5vw] pr-[0.8vw] shadow-2xs max-w-[13vw]"
                                >
                                  {resolvedUrl && !isPdf ? (
                                    <img 
                                      src={resolvedUrl} 
                                      alt={name} 
                                      className="w-[2.2vw] h-[2.2vw] rounded-[0.35vw] object-cover border border-gray-100 flex-shrink-0" 
                                    />
                                  ) : (
                                    <div className="w-[2.2vw] h-[2.2vw] rounded-[0.35vw] bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                                      <Icon icon={isPdf ? "lucide:file-text" : "lucide:image"} className="w-[1.1vw] h-[1.1vw]" />
                                    </div>
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <span className="text-[0.72vw] font-medium text-gray-800 truncate block" title={name}>
                                      {name}
                                    </span>
                                    <span className="text-[0.62vw] text-gray-400 block">{size || 'Ready'}</span>
                                  </div>
                                  {resolvedUrl && (
                                    <a 
                                      href={resolvedUrl} 
                                      download={name}
                                      target="_blank" 
                                      rel="noopener noreferrer"
                                      className="text-gray-400 hover:text-gray-700 p-[0.15vw] rounded transition-colors"
                                      title="Download attachment"
                                    >
                                      <Download className="w-[0.8vw] h-[0.8vw]" />
                                    </a>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
              {isOtherTyping && ticket.status !== 'closed' && (
                <TypingBubble
                  label="Flipibook Admin is typing"
                  className="pt-[0.5vw]"
                  avatar={<img src="/Login/relicon.svg" alt="Flipibook Admin" className="w-full h-full object-cover" />}
                />
              )}
              <div ref={chatEndRef} />
          </CustomScrollbar>

          {/* Bottom Chat Reply Input Box */}
          <form onSubmit={(e) => { stopTyping(); handleAddReply(e); }} className="border-t border-[#ec5137]/15 bg-[#fff5f2] px-[1.1vw] py-[0.75vw] shrink-0">
            <div className="w-full bg-white border border-[#ec5137]/20 rounded-[0.65vw] p-[0.75vw] focus-within:border-[#ec5137] transition-colors">
              <textarea
                rows={2}
                value={replyText}
                onChange={(e) => {
                  setReplyText(e.target.value);
                  if (e.target.value.trim()) notifyTyping();
                  else stopTyping();
                }}
                onBlur={stopTyping}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
                    e.preventDefault();
                    if ((replyText.trim() || replyAttachments.length > 0) && !isSubmitting && !isCompressingReply) {
                      stopTyping();
                      handleAddReply(e);
                    }
                  }
                }}
                placeholder="Type your reply here... (Enter to send, Shift+Enter for new line)"
                className="w-full text-[0.8vw] text-gray-800 placeholder-gray-400 focus:outline-none resize-none bg-transparent"
              />

              {/* Attachments preview if selected */}
              {replyAttachments.length > 0 && (
                <div className="flex flex-wrap gap-[0.5vw] py-[0.4vw] mb-[0.4vw] border-t border-gray-100">
                  {replyAttachments.map((att, idx) => (
                    <div key={idx} className="flex items-center gap-[0.35vw] bg-gray-50 border border-gray-200 rounded-[0.35vw] px-[0.4vw] py-[0.15vw] text-[0.68vw]">
                      <span className="truncate max-w-[8vw]">{att.name}</span>
                      <button 
                        type="button" 
                        onClick={() => removeAttachment(idx)}
                        className="text-gray-400 hover:text-red-500"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {replyError && (
                <p className="text-[0.68vw] text-red-500 mb-[0.3vw]">{replyError}</p>
              )}

              {/* Toolbar Row */}
              <div className="flex items-center justify-between pt-[0.4vw] border-t border-gray-100/70">
                <div className="flex items-center gap-[0.6vw]">
                  <label className="flex items-center gap-[0.3vw] px-[0.7vw] py-[0.35vw] rounded-[0.45vw] border border-gray-200 hover:bg-gray-50 text-[0.74vw] font-medium text-gray-700 cursor-pointer transition-colors shadow-2xs">
                    <Paperclip className="w-[0.8vw] h-[0.8vw] text-gray-500" />
                    <span>Attach file</span>
                    <input 
                      ref={replyFileInputRef}
                      type="file" 
                      accept="image/png,image/jpeg,image/jpg,image/webp,application/pdf" 
                      multiple
                      disabled={replyAttachments.length >= 5 || isCompressingReply}
                      onChange={handleImageFilesChange} 
                      className="hidden" 
                    />
                  </label>
                  <span className="text-[0.68vw] text-gray-400 font-normal">
                    You can attach image, Pdf or Videos (Max 20MB each)
                  </span>
                </div>

                <div className="flex items-center gap-[0.6vw]">
                  {/* Mark as Resolved button */}
                  <button
                    type="button"
                    onClick={handleToggleStatus}
                    className="h-[2.15vw] flex items-center gap-[0.35vw] px-[0.85vw] rounded-[0.55vw] border border-gray-200 hover:bg-gray-50 text-[0.78vw] font-medium text-gray-700 transition-colors cursor-pointer shadow-xs"
                  >
                    <div className="w-[0.85vw] h-[0.85vw] rounded-full bg-gray-800 text-white flex items-center justify-center">
                      <Check className="w-[0.5vw] h-[0.5vw]" />
                    </div>
                    <span>{isResolved ? 'Reopen Ticket' : 'Mark as Resolved'}</span>
                  </button>

                  {/* Send Replay button (Orange theme) */}
                  <button
                    type="submit"
                    disabled={(!replyText.trim() && replyAttachments.length === 0) || isSubmitting || isCompressingReply}
                    className="h-[2.15vw] flex items-center gap-[0.35vw] px-[1vw] rounded-[0.55vw] bg-[#FF5733] hover:bg-[#E04D2D] active:scale-[0.98] text-white text-[0.78vw] font-semibold transition-all shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    <span>{isSubmitting ? 'Sending...' : 'Send Replay'}</span>
                    <Send className="w-[0.8vw] h-[0.8vw]" />
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>

        {/* Right Section: Participants & Attachments Sidebar matching Screenshot 2 */}
        <div className="xl:col-span-3 space-y-[1.2vw]">
          {/* 1. Participants Card */}
          <div className="bg-white rounded-[0.9vw] border border-gray-100 shadow-xs p-[1.3vw]">
            <h3 className="text-[0.92vw] font-bold text-gray-900 pb-[0.8vw] border-b border-gray-100 mb-[0.8vw]">
              Participants
            </h3>

            <div className="space-y-[0.85vw]">
              {/* User Participant */}
              <div className="flex items-center gap-[0.7vw]">
                <div className="w-[2vw] h-[2vw] rounded-full bg-emerald-100 overflow-hidden flex items-center justify-center flex-shrink-0">
                  {hasAvatarImage(requesterPicture) ? (
                    <ProfileAvatarImage picture={requesterPicture} crop={requesterPictureCrop} alt="Avatar" />
                  ) : (
                    <Icon icon="lucide:user" className="w-[1vw] h-[1vw] text-emerald-700" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-[0.78vw] font-semibold text-gray-800 leading-tight truncate">
                    {requesterName}
                  </p>
                  <p className="text-[0.68vw] text-gray-400 truncate mt-[0.1vw]">
                    {requesterEmail}
                  </p>
                </div>
              </div>

              {/* Support Staff Participant */}
              <div className="flex items-center gap-[0.7vw]">
                <img
                  src="/Login/relicon.svg"
                  alt="Flipibook Support"
                  className="w-[2vw] h-[2vw] rounded-full object-cover flex-shrink-0 shadow-2xs"
                />
                <div className="min-w-0">
                  <p className="text-[0.78vw] font-semibold text-gray-800 leading-tight">
                    Flipibook Support
                  </p>
                  <p className="text-[0.68vw] text-gray-400 truncate mt-[0.1vw]">
                    support@flipibook.com
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Attachments Summary Sidebar Card */}
          <div className="bg-white rounded-[0.9vw] border border-gray-100 shadow-xs p-[1.3vw]">
            <div className="flex items-center justify-between pb-[0.8vw] border-b border-gray-100 mb-[0.8vw]">
              <h3 className="text-[0.92vw] font-bold text-gray-900">
                Attachments ({allAttachmentsList.length})
              </h3>
              {allAttachmentsList.length > 0 && (
                <span className="text-[0.74vw] font-medium text-[#FF5733] cursor-pointer hover:underline">
                  View All
                </span>
              )}
            </div>

            {allAttachmentsList.length > 0 ? (
              <div className="space-y-[0.7vw]">
                {allAttachmentsList.map((att, idx) => {
                  const isObj = typeof att === 'object';
                  const name = isObj ? att.name : att;
                  const url = isObj ? att.url : (att.dataUrl || null);
                  const size = isObj ? formatFileSize(att.size) : 'Ready';
                  const resolvedUrl = url ? resolveUploadsPath(url) : null;
                  const isPdf = name?.toLowerCase().endsWith('.pdf');

                  return (
                    <div 
                      key={idx}
                      className="flex items-center justify-between p-[0.4vw] rounded-[0.5vw] hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex items-center gap-[0.6vw] min-w-0 flex-1">
                        {resolvedUrl && !isPdf ? (
                          <img 
                            src={resolvedUrl} 
                            alt={name} 
                            className="w-[2vw] h-[2vw] rounded-[0.35vw] object-cover border border-gray-100 flex-shrink-0" 
                          />
                        ) : (
                          <div className="w-[2vw] h-[2vw] rounded-[0.35vw] bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                            <Icon icon={isPdf ? "lucide:file-text" : "lucide:image"} className="w-[1vw] h-[1vw]" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-[0.74vw] font-medium text-gray-800 truncate" title={name}>
                            {name}
                          </p>
                          <p className="text-[0.62vw] text-gray-400">{size}</p>
                        </div>
                      </div>

                      {resolvedUrl && (
                        <a 
                          href={resolvedUrl} 
                          download={name}
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="text-gray-400 hover:text-gray-700 p-[0.2vw] rounded transition-colors ml-[0.4vw]"
                        >
                          <Download className="w-[0.85vw] h-[0.85vw]" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[0.72vw] text-gray-400 py-[0.5vw]">No attachments uploaded.</p>
            )}
          </div>
        </div>
      </div>

      {/* Close Ticket Confirmation Modal */}
      {showCloseConfirm && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center p-[1vw] bg-black/40 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="bg-white rounded-[0.9vw] shadow-xl max-w-[28vw] w-full p-[1.4vw] border border-gray-100 space-y-[0.85vw]">
            <div className="flex items-center gap-[0.7vw] text-gray-800">
              <div className="w-[2.4vw] h-[2.4vw] rounded-[0.55vw] bg-orange-50 flex items-center justify-center shrink-0 text-[#FF5733]">
                <AlertTriangle className="w-[1.2vw] h-[1.2vw]" />
              </div>
              <div>
                <h3 className="text-[0.95vw] font-semibold text-gray-800">
                  {isResolved ? 'Reopen Ticket?' : 'Close Ticket?'}
                </h3>
                <p className="text-[0.72vw] text-gray-500 font-normal">
                  {isResolved ? 'Reactivate this inquiry for assistance.' : 'Mark this support ticket as resolved/closed.'}
                </p>
              </div>
            </div>

            <p className="text-[0.74vw] text-gray-600 leading-relaxed font-normal bg-[#f8f9fa] p-[0.75vw] rounded-[0.55vw] border border-gray-200">
              {isResolved
                ? `Reopening "${ticket.subject}" will notify support engineers that you still need help.`
                : `Are you sure you want to mark "${ticket.subject}" as closed? You can still view conversation history.`}
            </p>

            <div className="flex items-center justify-end gap-[0.6vw] pt-[0.45vw]">
              <button
                type="button"
                onClick={() => setShowCloseConfirm(false)}
                className="h-[2.15vw] px-[0.95vw] rounded-[0.55vw] text-[0.78vw] font-medium text-gray-700 hover:text-gray-900 border border-gray-200 transition-colors cursor-pointer shadow-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleToggleStatus}
                className={`h-[2.15vw] px-[1.1vw] rounded-[0.55vw] text-[0.78vw] font-semibold text-white transition-all shadow-xs cursor-pointer active:scale-[0.98] ${
                  isResolved ? 'bg-[#FF5733] hover:bg-[#E04D2D]' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isResolved ? 'Yes, Reopen' : 'Yes, Close Ticket'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
