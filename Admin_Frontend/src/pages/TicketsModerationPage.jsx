import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  LifeBuoy,
  Search,
  Send,
  CheckCircle2,
  CircleDot,
  Loader2,
  RefreshCw,
  Paperclip,
  MessageSquare,
  ArrowLeft,
  Lock,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import {
  getAdminTickets,
  getAdminTicketById,
  replyToTicket,
  updateTicketStatus
} from '../services/adminApi';
import { useAdmin } from '../context/AdminContext';
import AdminHeaderActions from '../components/AdminHeaderActions';
import { ProfileAvatarImage } from '../components/profile/ProfileMedia';
import { getAvatarColor } from '../utils/profile/profileMedia';
import TypingBubble from '../components/TypingBubble';
import { useTypingIndicator } from '../hooks/useTypingIndicator';

const formatRelativeTime = (dateValue) => {
  if (!dateValue) return 'Just now';
  const date = new Date(dateValue);
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString();
};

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
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();
};

const formatBubbleTime = (dateValue) => {
  if (!dateValue) return '';
  const d = new Date(dateValue);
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

export default function TicketsModerationPage() {
  const { adminUser, showToast } = useAdmin();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [counts, setCounts] = useState({ total: 0, open: 0, closed: 0 });

  const [selectedTicketId, setSelectedTicketId] = useState(() => searchParams.get('ticket') || null);
  const [replyText, setReplyText] = useState('');
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;
  const chatEndRef = useRef(null);

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) || null;

  // Live "user is typing" bubble; admin keystrokes ping only the ticket owner
  const { isOtherTyping, notifyTyping, stopTyping, hideTyping } = useTypingIndicator({
    kind: 'ticket',
    id: selectedTicket?.id,
    toUserID: selectedTicket?.requester?.userID || '',
    toEmail: selectedTicket?.requester?.email || ''
  });
  useEffect(() => { hideTyping(); }, [selectedTicket?.messages?.length]);
  useEffect(() => {
    if (isOtherTyping) chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOtherTyping]);

  const fetchTicketsList = async () => {
    try {
      setLoading(true);
      const res = await getAdminTickets({
        search: search.trim() || undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        category: categoryFilter !== 'all' ? categoryFilter : undefined,
        limit: 50
      });

      if (res && res.success) {
        setTickets(res.data || []);
        if (res.counts) {
          setCounts(res.counts);
        }
      }
    } catch (err) {
      showToast(err.message || 'Failed to retrieve support tickets', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
    fetchTicketsList();
  }, [statusFilter, categoryFilter]);

  useEffect(() => {
    const urlTicket = searchParams.get('ticket');
    if (urlTicket && urlTicket !== selectedTicketId) {
      setSelectedTicketId(urlTicket);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!selectedTicketId) {
      if (typeof window !== 'undefined') window.__ACTIVE_ADMIN_TICKET_ID__ = null;
      return;
    }
    if (typeof window !== 'undefined') {
      window.__ACTIVE_ADMIN_TICKET_ID__ = selectedTicketId;
    }
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });

    let isMounted = true;
    const pollActiveTicket = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await getAdminTicketById(selectedTicketId);
        if (isMounted && res?.success && res.data) {
          setTickets((prev) => {
            const exists = prev.some((t) => t.id === res.data.id);
            return exists
              ? prev.map((t) => (t.id === res.data.id ? res.data : t))
              : [res.data, ...prev];
          });
        }
      } catch (_) {}
    };

    pollActiveTicket();
    const interval = setInterval(pollActiveTicket, 3000);

    return () => {
      isMounted = false;
      clearInterval(interval);
      if (typeof window !== 'undefined' && window.__ACTIVE_ADMIN_TICKET_ID__ === selectedTicketId) {
        window.__ACTIVE_ADMIN_TICKET_ID__ = null;
      }
    };
  }, [selectedTicketId]);

  useEffect(() => {
    if (selectedTicketId) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [selectedTicket?.messages?.length]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchTicketsList();
  };

  const handleStatusToggle = async (ticket) => {
    const newStatus = ticket.status === 'open' ? 'closed' : 'open';
    try {
      await updateTicketStatus(ticket.id, newStatus);
      setTickets((prev) =>
        prev.map((t) => (t.id === ticket.id ? { ...t, status: newStatus } : t))
      );
      setCounts((prev) => ({
        ...prev,
        open: newStatus === 'open' ? prev.open + 1 : Math.max(0, prev.open - 1),
        closed: newStatus === 'closed' ? prev.closed + 1 : Math.max(0, prev.closed - 1)
      }));
      showToast(`Ticket #${ticket.id} marked as ${newStatus}`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update ticket status', 'error');
    }
  };

  const handleSendReply = async (ticket) => {
    if (!replyText.trim() || isSubmittingReply) return;
    try {
      setIsSubmittingReply(true);
      const res = await replyToTicket(ticket.id, {
        content: replyText.trim(),
        authorName: adminUser?.name || 'Platform Administrator',
        authorEmail: adminUser?.email || 'admin@flipibook.com',
        sender: 'admin'
      });

      const updatedTicket = res.data;
      setTickets((prev) =>
        prev.map((t) => (t.id === ticket.id ? updatedTicket : t))
      );

      setReplyText('');
      showToast(`Official reply posted to Ticket #${ticket.id}`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to post reply', 'error');
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const categories = [
    { id: 'all', label: 'All Modules' },
    { id: 'my-flipbooks', label: 'My Flipbooks' },
    { id: 'template-editor', label: 'Template Editor' },
    { id: 'customised-editor', label: 'Customised Editor' },
    { id: '3d-editor', label: '3D Editor' },
    { id: 'billing-account', label: 'Billing & Account' },
    { id: 'others', label: 'Others' }
  ];

  const isAdminMessage = (msg) =>
    msg?.sender === 'admin' || msg?.sender === 'agent' || msg?.sender === 'staff';

  const totalPages = Math.max(1, Math.ceil(tickets.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedTickets = tickets.slice(startIndex, startIndex + pageSize);

  const pageItems = (() => {
    if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const items = [1];
    if (safeCurrentPage > 3) items.push('...');
    for (let p = Math.max(2, safeCurrentPage - 1); p <= Math.min(totalPages - 1, safeCurrentPage + 1); p++) {
      items.push(p);
    }
    if (safeCurrentPage < totalPages - 2) items.push('...');
    items.push(totalPages);
    return items;
  })();

  return (
    <div className={`w-full font-sans text-slate-800 antialiased ${selectedTicket ? '' : 'h-[calc(100vh-3.6vw)] flex flex-col gap-[1vw] overflow-hidden'}`}>
      {!selectedTicket ? (
        <>
          {/* Header */}
          <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            Support Tickets Moderation
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Inspect client inquiries, filter by department &amp; status, and dispatch official staff replies.
          </p>
        </div>
        <div className="flex items-center gap-[0.65vw]">
          <button
            onClick={fetchTicketsList}
            disabled={loading}
            className="inline-flex items-center gap-[0.35vw] px-[0.85vw] py-[0.42vw] bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-950 border border-slate-300 rounded-[0.45vw] text-[0.74vw] font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-[0.85vw] h-[0.85vw] text-slate-600 ${loading ? 'animate-spin text-[#ec5137]' : ''}`} />
            <span>Refresh</span>
          </button>
          <AdminHeaderActions />
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-[0.8vw]">
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow">
          <p className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">{counts.total || tickets.length}</p>
          <p className="text-[0.74vw] font-medium text-slate-600 mt-[0.15vw]">Total Tickets</p>
        </div>
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow">
          <p className="text-[1.45vw] font-semibold text-emerald-600 leading-tight tracking-tight">
            {counts.open || tickets.filter((t) => t.status === 'open').length}
          </p>
          <p className="text-[0.74vw] font-medium text-emerald-700 mt-[0.15vw]">Open Inquiries</p>
        </div>
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow">
          <p className="text-[1.45vw] font-semibold text-slate-700 leading-tight tracking-tight">
            {counts.closed || tickets.filter((t) => t.status === 'closed').length}
          </p>
          <p className="text-[0.74vw] font-medium text-slate-500 mt-[0.15vw]">Closed Tickets</p>
        </div>
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow">
          <p className="text-[1.45vw] font-semibold text-[#ec5137] leading-tight tracking-tight">
            {tickets.filter((t) => t.messages?.some(isAdminMessage)).length}
          </p>
          <p className="text-[0.74vw] font-medium text-[#ec5137] mt-[0.15vw]">Replied by Staff</p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[0.9vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex flex-wrap items-center justify-between gap-[0.8vw]">
        <div className="flex items-center gap-[0.55vw]">
          <div className="flex bg-slate-100 p-[0.2vw] rounded-[0.5vw]">
            {['all', 'open', 'closed'].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-[0.9vw] py-[0.35vw] text-[0.76vw] font-medium rounded-[0.4vw] capitalize transition-all cursor-pointer ${
                  statusFilter === tab
                    ? 'bg-[#ec5137] text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-white border-[1.5px] border-slate-300 hover:border-slate-400 text-slate-700 text-[0.76vw] font-medium px-[0.75vw] py-[0.42vw] rounded-[0.55vw] outline-none focus:border-[#ec5137] shadow-xs cursor-pointer"
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleSearchSubmit} className="relative w-[22vw]">
          <Search className="absolute left-[0.8vw] top-1/2 -translate-y-1/2 w-[0.95vw] h-[0.95vw] text-[#ec5137] pointer-events-none" />
          <input
            type="text"
            placeholder="Search tickets by ID, subject, email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-[2.4vw] pr-[0.8vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 placeholder-slate-400 focus:border-[#ec5137] focus:ring-2 focus:ring-[#ec5137]/10 outline-none transition-all shadow-xs"
          />
        </form>
      </div>

      {/* Helpdesk Ticket Table */}
      <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50">
              <tr className="bg-slate-50 border-b border-slate-200/80 text-[0.7vw] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-[0.75vw] px-[1vw]">Ticket</th>
                <th className="py-[0.75vw] px-[1vw]">Requester</th>
                <th className="py-[0.75vw] px-[1vw]">Department</th>
                <th className="py-[0.75vw] px-[1vw]">Priority</th>
                <th className="py-[0.75vw] px-[1vw]">Status</th>
                <th className="py-[0.75vw] px-[1vw]">Updated</th>
                <th className="py-[0.75vw] px-[1vw] text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[0.78vw]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-[4vw] text-center">
                    <div className="flex flex-col items-center justify-center text-gray-400 gap-[0.5vw]">
                      <Loader2 size="1.6vw" className="animate-spin text-[#ec5137]" />
                      <p className="text-[0.78vw] font-medium text-gray-600">Loading support tickets...</p>
                    </div>
                  </td>
                </tr>
              ) : tickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-[4vw] text-center">
                    <div className="flex flex-col items-center justify-center text-gray-400 gap-[0.5vw]">
                      <LifeBuoy size="2.2vw" className="text-gray-300 stroke-[1.2]" />
                      <p className="text-[0.86vw] font-medium text-gray-800">No support tickets found</p>
                      <p className="text-[0.72vw] text-gray-400 font-normal">Try adjusting your filters or search keywords.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedTickets.map((ticket) => {
                  const isClosed = ticket.status === 'closed';
                  const messages = ticket.messages || [];
                  const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
                  const requesterName = ticket.requester?.name || 'Customer';
                  const requesterInitials = requesterName.trim().slice(0, 2).toUpperCase();
                  const requesterPicture = ticket.userPicture || ticket.requester?.picture || null;
                  const requesterPictureCrop = ticket.userPicture ? (ticket.userPictureCrop || null) : null;

                  return (
                    <tr
                      key={ticket.id}
                      onClick={() => {
                        setSelectedTicketId(ticket.id);
                        setReplyText('');
                      }}
                      className="hover:bg-[#fff5f2]/50 transition-colors cursor-pointer"
                    >
                      <td className="py-[0.85vw] px-[1vw] max-w-[24vw]">
                        <div className="flex items-center gap-[0.45vw]">
                          <span className="font-mono text-[0.68vw] font-semibold px-[0.45vw] py-[0.1vw] bg-slate-100 text-slate-600 rounded-[0.3vw] shrink-0">
                            #{ticket.id}
                          </span>
                          <span className="font-semibold text-slate-900 truncate">{ticket.subject}</span>
                        </div>
                        <p className="text-[0.72vw] text-slate-500 truncate mt-[0.18vw]">
                          {lastMsg ? lastMsg.content : ticket.description}
                        </p>
                      </td>

                      <td className="py-[0.85vw] px-[1vw]">
                        <div className="flex items-center gap-[0.55vw]">
                          {requesterPicture ? (
                            <div className="w-[1.8vw] h-[1.8vw] rounded-full overflow-hidden border border-gray-100 shrink-0"><ProfileAvatarImage picture={requesterPicture} crop={requesterPictureCrop} alt={requesterName} /></div>
                          ) : (
                            <div className="w-[1.8vw] h-[1.8vw] rounded-full text-white flex items-center justify-center text-[0.62vw] font-bold uppercase shrink-0" style={{ backgroundColor: getAvatarColor(requesterName || ticket.requester?.email, ticket.userAvatarColor) }}>
                              {requesterInitials}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-slate-800 truncate">{requesterName}</div>
                            <div className="text-[0.68vw] text-slate-400 truncate max-w-[13vw]">
                              {ticket.requester?.email || 'No email'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-[0.85vw] px-[1vw]">
                        <span className="px-[0.55vw] py-[0.15vw] rounded-full bg-slate-100 text-slate-700 text-[0.68vw] font-medium">
                          {ticket.department || ticket.moduleName || ticket.moduleId || 'General'}
                        </span>
                      </td>

                      <td className="py-[0.85vw] px-[1vw]">
                        <span
                          className={`px-[0.55vw] py-[0.15vw] rounded-full text-[0.68vw] font-medium capitalize border ${
                            ticket.priority === 'urgent'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : ticket.priority === 'high'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-blue-50 text-blue-600 border-blue-200'
                          }`}
                        >
                          {ticket.priority || 'medium'}
                        </span>
                      </td>

                      <td className="py-[0.85vw] px-[1vw]" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleStatusToggle(ticket)}
                          className={`inline-flex items-center gap-[0.25vw] px-[0.6vw] py-[0.2vw] rounded-full text-[0.68vw] font-medium border cursor-pointer transition ${
                            isClosed
                              ? 'bg-gray-100 text-gray-600 border-gray-200 hover:bg-gray-200'
                              : 'bg-[#DCFCE7] text-[#16A34A] border-[#bbf7d0] hover:bg-emerald-100'
                          }`}
                          title={isClosed ? 'Click to Reopen' : 'Click to Close'}
                        >
                          {isClosed ? <CheckCircle2 size="0.72vw" /> : <CircleDot size="0.72vw" />}
                          <span>{isClosed ? 'Closed' : 'Open'}</span>
                        </button>
                      </td>

                      <td className="py-[0.85vw] px-[1vw] text-[0.72vw] text-slate-500">
                        <div>{formatRelativeTime(lastMsg?.createdAt || ticket.createdAt)}</div>
                        <div className="inline-flex items-center gap-[0.25vw] text-[0.66vw] text-slate-400 mt-[0.1vw]">
                          <MessageSquare size="0.68vw" className="text-[#ec5137]" />
                          <span>{messages.length}</span>
                          {ticket.attachments?.length > 0 && (
                            <>
                              <span>•</span>
                              <Paperclip size="0.68vw" />
                              <span>{ticket.attachments.length}</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-[0.85vw] px-[1vw] text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedTicketId(ticket.id);
                            setReplyText('');
                          }}
                          className="px-[0.75vw] py-[0.35vw] rounded-[0.45vw] bg-[#fff5f2] hover:bg-[#ec5137] text-[#ec5137] hover:text-white border border-[#ec5137]/25 text-[0.72vw] font-medium transition cursor-pointer"
                        >
                          Reply
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls (matching TemplateManagementPage) */}
        <div className="flex items-center justify-between text-[0.74vw] text-slate-600 px-[1.1vw] py-[0.75vw] border-t border-slate-100 shrink-0 bg-white">
          <span>
            Showing {tickets.length > 0 ? startIndex + 1 : 0}–
            {Math.min(startIndex + pageSize, tickets.length)} of {tickets.length} Tickets
          </span>

          <div className="flex items-center gap-[0.3vw]">
            <button
              type="button"
              disabled={safeCurrentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                safeCurrentPage <= 1
                  ? 'text-slate-300 cursor-not-allowed bg-slate-50'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
              }`}
              aria-label="Previous page"
            >
              <ChevronLeft className="w-[0.9vw] h-[0.9vw]" />
            </button>

            {pageItems.map((page, i) => (
              <button
                key={i}
                type="button"
                disabled={page === '...'}
                onClick={() => typeof page === 'number' && setCurrentPage(page)}
                className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-[0.35vw] flex items-center justify-center text-[0.76vw] font-medium transition-colors ${
                  page === '...'
                    ? 'cursor-default text-slate-400'
                    : safeCurrentPage === page
                    ? 'bg-[#F05338] text-white shadow-xs cursor-pointer'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
                }`}
              >
                {page}
              </button>
            ))}

            <button
              type="button"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                safeCurrentPage >= totalPages
                  ? 'text-slate-300 cursor-not-allowed bg-slate-50'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
              }`}
              aria-label="Next page"
            >
              <ChevronRight className="w-[0.9vw] h-[0.9vw]" />
            </button>
          </div>
        </div>
      </div>
        </>
      ) : (
        (() => {
          const ticket = selectedTicket;
          const isClosed = ticket.status === 'closed';
          const messages = ticket.messages || [];
          const requesterName = ticket.requester?.name || 'Customer';

          return (
            <div className="bg-white rounded-[0.85vw] border border-gray-200 shadow-xs overflow-hidden flex flex-col h-[calc(100vh-4.2vw)] min-h-[440px]">
              {/* Top Navigation Bar */}
              <div className="px-[1.2vw] py-[0.8vw] border-b border-gray-100 flex items-center justify-between gap-[1vw] bg-[#fafafa] shrink-0">
                <div className="flex items-center gap-[0.65vw]">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTicketId(null);
                      setReplyText('');
                      if (searchParams.has('ticket')) {
                        const next = new URLSearchParams(searchParams);
                        next.delete('ticket');
                        setSearchParams(next, { replace: true });
                      }
                    }}
                    className="inline-flex items-center gap-[0.4vw] text-[0.8vw] font-semibold text-gray-700 hover:text-[#ec5137] transition cursor-pointer"
                  >
                    <ArrowLeft size="0.95vw" />
                    <span>Back to Tickets</span>
                  </button>
                  <span className="font-mono text-[0.72vw] font-medium px-[0.5vw] py-[0.12vw] bg-white text-gray-600 rounded-[0.35vw] border border-gray-200">
                    #{ticket.id}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleStatusToggle(ticket)}
                  className={`inline-flex items-center gap-[0.3vw] px-[0.75vw] py-[0.32vw] rounded-[0.45vw] border text-[0.72vw] font-medium transition cursor-pointer ${
                    isClosed
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                      : 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100'
                  }`}
                >
                  {isClosed ? <Lock size="0.75vw" /> : <CheckCircle2 size="0.75vw" />}
                  <span>{isClosed ? 'Reopen Ticket' : 'Close Ticket'}</span>
                </button>
              </div>

              {/* Ticket Summary Header */}
              <div className="px-[1.4vw] py-[0.95vw] border-b border-gray-100 space-y-[0.35vw] shrink-0">
                <div className="flex items-center gap-[0.45vw] flex-wrap">
                  <span className="text-[0.68vw] font-medium px-[0.55vw] py-[0.1vw] rounded-full bg-orange-50 text-[#ec5137] border border-orange-200">
                    {ticket.department || ticket.moduleName || ticket.moduleId || 'General'}
                  </span>
                  <span
                    className={`text-[0.66vw] font-medium px-[0.5vw] py-[0.1vw] rounded-full uppercase border ${
                      ticket.priority === 'urgent'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : ticket.priority === 'high'
                        ? 'bg-orange-50 text-orange-700 border-orange-200'
                        : 'bg-blue-50 text-blue-700 border-blue-200'
                    }`}
                  >
                    {ticket.priority || 'medium'}
                  </span>
                  <span className="text-[0.72vw] text-gray-500">
                    by <strong className="text-gray-800">{requesterName}</strong> ({ticket.requester?.email || 'No email'}) •{' '}
                    {ticket.createdAt ? new Date(ticket.createdAt).toLocaleString() : 'Recently'}
                  </span>
                </div>

                <h2 className="text-[1.02vw] font-semibold text-gray-900 leading-snug">{ticket.subject}</h2>
                <p className="text-[0.78vw] text-gray-600 leading-relaxed whitespace-pre-line">{ticket.description}</p>

                {ticket.attachments?.length > 0 && (
                  <div className="flex flex-wrap gap-[0.45vw] pt-[0.25vw]">
                    {ticket.attachments.map((att, idx) => (
                      <a
                        key={idx}
                        href={att.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-[0.3vw] px-[0.5vw] py-[0.2vw] bg-[#f8f9fa] hover:bg-orange-50 border border-gray-200 rounded-[0.35vw] text-[0.7vw] font-medium text-gray-700 transition-colors"
                      >
                        {att.url && (att.url.startsWith('data:image') || att.url.includes('/storage/')) ? (
                          <img src={att.url} alt={att.name} className="w-[1.1vw] h-[1.1vw] object-cover rounded-[0.2vw]" />
                        ) : (
                          <Paperclip size="0.72vw" className="text-gray-400" />
                        )}
                        <span className="truncate max-w-[10vw]">{att.name || `Attachment ${idx + 1}`}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {/* Live Chat Area */}
              <div className="p-[1.2vw] bg-white space-y-[0.45vw] flex-1 min-h-0 overflow-y-auto">
                {messages.length === 0 ? (
                  <div className="py-[3vw] text-center text-[0.76vw] text-gray-400">
                    No messages yet. Send the first staff reply below to respond to {requesterName}.
                  </div>
                ) : (
                  messages.map((msg, mIdx) => {
                    const isMsgAdmin = isAdminMessage(msg);
                    const dayLabel = formatDayLabel(msg.createdAt);
                    const prevMsg = mIdx > 0 ? messages[mIdx - 1] : null;
                    const prevDayLabel = prevMsg ? formatDayLabel(prevMsg.createdAt) : null;
                    const showDayPill = mIdx === 0 || dayLabel !== prevDayLabel;
                    const prevIsAdmin = prevMsg ? isAdminMessage(prevMsg) : null;
                    const isGroupStart = mIdx === 0 || prevIsAdmin !== isMsgAdmin || showDayPill;
                    const parsedDate = msg.createdAt ? new Date(msg.createdAt) : null;
                    const timeStr =
                      parsedDate && !Number.isNaN(parsedDate.getTime())
                        ? parsedDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
                        : '';
                    const senderName = isMsgAdmin
                      ? (msg.authorName || 'Flipibook Admin')
                      : (msg.authorName || requesterName || 'User');
                    const initials = (senderName || 'CU').trim().slice(0, 2).toUpperCase();
                    const userPicture = msg.authorPicture || msg.author?.picture || selectedTicket?.userPicture || null;
                    const userPictureCrop = msg.authorPicture
                      ? (msg.authorPictureCrop || null)
                      : (!msg.author?.picture && selectedTicket?.userPicture ? (selectedTicket?.userPictureCrop || null) : null);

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
                                  <div className="w-[1.6vw] h-[1.6vw] rounded-full text-white flex items-center justify-center text-[0.62vw] font-bold uppercase shrink-0" style={{ backgroundColor: getAvatarColor(requesterName || ticket.requester?.email, ticket.userAvatarColor) }}>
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
                {isOtherTyping && !isClosed && (
                  <TypingBubble
                    label={`${requesterName} is typing`}
                    className="pt-[0.5vw]"
                    avatar={
                      selectedTicket?.userPicture ? (
                        <ProfileAvatarImage picture={selectedTicket.userPicture} crop={selectedTicket.userPictureCrop || null} alt={requesterName} />
                      ) : (
                        <div className="w-full h-full text-white flex items-center justify-center text-[0.62vw] font-bold uppercase" style={{ backgroundColor: getAvatarColor(requesterName || selectedTicket?.requester?.email, selectedTicket?.userAvatarColor) }}>
                          {(requesterName || 'U').trim().slice(0, 2).toUpperCase()}
                        </div>
                      )
                    }
                  />
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Bottom Light Orange Composer */}
              {isClosed ? (
                <div className="px-[1.2vw] py-[0.85vw] bg-rose-50/60 border-t border-rose-100 text-center text-[0.76vw] text-rose-600 font-medium shrink-0">
                  Ticket closed — replies are disabled. Click &ldquo;Reopen Ticket&rdquo; above to resume.
                </div>
              ) : (
                <div className="px-[1.1vw] py-[0.65vw] bg-[#fff5f2] border-t border-[#ec5137]/15 flex items-end gap-[0.7vw] shrink-0">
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
                          handleSendReply(ticket);
                        }
                      }
                    }}
                    placeholder={`Reply to ${requesterName}...`}
                    className="flex-1 py-[0.45vw] text-[0.8vw] leading-snug bg-transparent focus:outline-none text-gray-800 placeholder-gray-400 resize-none max-h-[120px] overflow-y-auto"
                  />
                  <button
                    type="button"
                    onClick={() => { stopTyping(); handleSendReply(ticket); }}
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
      )}
    </div>
  );
}
