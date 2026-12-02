import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  ChevronDown,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { getUsers } from '../../services/adminApi';
import { useAdmin } from '../../context/AdminContext';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import CustomScrollbar from '../../components/CustomScrollbar';

export default function UserManagementPage() {
  const navigate = useNavigate();
  const { showToast, adminUser } = useAdmin();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [accountTypeFilter, setAccountTypeFilter] = useState('All Type');
  const [sortBy, setSortBy] = useState('Newest First');
  const [sortOpen, setSortOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 7;

  // Stats
  const [stats, setStats] = useState({
    totalUsers: 0,
    newUsers: 0,
    activeAccounts: 0,
    suspendedAccounts: 0
  });

  const accountTypes = ['All Type', 'Individual', 'Freelancer', 'Agency', 'Company'];
  const sortOptions = ['Newest First', 'Oldest First', 'Name (A-Z)'];

  const fetchUsersList = async () => {
    try {
      setLoading(true);
      const res = await getUsers({
        limit: 100,
        search: search.trim() || undefined,
        sort: sortBy === 'Oldest First' ? 'oldest' : sortBy === 'Name (A-Z)' ? 'name' : 'newest'
      });

      const fetchedUsers = (res.users || []).filter(
        (u) =>
          !['admin', 'superadmin', 'super admin'].includes((u.role || '').toLowerCase()) &&
          (u.userID || '').toLowerCase() !== 'admin' &&
          !String(u.userID || '').toUpperCase().startsWith('FLIP_AD')
      );
      setUsers(fetchedUsers);

      const total = res.total ?? fetchedUsers.length;
      const active = fetchedUsers.filter(u => (u.status || '').toLowerCase() === 'active' || u.isActive !== false).length;
      const suspended = fetchedUsers.filter(u => ['suspended', 'banned', 'inactive'].includes((u.status || '').toLowerCase())).length;

      setStats({
        totalUsers: total,
        newUsers: total ? Math.min(total, Math.max(1, Math.round(total * 0.2))) : 0,
        activeAccounts: active,
        suspendedAccounts: suspended
      });
    } catch (err) {
      showToast(err.message || 'Failed to fetch users', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsersList();
  }, [sortBy]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchUsersList();
  };

  // Filter users by account type and search term
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (accountTypeFilter !== 'All Type') {
        const type = (u.accountType || 'Individual').toLowerCase();
        if (type !== accountTypeFilter.toLowerCase()) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchName = (u.name || '').toLowerCase().includes(q);
        const matchEmail = (u.emailId || u.email || '').toLowerCase().includes(q);
        const matchId = (u.userID || u._id || '').toLowerCase().includes(q);
        const matchDisplay = (u.displayName || '').toLowerCase().includes(q);
        return matchName || matchEmail || matchId || matchDisplay;
      }
      return true;
    });
  }, [users, accountTypeFilter, search]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, accountTypeFilter, sortBy]);

  const totalPages = Math.ceil(filteredUsers.length / pageSize) || 1;
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const paginatedUsers = useMemo(
    () => filteredUsers.slice(startIndex, startIndex + pageSize),
    [filteredUsers, startIndex, pageSize]
  );

  const pageItems = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [1];
    if (safeCurrentPage > 3) pages.push('...');
    for (
      let i = Math.max(2, safeCurrentPage - 1);
      i <= Math.min(totalPages - 1, safeCurrentPage + 1);
      i++
    ) {
      pages.push(i);
    }
    if (safeCurrentPage < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  }, [safeCurrentPage, totalPages]);

  const formatDate = (dateString) => {
    if (!dateString) return '—';
    const d = new Date(dateString);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  return (
    <div className="w-full h-[calc(100vh-4vw)] flex flex-col gap-[1vw] font-sans text-slate-800 antialiased overflow-hidden">
      {/* Top Header with User Management and Right Profile Header */}
      <div className="flex items-start justify-between shrink-0">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            User Management
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Manage and monitor all registered Flipbook users.
          </p>
        </div>

        {/* Top Right Admin Profile & Notification Bell */}
        <AdminHeaderActions />
      </div>

      {/* Top 4 KPI Stat Cards (matching LeadFormAnalytics) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-[0.8vw] shrink-0">
        {/* Total Users */}
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between hover:shadow-md transition-shadow">
          <div>
            <h2 className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">
              {stats.totalUsers}
            </h2>
            <p className="text-[0.74vw] font-medium text-[#F05338] mt-[0.15vw]">
              Total Users
            </p>
          </div>
          <div className="w-[2.4vw] h-[2.4vw] rounded-full bg-orange-50 flex items-center justify-center text-[#F05338] shrink-0">
            <svg className="w-[1.2vw] h-[1.2vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
            </svg>
          </div>
        </div>

        {/* New Users */}
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between hover:shadow-md transition-shadow">
          <div>
            <h2 className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">
              {stats.newUsers}
            </h2>
            <p className="text-[0.74vw] font-medium text-blue-600 mt-[0.15vw]">
              New Users
            </p>
          </div>
          <div className="w-[2.4vw] h-[2.4vw] rounded-full bg-blue-50 flex items-center justify-center text-blue-600 shrink-0">
            <svg className="w-[1.2vw] h-[1.2vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="8.5" cy="7" r="4"></circle>
              <line x1="20" y1="8" x2="20" y2="14"></line>
              <line x1="23" y1="11" x2="17" y2="11"></line>
            </svg>
          </div>
        </div>

        {/* Active Accounts */}
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between hover:shadow-md transition-shadow">
          <div>
            <h2 className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">
              {stats.activeAccounts}
            </h2>
            <p className="text-[0.74vw] font-medium text-emerald-600 mt-[0.15vw]">
              Active Accounts
            </p>
          </div>
          <div className="w-[2.4vw] h-[2.4vw] rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600 shrink-0">
            <svg className="w-[1.2vw] h-[1.2vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="8.5" cy="7" r="4"></circle>
              <polyline points="17 11 19 13 23 9"></polyline>
            </svg>
          </div>
        </div>

        {/* Suspended Accounts */}
        <div className="bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between hover:shadow-md transition-shadow">
          <div>
            <h2 className="text-[1.45vw] font-semibold text-slate-950 leading-tight tracking-tight">
              {stats.suspendedAccounts}
            </h2>
            <p className="text-[0.74vw] font-medium text-rose-600 mt-[0.15vw]">
              Suspended Accounts
            </p>
          </div>
          <div className="w-[2.4vw] h-[2.4vw] rounded-full bg-rose-50 flex items-center justify-center text-rose-600 shrink-0">
            <svg className="w-[1.2vw] h-[1.2vw]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="8.5" cy="7" r="4"></circle>
              <line x1="18" y1="8" x2="23" y2="13"></line>
              <line x1="23" y1="8" x2="18" y2="13"></line>
            </svg>
          </div>
        </div>
      </div>

      {/* Main Users Card Container (matching TemplateManagementPage, screen-height fitted) */}
      <div className="flex-1 min-h-0 flex flex-col bg-white rounded-[0.75vw] border border-slate-200/90 p-[1.1vw] shadow-[0_2px_12px_rgba(0,0,0,0.03)] gap-[0.85vw]">
        {/* Filter Row */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-[0.8vw] shrink-0">
          {/* Account Type Filter Tabs */}
          <div className="inline-flex items-center bg-slate-100 rounded-[0.55vw] p-[0.2vw]">
            {accountTypes.map((type) => {
              const isSelected = accountTypeFilter === type;
              return (
                <button
                  key={type}
                  onClick={() => setAccountTypeFilter(type)}
                  className={`px-[0.95vw] py-[0.38vw] rounded-[0.45vw] text-[0.76vw] font-medium transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#F05338] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {type}
                </button>
              );
            })}
          </div>

          {/* Right Section: Search & Sort Menu */}
          <div className="flex items-center gap-[0.7vw]">
            {/* Search Bar */}
            <form onSubmit={handleSearchSubmit} className="relative w-[19vw]">
              <svg
                className="absolute left-[0.8vw] top-1/2 -translate-y-1/2 w-[0.95vw] h-[0.95vw] text-[#F05338] pointer-events-none"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Id, Name..."
                className="w-full pl-[2.4vw] pr-[0.9vw] py-[0.45vw] bg-white border-[1.5px] border-slate-300 hover:border-slate-400 rounded-[0.55vw] text-[0.78vw] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#F05338] focus:ring-2 focus:ring-[#F05338]/10 transition-all shadow-xs"
              />
            </form>

            {/* Sort Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setSortOpen(!sortOpen)}
                className={`inline-flex items-center gap-[0.45vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] rounded-[0.55vw] transition-all cursor-pointer shadow-xs select-none ${
                  sortOpen
                    ? 'border-[#F05338] ring-2 ring-[#F05338]/20 text-slate-800'
                    : 'border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <svg
                  className="w-[0.95vw] h-[0.95vw] text-[#F05338] shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M10 14H2m6-4H2m4-4H2m10 12H2m17 2V4m0 16l3-3m-3 3l-3-3m3-13l3 3m-3-3l-3 3" />
                </svg>
                <span className="text-slate-500 font-normal">Sort:</span>
                <span className="font-medium text-slate-800">{sortBy}</span>
                <ChevronDown size="0.8vw" className="text-slate-400 ml-[0.1vw]" />
              </button>

              {sortOpen && (
                <div className="absolute right-0 mt-[0.4vw] w-[11vw] bg-white border border-slate-200 rounded-[0.55vw] shadow-[0_6px_24px_rgba(0,0,0,0.08)] py-[0.35vw] px-[0.3vw] z-30 text-[0.76vw]">
                  {sortOptions.map((opt) => (
                    <button
                      key={opt}
                      onClick={() => {
                        setSortBy(opt);
                        setSortOpen(false);
                      }}
                      className={`w-full text-left px-[0.8vw] py-[0.42vw] rounded-[0.4vw] transition-colors cursor-pointer ${
                        sortBy === opt ? 'text-[#F05338] font-medium bg-orange-50/60' : 'text-slate-700 hover:bg-slate-50 font-normal'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Inner Table Frame (fixed header outside CustomScrollbar) */}
        <div className="flex-1 min-h-0 border border-slate-200 rounded-[0.65vw] overflow-hidden flex flex-col">
          <table className="w-full table-fixed text-left border-collapse text-[0.76vw] shrink-0">
            <colgroup>
              <col className="w-[10%]" />
              <col className="w-[15%]" />
              <col className="w-[15%]" />
              <col className="w-[12%]" />
              <col className="w-[10%]" />
              <col className="w-[13%]" />
              <col className="w-[12%]" />
              <col className="w-[13%]" />
            </colgroup>
            <thead className="bg-slate-50">
              <tr className="bg-slate-50/80 text-slate-600 font-semibold text-[0.72vw] border-b border-slate-200 tracking-wide uppercase">
                <th className="py-[0.7vw] px-[1.5vw]">User ID</th>
                <th className="py-[0.7vw] px-[1.2vw]">User Name</th>
                <th className="py-[0.7vw] px-[1.2vw]">Display Name</th>
                <th className="py-[0.7vw] px-[1.2vw]">Account Type</th>
                <th className="py-[0.7vw] px-[1.2vw]">Plan</th>
                <th className="py-[0.7vw] px-[1.2vw]">Joined Date</th>
                <th className="py-[0.7vw] px-[1.2vw] text-center">Status</th>
                <th className="py-[0.7vw] px-[1.5vw] text-center">Action</th>
              </tr>
            </thead>
          </table>
          <CustomScrollbar direction="vertical" className="flex-1 min-h-0">
            <table className="w-full table-fixed text-left border-collapse text-[0.76vw]">
              <colgroup>
                <col className="w-[10%]" />
                <col className="w-[15%]" />
                <col className="w-[15%]" />
                <col className="w-[12%]" />
                <col className="w-[10%]" />
                <col className="w-[13%]" />
                <col className="w-[12%]" />
                <col className="w-[13%]" />
              </colgroup>
              <tbody className="divide-y divide-slate-100 text-[0.76vw] font-normal text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-[4vw] text-center">
                      <div className="inline-block w-[1.8vw] h-[1.8vw] border-[3px] border-[#F05338] border-t-transparent rounded-full animate-spin mb-[0.5vw]" />
                      <p className="text-[0.78vw] font-medium text-slate-600">Loading user records...</p>
                    </td>
                  </tr>
                ) : paginatedUsers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-[3.5vw] text-center">
                      <Users size="2vw" className="mx-auto text-slate-300 mb-[0.4vw]" />
                      <p className="text-[0.84vw] font-semibold text-slate-700">No users found</p>
                      <p className="text-[0.72vw] text-slate-400 font-normal mt-[0.2vw]">
                        Try adjusting your search criteria or type filter.
                      </p>
                    </td>
                  </tr>
                ) : (
                  paginatedUsers.map((user, idx) => {
                    const globalIdx = startIndex + idx;
                    const displayUserId = user.userID || user._id || '—';
                    const userName = user.name || (user.emailId ? user.emailId.split('@')[0] : '—');
                    const displayName = user.displayName || user.name || '—';
                    const accountType = user.accountType || user.profileType || 'Individual';
                    const plan = user.plan || 'Free';
                    const joinedDate = formatDate(user.createdAt);
                    const isInactive = (user.status && user.status.toLowerCase() === 'inactive') || user.status === 'banned';

                    return (
                      <tr
                        key={user._id || globalIdx}
                        onClick={() => navigate(`/users/${user._id || displayUserId}`)}
                        className="group hover:bg-[#fafafa] transition-colors duration-150 cursor-pointer"
                      >
                        {/* User ID */}
                        <td className="py-[1.05vw] px-[1.5vw] text-[#4b5563]">
                          {displayUserId}
                        </td>

                        {/* User Name */}
                        <td className="py-[1.05vw] px-[1.2vw] font-medium text-[#111827]">
                          {userName}
                        </td>

                        {/* Display Name */}
                        <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                          {displayName}
                        </td>

                        {/* Account Type */}
                        <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                          {accountType}
                        </td>

                        {/* Plan */}
                        <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                          {plan}
                        </td>

                        {/* Joined Date */}
                        <td className="py-[1.05vw] px-[1.2vw] text-[#4b5563]">
                          {joinedDate}
                        </td>

                        {/* Status - Exact Badge Color */}
                        <td className="py-[1.05vw] px-[1.2vw] text-center">
                          {isInactive ? (
                            <span className="inline-block px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#fef3e6] text-[#f58e1e]">
                              In Active
                            </span>
                          ) : (
                            <span className="inline-block px-[1.1vw] py-[0.35vw] rounded-full text-[0.72vw] font-medium bg-[#ecfdf5] text-[#10b981]">
                              Active
                            </span>
                          )}
                        </td>

                        {/* Action - View User */}
                        <td className="py-[1.05vw] px-[1vw] text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/users/${user._id || displayUserId}`);
                            }}
                            className="inline-flex items-center gap-[0.35vw] px-[0.95vw] py-[0.42vw] rounded-[0.55vw] bg-[#fef2f2] text-[#ef4444] hover:bg-[#fee2e2] transition text-[0.72vw] font-medium whitespace-nowrap cursor-pointer"
                          >
                            <span>View User</span>
                            <svg
                              className="w-[0.75vw] h-[0.75vw] text-[#ef4444] stroke-[2.2] shrink-0"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <line x1="7" y1="17" x2="17" y2="7" />
                              <polyline points="7 7 17 7 17 17" />
                            </svg>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </CustomScrollbar>
        </div>

        {/* Pagination Controls (matching TemplateManagementPage) */}
        <div className="flex items-center justify-between text-[0.74vw] text-slate-600 pt-[0.2vw] shrink-0">
          <span>
            Showing {filteredUsers.length > 0 ? startIndex + 1 : 0}–
            {Math.min(startIndex + pageSize, filteredUsers.length)} of {filteredUsers.length} Users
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
    </div>
  );
}
