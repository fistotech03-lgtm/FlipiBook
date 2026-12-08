import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  LifeBuoy,
  MessageSquare,
  Activity,
  RefreshCw,
  ArrowUpRight,
  Layers,
  Box,
  ShieldCheck,
  Clock,
  CheckCircle2,
  CircleDot
} from 'lucide-react';
import AdminHeaderActions from '../components/AdminHeaderActions';
import { getDashboardOverview, getMicroservicesHealth } from '../services/api/dashboardApi';
import { getUsers } from '../services/api/usersApi';
import { getAdminTickets } from '../services/api/ticketsApi';
import { getForumDiscussions, getForumStats } from '../services/api/forumApi';
import { ProfileAvatarImage } from '../components/profile/ProfileMedia';
import { getAvatarColor } from '../utils/profile/profileMedia';

const formatRelativeTime = (dateString) => {
  if (!dateString) return 'Just now';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
};

export default function DashboardPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [servicesHealth, setServicesHealth] = useState([]);
  const [userStats, setUserStats] = useState({ total: 0, active: 0 });
  const [ticketStats, setTicketStats] = useState({ total: 0, open: 0, closed: 0 });
  const [forumStats, setForumStats] = useState({ total: 0, awaitingAdmin: 0, answered: 0 });
  const [recentTickets, setRecentTickets] = useState([]);
  const [recentDiscussions, setRecentDiscussions] = useState([]);
  const [recentUsers, setRecentUsers] = useState([]);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      const [overviewRes, healthRes, usersRes, ticketsRes, forumListRes, forumStatsRes] =
        await Promise.allSettled([
          getDashboardOverview(),
          getMicroservicesHealth(),
          getUsers({ limit: 5, page: 1 }),
          getAdminTickets({ limit: 5, page: 1 }),
          getForumDiscussions({ limit: 5, page: 1, sort: 'newest' }),
          getForumStats()
        ]);

      if (overviewRes.status === 'fulfilled' && overviewRes.value) {
        setOverview(overviewRes.value.data || overviewRes.value);
      }

      if (healthRes.status === 'fulfilled' && healthRes.value) {
        const list = healthRes.value.services || healthRes.value.data || [];
        if (Array.isArray(list)) setServicesHealth(list);
      }

      if (usersRes.status === 'fulfilled' && usersRes.value) {
        const payload = usersRes.value;
        const usersList = payload.users || payload.data || [];
        const total = payload.stats?.totalUsers ?? payload.total ?? usersList.length ?? 0;
        const active = payload.stats?.activeAccounts ?? usersList.filter((u) => u.status !== 'inactive' && u.status !== 'banned').length;
        setUserStats({ total, active });
        setRecentUsers(Array.isArray(usersList) ? usersList.slice(0, 5) : []);
      }

      if (ticketsRes.status === 'fulfilled' && ticketsRes.value) {
        const payload = ticketsRes.value;
        const list = payload.data || payload.tickets || [];
        const counts = payload.counts || {};
        setTicketStats({
          total: counts.total ?? payload.pagination?.total ?? list.length ?? 0,
          open: counts.open ?? list.filter((t) => t.status !== 'closed').length,
          closed: counts.closed ?? list.filter((t) => t.status === 'closed').length
        });
        setRecentTickets(Array.isArray(list) ? list.slice(0, 5) : []);
      }

      if (forumListRes.status === 'fulfilled' && forumListRes.value) {
        const posts = forumListRes.value.posts || forumListRes.value.data || [];
        setRecentDiscussions(Array.isArray(posts) ? posts.slice(0, 5) : []);
      }

      if (forumStatsRes.status === 'fulfilled' && forumStatsRes.value) {
        const st = forumStatsRes.value.stats || forumStatsRes.value.data || forumStatsRes.value;
        setForumStats({
          total: st.total ?? 0,
          awaitingAdmin: st.awaitingAdmin ?? 0,
          answered: st.answered ?? 0
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const healthyCount = servicesHealth.filter(
    (s) => String(s.status || '').toLowerCase() === 'healthy' || String(s.status || '').toLowerCase() === 'up' || s.ok === true
  ).length;

  const kpiCards = [
    {
      label: 'Total Users',
      value: overview?.totalUsers ?? userStats.total,
      sub: `${overview?.activeUsers ?? userStats.active} active accounts`,
      color: 'text-slate-950',
      subColor: 'text-slate-500',
      iconBg: 'bg-blue-50 text-blue-600',
      icon: Users,
      to: '/users'
    },
    {
      label: 'Open Support Tickets',
      value: ticketStats.open,
      sub: `${ticketStats.total} total • ${ticketStats.closed} closed`,
      color: 'text-emerald-600',
      subColor: 'text-emerald-700',
      iconBg: 'bg-emerald-50 text-emerald-600',
      icon: LifeBuoy,
      to: '/tickets'
    },
    {
      label: 'Forum Awaiting Reply',
      value: forumStats.awaitingAdmin,
      sub: `${forumStats.total} discussions • ${forumStats.answered} answered`,
      color: 'text-[#F05338]',
      subColor: 'text-[#F05338]',
      iconBg: 'bg-orange-50 text-[#F05338]',
      icon: MessageSquare,
      to: '/forum'
    },
    {
      label: 'Platform Health',
      value: servicesHealth.length > 0 ? `${healthyCount}/${servicesHealth.length}` : 'Online',
      sub: servicesHealth.length > 0 ? 'Microservices operational' : 'Core services operational',
      color: 'text-indigo-600',
      subColor: 'text-slate-500',
      iconBg: 'bg-indigo-50 text-indigo-600',
      icon: Activity,
      to: null
    }
  ];

  const quickLinks = [
    {
      title: 'User Management',
      desc: 'Inspect accounts, plans, and user activity',
      icon: Users,
      accent: 'bg-blue-50 text-blue-600',
      to: '/users'
    },
    {
      title: 'Template Management',
      desc: 'Review submitted templates and publish updates',
      icon: Layers,
      accent: 'bg-orange-50 text-[#F05338]',
      to: '/templates'
    },
    {
      title: '3D Editor Assets',
      desc: 'Manage 3D models, materials, and studio assets',
      icon: Box,
      accent: 'bg-purple-50 text-purple-600',
      to: '/3d-editor-assets'
    },
    {
      title: 'Role & Access Control',
      desc: 'Configure admin permissions and staff roles',
      icon: ShieldCheck,
      accent: 'bg-emerald-50 text-emerald-600',
      to: '/management/role-access'
    }
  ];

  return (
    <div className="w-full space-y-[1.1vw] font-sans pb-[2vw] text-slate-800 antialiased">
      {/* Top Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
            Dashboard
          </h1>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Overview of platform activity, statistics, and system health.
          </p>
        </div>

        <div className="flex items-center gap-[0.65vw]">
          <button
            type="button"
            onClick={loadDashboardData}
            disabled={loading}
            className="inline-flex items-center gap-[0.35vw] px-[0.85vw] py-[0.42vw] bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-950 border border-slate-300 rounded-[0.45vw] text-[0.74vw] font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-[0.85vw] h-[0.85vw] text-slate-600 ${loading ? 'animate-spin text-[#F05338]' : ''}`} />
            <span>Refresh</span>
          </button>
          <AdminHeaderActions />
        </div>
      </div>

      {/* 4 KPI Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-[0.8vw]">
        {kpiCards.map((card) => {
          const IconComp = card.icon;
          return (
            <div
              key={card.label}
              onClick={() => card.to && navigate(card.to)}
              className={`bg-white rounded-[0.75vw] p-[0.95vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] flex items-center justify-between transition-all ${
                card.to ? 'hover:shadow-md hover:border-slate-300 cursor-pointer' : ''
              }`}
            >
              <div>
                <p className={`text-[1.45vw] font-semibold leading-tight tracking-tight ${card.color}`}>
                  {loading ? '—' : card.value}
                </p>
                <p className="text-[0.74vw] font-medium text-slate-700 mt-[0.15vw]">
                  {card.label}
                </p>
                <p className={`text-[0.66vw] mt-[0.12vw] ${card.subColor}`}>
                  {card.sub}
                </p>
              </div>
              <div className={`w-[2.4vw] h-[2.4vw] rounded-full flex items-center justify-center shrink-0 ${card.iconBg}`}>
                <IconComp className="w-[1.15vw] h-[1.15vw]" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Main 2-Column Activity Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-[1vw]">
        {/* Recent Support Tickets */}
        <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col">
          <div className="px-[1.1vw] py-[0.85vw] border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-[0.92vw] font-semibold text-slate-900">Recent Support Tickets</h2>
              <p className="text-[0.7vw] text-slate-500">Latest client inquiries requiring attention</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/tickets')}
              className="inline-flex items-center gap-[0.25vw] text-[0.72vw] font-medium text-[#F05338] hover:underline cursor-pointer"
            >
              <span>View All</span>
              <ArrowUpRight className="w-[0.85vw] h-[0.85vw]" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {loading && recentTickets.length === 0 ? (
              <div className="py-[2.5vw] text-center text-[0.76vw] text-slate-400">Loading tickets...</div>
            ) : recentTickets.length === 0 ? (
              <div className="py-[2.5vw] text-center text-[0.76vw] text-slate-400">No support tickets yet.</div>
            ) : (
              recentTickets.map((ticket) => {
                const isClosed = ticket.status === 'closed';
                const reqName = ticket.requester?.name || 'Customer';
                const initials = reqName.trim().slice(0, 2).toUpperCase();
                const reqPic = ticket.userPicture || ticket.requester?.picture || null;
                const reqPicCrop = ticket.userPicture ? (ticket.userPictureCrop || null) : null;
                return (
                  <div
                    key={ticket.id}
                    onClick={() => navigate('/tickets')}
                    className="px-[1.1vw] py-[0.75vw] hover:bg-[#fff5f2]/50 transition-colors cursor-pointer flex items-center justify-between gap-[0.8vw]"
                  >
                    <div className="flex items-center gap-[0.65vw] min-w-0 flex-1">
                      {reqPic ? (
                        <div className="w-[1.9vw] h-[1.9vw] rounded-full overflow-hidden border border-slate-100 shrink-0"><ProfileAvatarImage picture={reqPic} crop={reqPicCrop} alt={reqName} /></div>
                      ) : (
                        <div className="w-[1.9vw] h-[1.9vw] rounded-full text-white flex items-center justify-center text-[0.62vw] font-bold uppercase shrink-0" style={{ backgroundColor: getAvatarColor(reqName || ticket.requester?.email, ticket.userAvatarColor) }}>
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-[0.4vw]">
                          <span className="font-mono text-[0.64vw] font-semibold px-[0.4vw] py-[0.06vw] bg-slate-100 text-slate-600 rounded-[0.25vw] shrink-0">
                            #{ticket.id}
                          </span>
                          <span className="text-[0.78vw] font-medium text-slate-900 truncate">{ticket.subject}</span>
                        </div>
                        <p className="text-[0.68vw] text-slate-400 truncate mt-[0.1vw]">
                          {reqName} • {formatRelativeTime(ticket.updatedAt || ticket.createdAt)}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-[0.22vw] px-[0.55vw] py-[0.15vw] rounded-full text-[0.66vw] font-medium border shrink-0 ${
                        isClosed
                          ? 'bg-gray-100 text-gray-600 border-gray-200'
                          : 'bg-[#DCFCE7] text-[#16A34A] border-[#bbf7d0]'
                      }`}
                    >
                      {isClosed ? <CheckCircle2 className="w-[0.7vw] h-[0.7vw]" /> : <CircleDot className="w-[0.7vw] h-[0.7vw]" />}
                      <span>{isClosed ? 'Closed' : 'Open'}</span>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Recent Forum Discussions */}
        <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col">
          <div className="px-[1.1vw] py-[0.85vw] border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-[0.92vw] font-semibold text-slate-900">Recent Forum Discussions</h2>
              <p className="text-[0.7vw] text-slate-500">Latest community questions and suggestions</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/forum')}
              className="inline-flex items-center gap-[0.25vw] text-[0.72vw] font-medium text-[#F05338] hover:underline cursor-pointer"
            >
              <span>View All</span>
              <ArrowUpRight className="w-[0.85vw] h-[0.85vw]" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {loading && recentDiscussions.length === 0 ? (
              <div className="py-[2.5vw] text-center text-[0.76vw] text-slate-400">Loading discussions...</div>
            ) : recentDiscussions.length === 0 ? (
              <div className="py-[2.5vw] text-center text-[0.76vw] text-slate-400">No forum discussions yet.</div>
            ) : (
              recentDiscussions.map((post) => {
                const authorName = post.author?.name || 'User';
                const initials = post.author?.initials || authorName.trim().slice(0, 2).toUpperCase();
                const authorPic = post.author?.picture || null;
                const authorPicCrop = post.author?.pictureCrop || null;
                const isAnswered = post.status === 'answered';
                return (
                  <div
                    key={post.id}
                    onClick={() => navigate('/forum')}
                    className="px-[1.1vw] py-[0.75vw] hover:bg-[#fff5f2]/50 transition-colors cursor-pointer flex items-center justify-between gap-[0.8vw]"
                  >
                    <div className="flex items-center gap-[0.65vw] min-w-0 flex-1">
                      {authorPic ? (
                        <div className="w-[1.9vw] h-[1.9vw] rounded-full overflow-hidden border border-slate-100 shrink-0"><ProfileAvatarImage picture={authorPic} crop={authorPicCrop} alt={authorName} /></div>
                      ) : (
                        <div className="w-[1.9vw] h-[1.9vw] rounded-full text-white flex items-center justify-center text-[0.62vw] font-bold uppercase shrink-0" style={{ backgroundColor: getAvatarColor(authorName || post.author?.email, post.author?.avatarColor) }}>
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[0.78vw] font-medium text-slate-900 truncate">{post.title}</p>
                        <p className="text-[0.68vw] text-slate-400 truncate mt-[0.1vw]">
                          {authorName} • {post.moduleName || post.moduleId || 'General'} • {formatRelativeTime(post.createdAt)}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-[0.55vw] py-[0.15vw] rounded-full text-[0.66vw] font-medium border shrink-0 ${
                        isAnswered
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {isAnswered ? 'Answered' : 'Awaiting Reply'}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Quick Actions + Recent Users */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-[1vw]">
        {/* Quick Navigation */}
        <div className="lg:col-span-2 bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] p-[1.1vw]">
          <div className="mb-[0.8vw]">
            <h2 className="text-[0.92vw] font-semibold text-slate-900">Quick Workspace Access</h2>
            <p className="text-[0.7vw] text-slate-500">Jump directly into key admin moderation areas</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-[0.75vw]">
            {quickLinks.map((item) => {
              const IconComp = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => navigate(item.to)}
                  className="text-left p-[0.85vw] rounded-[0.65vw] border border-slate-200/80 hover:border-[#F05338]/40 hover:bg-[#fff5f2]/40 transition-all cursor-pointer flex items-start gap-[0.75vw] group"
                >
                  <div className={`w-[2.1vw] h-[2.1vw] rounded-[0.5vw] flex items-center justify-center shrink-0 ${item.accent}`}>
                    <IconComp className="w-[1.05vw] h-[1.05vw]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-[0.4vw]">
                      <span className="text-[0.8vw] font-semibold text-slate-900 group-hover:text-[#F05338] transition-colors">
                        {item.title}
                      </span>
                      <ArrowUpRight className="w-[0.85vw] h-[0.85vw] text-slate-400 group-hover:text-[#F05338] shrink-0" />
                    </div>
                    <p className="text-[0.68vw] text-slate-500 mt-[0.15vw] leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Recent Users */}
        <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col">
          <div className="px-[1.1vw] py-[0.85vw] border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-[0.92vw] font-semibold text-slate-900">Newest Users</h2>
              <p className="text-[0.7vw] text-slate-500">Recently registered accounts</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/users')}
              className="inline-flex items-center gap-[0.25vw] text-[0.72vw] font-medium text-[#F05338] hover:underline cursor-pointer"
            >
              <span>All Users</span>
              <ArrowUpRight className="w-[0.85vw] h-[0.85vw]" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {loading && recentUsers.length === 0 ? (
              <div className="py-[2.5vw] text-center text-[0.76vw] text-slate-400">Loading users...</div>
            ) : recentUsers.length === 0 ? (
              <div className="py-[2.5vw] text-center text-[0.76vw] text-slate-400">No users found.</div>
            ) : (
              recentUsers.map((u, idx) => {
                const name = u.name || u.displayName || (u.emailId ? u.emailId.split('@')[0] : 'User');
                const initials = name.trim().slice(0, 2).toUpperCase();
                return (
                  <div
                    key={u._id || u.userID || idx}
                    onClick={() => navigate(`/users/${u._id || u.userID}`)}
                    className="px-[1.1vw] py-[0.65vw] hover:bg-slate-50 transition-colors cursor-pointer flex items-center justify-between gap-[0.6vw]"
                  >
                    <div className="flex items-center gap-[0.6vw] min-w-0">
                      {u.picture ? (
                        <div className="w-[1.75vw] h-[1.75vw] rounded-full overflow-hidden border border-slate-100 shrink-0"><ProfileAvatarImage picture={u.picture} crop={u.pictureCrop} alt={name} /></div>
                      ) : (
                        <div className="w-[1.75vw] h-[1.75vw] rounded-full text-white flex items-center justify-center text-[0.6vw] font-bold uppercase shrink-0" style={{ backgroundColor: getAvatarColor(name || u.emailId, u.avatarBgColor) }}>
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[0.76vw] font-medium text-slate-900 truncate">{name}</p>
                        <p className="text-[0.66vw] text-slate-400 truncate">{u.emailId || u.email || '—'}</p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-[0.2vw] text-[0.64vw] text-slate-400 shrink-0">
                      <Clock className="w-[0.68vw] h-[0.68vw]" />
                      {formatRelativeTime(u.createdAt)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
