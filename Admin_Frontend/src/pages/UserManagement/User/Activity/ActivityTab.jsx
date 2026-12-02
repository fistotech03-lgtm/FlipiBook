import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  ArrowUpDown,
  Calendar,
  ChevronDown
} from 'lucide-react';

export default function ActivityTab({ user, loginLogs = [] }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortOrder, setSortOrder] = useState('Newest First');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [dateRange] = useState('Recent Logs');

  const activities = useMemo(() => {
    if (!Array.isArray(loginLogs) || loginLogs.length === 0) return [];
    return loginLogs.map((log, idx) => {
      const dt = new Date(log.loginTime || log.createdAt);
      const dateTime = Number.isNaN(dt.getTime())
        ? '—'
        : `${dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}, ${dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })}`;

      const eventMap = {
        SUCCESSFUL_LOGIN: 'Login',
        NEW_DEVICE_LOGIN: 'New Device Login',
        FAILED_LOGIN: 'Failed Login',
        LOGOUT: 'Logout',
      };
      const activityType = eventMap[log.eventType] || 'Login';
      const isFailed = log.eventType === 'FAILED_LOGIN' || log.status === 'REVOKED';
      const isLogout = log.eventType === 'LOGOUT' || log.status === 'LOGGED_OUT';
      const status = isFailed ? 'Failed' : isLogout ? 'Logged Out' : 'Success';
      const statusType = isFailed ? 'failed' : isLogout ? 'updated' : 'success';

      return {
        id: log._id || log.sessionId || `LOG-${idx}`,
        dateTime,
        activityType: `${activityType}${log.operatingSystem ? ` (${log.operatingSystem} · ${log.browser || 'Browser'})` : ''}`,
        ipAddress: log.ipAddress || '—',
        performedBy: log.loginMethod ? log.loginMethod.replace(/_/g, ' ') : 'User',
        status,
        statusType,
      };
    });
  }, [loginLogs]);

  const renderStatusBadge = (status, type) => {
    switch (type) {
      case 'success':
        return (
          <span className="inline-flex items-center text-[0.7vw] font-semibold text-[#16a34a] bg-[#f0fdf4] px-[0.75vw] py-[0.2vw] rounded-full">
            {status}
          </span>
        );
      case 'updated':
        return (
          <span className="inline-flex items-center text-[0.7vw] font-semibold text-[#d97706] bg-[#fef3c7] px-[0.75vw] py-[0.2vw] rounded-full">
            {status}
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center text-[0.7vw] font-semibold text-[#ef4444] bg-[#fee2e2] px-[0.75vw] py-[0.2vw] rounded-full">
            {status}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center text-[0.7vw] font-semibold text-gray-600 bg-gray-100 px-[0.75vw] py-[0.2vw] rounded-full">
            {status}
          </span>
        );
    }
  };

  const filteredActivities = useMemo(() => {
    const list = activities.filter((act) => {
      if (statusFilter !== 'All' && act.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          act.activityType.toLowerCase().includes(q) ||
          act.performedBy.toLowerCase().includes(q) ||
          act.status.toLowerCase().includes(q)
        );
      }
      return true;
    });
    if (sortOrder === 'Oldest First') return [...list].reverse();
    return list;
  }, [activities, statusFilter, searchQuery, sortOrder]);

  return (
    <div className="space-y-[1vw] font-sans">
      {/* Top Header Card */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 p-[1.1vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-[0.9vw]">
        {/* Title */}
        <div>
          <h2 className="text-[1.1vw] font-semibold text-slate-900 tracking-tight leading-none">All Activities</h2>
          <p className="text-[0.76vw] text-slate-500 mt-[0.25vw] leading-tight">
            All account activities and security logs for this user.
          </p>
        </div>

        {/* Filter Controls Bar */}
        <div className="flex items-center justify-between gap-[0.8vw] pt-[0.1vw] flex-wrap">
          <div className="relative w-full max-w-[20vw]">
            <Search
              size="0.9vw"
              className="absolute left-[0.8vw] top-1/2 -translate-y-1/2 text-[#F05338] pointer-events-none"
            />
            <input
              type="text"
              placeholder="Search activity..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-[2.3vw] pr-[0.9vw] py-[0.44vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.76vw] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all shadow-xs"
            />
          </div>

          <div className="flex items-center gap-[0.65vw] flex-wrap">
            {/* Status Filter */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setFilterOpen(!filterOpen);
                  setSortOpen(false);
                }}
                className={`inline-flex items-center gap-[0.45vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] rounded-[0.55vw] transition-all cursor-pointer shadow-xs select-none ${
                  filterOpen
                    ? 'border-[#F05338] ring-2 ring-[#F05338]/20 text-slate-800'
                    : 'border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Filter size="0.82vw" className="text-[#F05338]" />
                <span className="text-slate-500 font-normal">Status:</span>
                <span className="font-medium text-slate-800">{statusFilter}</span>
                <ChevronDown size="0.75vw" className="text-slate-400 ml-[0.1vw]" />
              </button>

              {filterOpen && (
                <div className="absolute right-0 mt-[0.4vw] w-[10vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.35vw] px-[0.3vw] z-30 text-[0.76vw]">
                  {['All', 'Success', 'Logged Out', 'Failed'].map((opt) => (
                    <button
                      key={opt}
                      onClick={() => {
                        setStatusFilter(opt);
                        setFilterOpen(false);
                      }}
                      className={`w-full text-left px-[0.8vw] py-[0.4vw] rounded-[0.4vw] transition-colors cursor-pointer ${
                        statusFilter === opt ? 'text-[#F05338] font-medium bg-orange-50/60' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Sort Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setSortOpen(!sortOpen);
                  setFilterOpen(false);
                }}
                className={`inline-flex items-center gap-[0.45vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] rounded-[0.55vw] transition-all cursor-pointer shadow-xs select-none ${
                  sortOpen
                    ? 'border-[#F05338] ring-2 ring-[#F05338]/20 text-slate-800'
                    : 'border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <ArrowUpDown size="0.82vw" className="text-[#F05338]" />
                <span className="text-slate-500 font-normal">Sort:</span>
                <span className="font-medium text-slate-800">{sortOrder}</span>
                <ChevronDown size="0.75vw" className="text-slate-400 ml-[0.1vw]" />
              </button>

              {sortOpen && (
                <div className="absolute right-0 mt-[0.4vw] w-[11vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.35vw] px-[0.3vw] z-30 text-[0.76vw]">
                  {['Newest First', 'Oldest First'].map((opt) => (
                    <button
                      key={opt}
                      onClick={() => {
                        setSortOrder(opt);
                        setSortOpen(false);
                      }}
                      className={`w-full text-left px-[0.8vw] py-[0.4vw] rounded-[0.4vw] transition-colors cursor-pointer ${
                        sortOrder === opt ? 'text-[#F05338] font-medium bg-orange-50/60' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Date Range Display */}
            <div className="inline-flex items-center gap-[0.45vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] border-slate-300 rounded-[0.55vw] text-slate-700 shadow-xs">
              <Calendar size="0.82vw" className="text-[#F05338]" />
              <span>{dateRange}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Activities Data Table */}
      <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
        <table className="w-full text-left border-collapse text-[0.76vw]">
          <thead>
            <tr className="bg-slate-50/95 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
              <th className="py-[0.75vw] px-[1.2vw] font-semibold">Date & Time</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Activity Type</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">IP Address</th>
              <th className="py-[0.75vw] px-[1vw] font-semibold">Performed By</th>
              <th className="py-[0.75vw] px-[1.2vw] font-semibold text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
            {filteredActivities.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-[3vw] text-center text-slate-500">
                  No activities found.
                </td>
              </tr>
            ) : (
              filteredActivities.map((act) => (
                <tr key={act.id} className="hover:bg-slate-50/70 transition-colors duration-150">
                  <td className="py-[0.8vw] px-[1.2vw] text-slate-600">{act.dateTime}</td>
                  <td className="py-[0.8vw] px-[1vw] font-medium text-slate-900">{act.activityType}</td>
                  <td className="py-[0.8vw] px-[1vw] font-mono text-slate-600">{act.ipAddress}</td>
                  <td className="py-[0.8vw] px-[1vw] text-slate-600">{act.performedBy}</td>
                  <td className="py-[0.8vw] px-[1.2vw] text-center">
                    {act.statusType === 'success' ? (
                      <span className="inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                        {act.status}
                      </span>
                    ) : act.statusType === 'updated' ? (
                      <span className="inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-amber-50 text-amber-700 border border-amber-200/60">
                        {act.status}
                      </span>
                    ) : (
                      <span className="inline-block px-[0.9vw] py-[0.22vw] rounded-full text-[0.72vw] font-medium bg-red-50 text-red-700 border border-red-200/60">
                        {act.status}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
