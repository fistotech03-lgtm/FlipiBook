import React from 'react';
import { 
  Plus, 
  Search, 
  CheckCircle2, 
  CircleDot, 
  X, 
  AlertTriangle, 
  RotateCcw, 
  Paperclip, 
  MessageSquare, 
  ChevronRight, 
  ChevronLeft, 
  Trash2, 
  Loader2,
  Ticket as TicketIcon,
  Clock,
  CheckCircle,
  FileText
} from 'lucide-react';
import { Icon } from '@iconify/react';
import RaiseTicketModal from './RaiseTicketModal';
import { TICKET_MODULES } from './data/ticketData';
import CustomDropdown from '../../CustomDropdown';
import { useTickets } from './hooks';
import { formatDateTime, formatDateOnly } from './utils';

export default function Tickets() {
  const {
    currentUser,
    isAdminUser,
    filteredTickets,
    paginatedTickets,
    counts,
    isLoading,
    hasLoadedOnce,
    totalPages,
    currentPage,
    setCurrentPage,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    categoryFilter,
    setCategoryFilter,
    dateFilter,
    setDateFilter,
    customDate,
    setCustomDate,
    isRaiseModalOpen,
    setIsRaiseModalOpen,
    ticketToDelete,
    setTicketToDelete,
    hasActiveFilters,
    clearFilters,
    handleRaiseTicket,
    handleConfirmDelete,
    handleSelectTicket
  } = useTickets(8);

  const ITEMS_PER_PAGE = 8;

  // 4 Top Summary Cards (matching screenshot)
  const statCards = [
    {
      id: 'total',
      count: counts.total,
      label: 'Total Tickets Raised',
      barColor: 'bg-[#FF5733]',
      icon: 'lucide:ticket',
      iconColor: 'text-[#FF5733]',
      iconBg: 'bg-red-50/80'
    },
    {
      id: 'open',
      count: counts.open,
      label: 'Open Tickets',
      barColor: 'bg-amber-400',
      icon: 'lucide:clock',
      iconColor: 'text-amber-500',
      iconBg: 'bg-amber-50/80'
    },
    {
      id: 'waiting',
      count: counts.waiting || 0,
      label: 'Waiting for you',
      barColor: 'bg-blue-600',
      icon: 'lucide:message-square',
      iconColor: 'text-blue-600',
      iconBg: 'bg-blue-50/80'
    },
    {
      id: 'resolved',
      count: counts.resolved || counts.closed || 0,
      label: 'Resolved',
      barColor: 'bg-emerald-600',
      icon: 'lucide:check-circle',
      iconColor: 'text-emerald-600',
      iconBg: 'bg-emerald-50/80'
    }
  ];

  // Tab definitions matching screenshot: All Tickets, Open, Waiting for you, Resolved
  const tabs = [
    { id: 'all', label: `All Tickets (${counts.total})` },
    { id: 'open', label: `Open (${counts.open})` },
    { id: 'waiting', label: `Waiting for you (${counts.waiting || 0})` },
    { id: 'resolved', label: `Resolved (${counts.resolved || counts.closed || 0})` }
  ];

  // Helper for category badge styling matching screenshot
  const getCategoryBadgeStyle = (categoryName = '') => {
    const c = categoryName.toLowerCase();
    if (c.includes('technical')) return 'bg-orange-50 text-orange-600 border-orange-100';
    if (c.includes('billing') || c.includes('payment')) return 'bg-blue-50 text-blue-600 border-blue-100';
    if (c.includes('upload')) return 'bg-red-50 text-red-500 border-red-100';
    if (c.includes('3d')) return 'bg-purple-50 text-purple-600 border-purple-100';
    return 'bg-gray-50 text-gray-700 border-gray-200';
  };

  return (
    <div className="w-full h-full flex flex-col bg-white p-[1.5vw] overflow-hidden select-none font-sans">
      {/* Top Header: Title, Subtitle & Orange "Raise a Ticket" Button */}
      <div className="flex items-start justify-between gap-[2vw] mb-[1.6vw]">
        <div>
          <div className="flex items-center gap-[0.55vw]">
            <h1 className="text-[1.35vw] font-bold text-gray-900 tracking-tight leading-none">
              Help & Support
            </h1>
            {isAdminUser && (
              <span className="px-[0.65vw] py-[0.15vw] rounded-full text-[0.68vw] font-medium bg-purple-100 text-purple-700 border border-purple-200">
                Staff Admin View
              </span>
            )}
          </div>
          <p className="text-[0.78vw] text-gray-500 mt-[0.35vw] font-normal">
            Facing an issue or have a question ? Raise a support ticket and we'll get back to you.
          </p>
        </div>

        {/* Raise a Ticket Button (Matching Billing action button style) */}
        <button
          type="button"
          onClick={() => setIsRaiseModalOpen(true)}
          className="h-[2.15vw] flex items-center gap-[0.35vw] bg-[#FF5733] hover:bg-[#E04D2D] active:scale-[0.98] text-white text-[0.78vw] font-semibold px-[0.95vw] rounded-[0.55vw] shadow-xs transition-all cursor-pointer whitespace-nowrap"
        >
          <Icon icon="lucide:headset" className="w-[0.85vw] h-[0.85vw]" />
          <span>Raise a Ticket</span>
        </button>
      </div>

      {/* 4 Summary Cards Row (matching Admin Ticket cards) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-[0.8vw] mb-[1.3vw]">
        {statCards.map((card) => {
          const countColor =
            card.id === 'open'
              ? 'text-emerald-600'
              : card.id === 'waiting'
              ? 'text-[#F05338]'
              : card.id === 'resolved'
              ? 'text-slate-700'
              : 'text-slate-950';
          const labelColor =
            card.id === 'open'
              ? 'text-emerald-700'
              : card.id === 'waiting'
              ? 'text-[#F05338]'
              : card.id === 'resolved'
              ? 'text-slate-500'
              : 'text-slate-600';

          return (
            <div
              key={card.id}
              className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-md transition-shadow"
            >
              <p className={`text-[1.45vw] font-semibold leading-tight tracking-tight ${countColor}`}>
                {card.count}
              </p>
              <p className={`text-[0.74vw] font-medium mt-[0.15vw] whitespace-nowrap ${labelColor}`}>
                {card.label}
              </p>
            </div>
          );
        })}
      </div>

      {/* Toolbar Card: Tabs + Search + Dropdown Filter (matching Admin Ticket toolbar) */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 px-[1.1vw] py-[0.85vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] mb-[1.2vw] flex items-center justify-between flex-wrap gap-[1vw]">
        {/* Status Tabs */}
        <div className="flex items-center gap-[1.4vw]">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`text-[0.78vw] font-medium pb-[0.2vw] transition-all relative cursor-pointer ${
                statusFilter === tab.id
                  ? 'text-[#FF5733] font-semibold border-b-2 border-[#FF5733]'
                  : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Search & Sort Controls */}
        <div className="flex items-center gap-[0.8vw]">
          {/* Search Input */}
          <div className="relative flex items-center">
            <Icon
              icon="lucide:search"
              className="w-[0.85vw] h-[0.85vw] text-gray-400 absolute left-[0.7vw] pointer-events-none"
            />
            <input
              type="text"
              placeholder="Search tickets..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-[2.15vw] pl-[2vw] pr-[0.8vw] bg-white border border-gray-200 rounded-[0.55vw] text-[0.78vw] font-normal text-gray-700 placeholder-gray-400 focus:outline-none focus:border-[#FF5733] shadow-xs w-[14vw] transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-[0.6vw] top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-[0.1vw] cursor-pointer"
              >
                <X className="w-[0.75vw] h-[0.75vw]" />
              </button>
            )}
          </div>

          {/* Module Category Filter */}
          <div className="relative">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-[2.15vw] appearance-none pl-[2vw] pr-[1.8vw] bg-white border border-gray-200 rounded-[0.55vw] text-[0.78vw] font-medium text-gray-700 focus:outline-none focus:border-[#FF5733] shadow-xs cursor-pointer"
            >
              <option value="all">Recent First</option>
              {TICKET_MODULES.filter(m => m.id !== 'all').map(mod => (
                <option key={mod.id} value={mod.id}>{mod.name}</option>
              ))}
            </select>
            <Icon
              icon="iconoir:sort"
              className="w-[0.8vw] h-[0.8vw] text-gray-500 absolute left-[0.7vw] top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <Icon
              icon="lucide:chevron-down"
              className="w-[0.8vw] h-[0.8vw] text-gray-400 absolute right-[0.6vw] top-1/2 -translate-y-1/2 pointer-events-none"
            />
          </div>
        </div>
      </div>

      {/* Table View (Admin Ticket card style) */}
      <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200/80 text-[0.7vw] font-semibold text-slate-500 uppercase tracking-wider select-none">
                    <th className="py-[0.75vw] px-[1vw]">Ticket</th>
                    <th className="py-[0.75vw] px-[1vw]">Department</th>
                    <th className="py-[0.75vw] px-[1vw]">Priority</th>
                    <th className="py-[0.75vw] px-[1vw]">Status</th>
                    <th className="py-[0.75vw] px-[1vw]">Updated</th>
                    <th className="py-[0.75vw] px-[1vw] text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[0.78vw]">
                  {!hasLoadedOnce && isLoading ? (
                    <tr>
                      <td colSpan={6} className="py-[4vw] text-center">
                        <div className="flex flex-col items-center justify-center text-gray-400 gap-[0.5vw]">
                          <Loader2 className="w-[1.6vw] h-[1.6vw] animate-spin text-[#ec5137]" />
                          <p className="text-[0.78vw] font-medium text-gray-600">Loading support tickets...</p>
                        </div>
                      </td>
                    </tr>
                  ) : filteredTickets.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-[3.5vw] text-center">
                        <div className="flex flex-col items-center justify-center">
                          <div className="w-[3vw] h-[3vw] rounded-full bg-orange-50 text-[#FF5733] flex items-center justify-center mb-[0.75vw]">
                            <Search className="w-[1.4vw] h-[1.4vw]" />
                          </div>
                          <h3 className="text-[0.92vw] font-semibold text-gray-800 mb-[0.25vw]">No tickets found</h3>
                          <p className="text-[0.72vw] text-gray-500 max-w-[22vw] mb-[1vw] font-normal leading-relaxed">
                            {hasActiveFilters
                              ? 'No tickets match the selected status, category, or search filters. Try clearing filters to see all tickets.'
                              : 'You have not submitted any support tickets yet. Click "Raise a Ticket" whenever you need assistance.'}
                          </p>
                          {hasActiveFilters ? (
                            <button
                              type="button"
                              onClick={clearFilters}
                              className="h-[2.05vw] px-[1vw] rounded-[0.5vw] bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 text-[0.74vw] font-medium transition-colors cursor-pointer shadow-xs active:scale-[0.98]"
                            >
                              Clear All Filters
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setIsRaiseModalOpen(true)}
                              className="h-[2.05vw] px-[1vw] bg-[#FF5733] hover:bg-[#E04D2D] text-white text-[0.74vw] font-semibold rounded-[0.5vw] shadow-xs transition-all duration-150 active:scale-95 cursor-pointer flex items-center gap-[0.35vw]"
                            >
                              <Icon icon="lucide:headset" className="w-[0.82vw] h-[0.82vw]" />
                              <span>Raise Your First Ticket</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedTickets.map((ticket, index) => {
                      const isResolved = ticket.status === 'closed' || ticket.status === 'resolved';
                      const isWaiting = ticket.status === 'waiting' || (ticket.statusText && ticket.statusText.toLowerCase().includes('waiting'));
                      const messages = ticket.messages || [];
                      const lastMsg = messages.length > 0 ? messages[messages.length - 1] : null;
                      const categoryName = ticket.department || ticket.moduleName || ticket.moduleId || 'General';
                      const lastUpdated = formatDateTime(lastMsg?.createdAt || ticket.updatedAt || ticket.lastUpdated || ticket.createdAt || ticket.submittedAt);
                      const ticketIdStr = String(ticket.id).startsWith('#') ? ticket.id : `#${ticket.id}`;

                      let statusLabel = 'Open';
                      let statusPillClass = 'bg-[#DCFCE7] text-[#16A34A] border-[#bbf7d0]';
                      let StatusIconComp = CircleDot;

                      if (isResolved) {
                        statusLabel = 'Resolved';
                        statusPillClass = 'bg-gray-100 text-gray-600 border-gray-200';
                        StatusIconComp = CheckCircle2;
                      } else if (isWaiting) {
                        statusLabel = 'Waiting';
                        statusPillClass = 'bg-blue-50 text-blue-600 border-blue-200';
                        StatusIconComp = MessageSquare;
                      }

                      return (
                        <tr
                          key={ticket.id || index}
                          onClick={() => handleSelectTicket(ticket)}
                          className="hover:bg-[#fff5f2]/50 transition-colors cursor-pointer"
                        >
                          {/* Ticket ID, Subject & Last Message Preview */}
                          <td className="py-[0.85vw] px-[1vw] max-w-[26vw]">
                            <div className="flex items-center gap-[0.45vw]">
                              <span className="font-mono text-[0.68vw] font-semibold px-[0.45vw] py-[0.1vw] bg-slate-100 text-slate-600 rounded-[0.3vw] shrink-0">
                                {ticketIdStr}
                              </span>
                              <span className="font-semibold text-slate-900 truncate">{ticket.subject}</span>
                            </div>
                            <p className="text-[0.72vw] text-slate-500 truncate mt-[0.18vw]">
                              {lastMsg ? lastMsg.content : ticket.description}
                            </p>
                          </td>

                          {/* Department Pill */}
                          <td className="py-[0.85vw] px-[1vw]">
                            <span className="px-[0.55vw] py-[0.15vw] rounded-full bg-slate-100 text-slate-700 text-[0.68vw] font-medium whitespace-nowrap">
                              {categoryName}
                            </span>
                          </td>

                          {/* Priority Pill */}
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

                          {/* Status Pill */}
                          <td className="py-[0.85vw] px-[1vw]">
                            <span
                              className={`inline-flex items-center gap-[0.25vw] px-[0.6vw] py-[0.2vw] rounded-full text-[0.68vw] font-medium border ${statusPillClass}`}
                            >
                              <StatusIconComp size="0.72vw" />
                              <span>{statusLabel}</span>
                            </span>
                          </td>

                          {/* Updated + Message & Attachment Counts */}
                          <td className="py-[0.85vw] px-[1vw] text-[0.72vw] text-slate-500">
                            <div className="whitespace-nowrap">{lastUpdated}</div>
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

                          {/* Action Button */}
                          <td className="py-[0.85vw] px-[1vw] text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectTicket(ticket);
                              }}
                              className="px-[0.75vw] py-[0.35vw] rounded-[0.45vw] bg-[#fff5f2] hover:bg-[#ec5137] text-[#ec5137] hover:text-white border border-[#ec5137]/25 text-[0.72vw] font-medium transition cursor-pointer"
                            >
                              {isResolved ? 'View' : 'Reply'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          {/* Pagination Row (matching Admin Table Pagination) */}
          <div className="flex items-center justify-between text-[0.74vw] text-slate-600 px-[1.1vw] py-[0.75vw] border-t border-slate-100 shrink-0">
            <span>
              Showing {filteredTickets.length > 0 ? (currentPage - 1) * ITEMS_PER_PAGE + 1 : 0}–
              {Math.min(currentPage * ITEMS_PER_PAGE, filteredTickets.length)} of {filteredTickets.length} Tickets
            </span>

            <div className="flex items-center gap-[0.3vw]">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                  currentPage <= 1
                    ? 'text-slate-300 cursor-not-allowed bg-slate-50'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer'
                }`}
                aria-label="Previous page"
              >
                <ChevronLeft className="w-[0.9vw] h-[0.9vw]" />
              </button>

              {Array.from({ length: Math.max(1, totalPages) }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  type="button"
                  onClick={() => setCurrentPage(page)}
                  className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-[0.35vw] flex items-center justify-center text-[0.76vw] font-medium transition-colors cursor-pointer ${
                    currentPage === page
                      ? 'bg-[#F05338] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  {page}
                </button>
              ))}

              <button
                type="button"
                disabled={currentPage >= Math.max(1, totalPages)}
                onClick={() => setCurrentPage((p) => Math.min(Math.max(1, totalPages), p + 1))}
                className={`w-[1.75vw] h-[1.75vw] min-w-[26px] min-h-[26px] rounded-[0.35vw] flex items-center justify-center text-[0.8vw] font-medium transition-colors ${
                  currentPage >= Math.max(1, totalPages)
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

      {/* Delete / Cancel Ticket Confirmation Modal */}
      {ticketToDelete && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center p-[1vw] bg-black/40 backdrop-blur-[2px] animate-in fade-in duration-150">
          <div className="bg-white rounded-[0.9vw] shadow-xl w-full max-w-[28vw] p-[1.4vw] border border-gray-100 flex flex-col">
            <div className="flex items-center gap-[0.7vw] mb-[0.8vw]">
              <div className="w-[2.4vw] h-[2.4vw] rounded-[0.55vw] bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-[1.2vw] h-[1.2vw]" />
              </div>
              <div>
                <h3 className="text-[0.95vw] font-semibold text-gray-800">
                  Cancel Ticket #{ticketToDelete.id}?
                </h3>
                <p className="text-[0.72vw] text-gray-500 font-normal">
                  This will remove your request before support team replies
                </p>
              </div>
            </div>

            <p className="text-[0.74vw] text-gray-600 mb-[1.2vw] leading-relaxed font-normal bg-[#f8f9fa] p-[0.75vw] rounded-[0.55vw] border border-gray-200">
              Are you sure you want to cancel & delete <strong className="text-gray-900 font-medium">"{ticketToDelete.subject}"</strong>? This action cannot be undone.
            </p>

            <div className="flex items-center justify-end gap-[0.6vw]">
              <button
                type="button"
                onClick={() => setTicketToDelete(null)}
                className="h-[2.15vw] px-[0.95vw] rounded-[0.55vw] border border-gray-200 hover:bg-gray-50 text-[0.78vw] font-medium text-gray-700 transition-colors cursor-pointer shadow-xs"
              >
                Keep Ticket
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="h-[2.15vw] px-[1vw] text-[0.78vw] font-medium text-white bg-red-600 hover:bg-red-700 rounded-[0.55vw] transition-colors shadow-xs cursor-pointer flex items-center gap-[0.35vw] active:scale-[0.98]"
              >
                <Trash2 className="w-[0.8vw] h-[0.8vw]" />
                <span>Yes, Cancel Ticket</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Raise Ticket Modal */}
      <RaiseTicketModal 
        isOpen={isRaiseModalOpen}
        onClose={() => setIsRaiseModalOpen(false)}
        onSubmit={handleRaiseTicket}
        defaultModuleId={categoryFilter === 'all' ? 'my-flipbooks' : categoryFilter}
        currentUser={currentUser}
      />
    </div>
  );
}
