import React, { useMemo, useState } from 'react';
import {
  Search,
  Loader2,
  Mail,
  Phone,
  Building2,
  Calendar,
  Eye,
  X,
  Save,
  ClipboardList
} from 'lucide-react';
import { updateAdminCustomPlanRequest } from '../../services/adminApi';
import { useToast } from '@shared/ui';

const STATUS_META = {
  pending: {
    label: 'Pending',
    pill: 'bg-amber-50 text-amber-700 border-amber-200'
  },
  reviewed: {
    label: 'Reviewed',
    pill: 'bg-sky-50 text-sky-700 border-sky-200'
  },
  contacted: {
    label: 'Contacted',
    pill: 'bg-indigo-50 text-indigo-700 border-indigo-200'
  },
  closed: {
    label: 'Closed',
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  }
};

const STATUS_FILTERS = ['all', 'pending', 'reviewed', 'contacted', 'closed'];

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

export default function CustomPlanRequestsSection({
  requests = [],
  loading = false,
  onUpdated
}) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [updatingId, setUpdatingId] = useState(null);
  const [activeRequest, setActiveRequest] = useState(null);
  const [modalStatus, setModalStatus] = useState('pending');
  const [modalNotes, setModalNotes] = useState('');
  const [savingModal, setSavingModal] = useState(false);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((req) => {
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (!q) return true;
      return [
        req.requestId,
        req.fullName,
        req.email,
        req.contactNumber,
        req.company,
        req.designCategory,
        req.preferredPlan,
        ...(Array.isArray(req.customizations) ? req.customizations : [])
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q));
    });
  }, [requests, search, statusFilter]);

  const counts = useMemo(() => {
    const map = { all: requests.length, pending: 0, reviewed: 0, contacted: 0, closed: 0 };
    requests.forEach((r) => {
      if (map[r.status] !== undefined) map[r.status] += 1;
    });
    return map;
  }, [requests]);

  const handleStatusChange = async (requestId, nextStatus) => {
    setUpdatingId(requestId);
    try {
      const res = await updateAdminCustomPlanRequest(requestId, { status: nextStatus });
      if (res?.success) {
        showToast(`Request ${requestId} marked as ${STATUS_META[nextStatus]?.label || nextStatus}`, 'success');
        onUpdated?.(res.request, res.pendingCount);
      } else {
        showToast(res?.message || 'Failed to update status', 'error');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to update status', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const openDetails = (req) => {
    setActiveRequest(req);
    setModalStatus(req.status || 'pending');
    setModalNotes(req.adminNotes || '');
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    if (!activeRequest) return;
    setSavingModal(true);
    try {
      const res = await updateAdminCustomPlanRequest(activeRequest.requestId, {
        status: modalStatus,
        adminNotes: modalNotes
      });
      if (res?.success) {
        showToast(`Saved updates for ${activeRequest.requestId}`, 'success');
        onUpdated?.(res.request, res.pendingCount);
        setActiveRequest(null);
      } else {
        showToast(res?.message || 'Failed to save changes', 'error');
      }
    } catch (err) {
      showToast(err?.response?.data?.message || 'Failed to save changes', 'error');
    } finally {
      setSavingModal(false);
    }
  };

  return (
    <div className="space-y-[1vw]">
      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-[0.8vw] bg-white rounded-[0.75vw] border border-slate-200/90 p-[0.85vw] shadow-[0_2px_10px_rgba(0,0,0,0.02)]">
        <div className="flex flex-wrap items-center gap-[0.35vw]">
          {STATUS_FILTERS.map((key) => {
            const active = statusFilter === key;
            const label = key === 'all' ? 'All' : STATUS_META[key].label;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`inline-flex items-center gap-[0.35vw] px-[0.75vw] py-[0.36vw] rounded-[0.48vw] text-[0.74vw] font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[#151c28] text-white shadow-xs'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`px-[0.38vw] py-[0.04vw] rounded-full text-[0.65vw] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {counts[key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-[20vw]">
          <Search className="w-[0.85vw] h-[0.85vw] text-slate-400 absolute left-[0.75vw] top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, name, email, company..."
            className="w-full pl-[2.1vw] pr-[0.75vw] py-[0.42vw] bg-slate-50 border border-slate-200 rounded-[0.5vw] text-[0.76vw] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#F05338]"
          />
        </div>
      </div>

      {/* Table / Empty / Loading */}
      {loading && requests.length === 0 ? (
        <div className="py-[5vw] flex flex-col items-center justify-center text-slate-400 bg-white rounded-[0.75vw] border border-slate-200/90">
          <Loader2 className="w-[1.8vw] h-[1.8vw] animate-spin text-[#F05338] mb-[0.5vw]" />
          <span className="text-[0.78vw] font-medium">Loading custom plan requests...</span>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="py-[5vw] flex flex-col items-center justify-center text-center text-slate-400 bg-white rounded-[0.75vw] border border-slate-200/90 px-[2vw]">
          <ClipboardList className="w-[2.2vw] h-[2.2vw] text-slate-300 mb-[0.6vw]" />
          <p className="text-[0.9vw] font-semibold text-slate-700">No custom plan requests found</p>
          <p className="text-[0.75vw] text-slate-500 mt-[0.2vw]">
            {requests.length === 0
              ? 'Submitted requests from the Pricing page will appear here live.'
              : 'Try clearing your search or selecting a different status filter.'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-[0.75vw] border border-slate-200/90 shadow-[0_2px_12px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[0.7vw] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-[0.75vw] px-[1vw]">Reference</th>
                  <th className="py-[0.75vw] px-[1vw]">Contact</th>
                  <th className="py-[0.75vw] px-[1vw]">Category &amp; Base Plan</th>
                  <th className="py-[0.75vw] px-[1vw]">Requested Customizations</th>
                  <th className="py-[0.75vw] px-[1vw]">Status</th>
                  <th className="py-[0.75vw] px-[1vw] text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[0.76vw]">
                {filteredRequests.map((req) => {
                  const meta = STATUS_META[req.status] || STATUS_META.pending;
                  const customs = Array.isArray(req.customizations) ? req.customizations : [];
                  return (
                    <tr key={req.requestId || req._id} className="hover:bg-slate-50/70 transition-colors align-top">
                      <td className="py-[0.85vw] px-[1vw] whitespace-nowrap">
                        <span className="inline-block font-mono text-[0.72vw] font-semibold text-slate-800 bg-slate-100 px-[0.5vw] py-[0.15vw] rounded-[0.35vw]">
                          {req.requestId}
                        </span>
                        <div className="flex items-center gap-[0.3vw] text-[0.68vw] text-slate-400 mt-[0.35vw]">
                          <Calendar className="w-[0.72vw] h-[0.72vw]" />
                          <span>{formatDateTime(req.createdAt)}</span>
                        </div>
                      </td>

                      <td className="py-[0.85vw] px-[1vw]">
                        <div className="font-semibold text-slate-900">{req.fullName}</div>
                        <div className="flex items-center gap-[0.35vw] text-[0.7vw] text-slate-500 mt-[0.2vw]">
                          <Mail className="w-[0.72vw] h-[0.72vw] shrink-0 text-slate-400" />
                          <span>{req.email}</span>
                        </div>
                        <div className="flex items-center gap-[0.35vw] text-[0.7vw] text-slate-500 mt-[0.15vw]">
                          <Phone className="w-[0.72vw] h-[0.72vw] shrink-0 text-slate-400" />
                          <span>{req.contactNumber}</span>
                        </div>
                        {req.company && (
                          <div className="flex items-center gap-[0.35vw] text-[0.7vw] text-slate-600 mt-[0.15vw]">
                            <Building2 className="w-[0.72vw] h-[0.72vw] shrink-0 text-slate-400" />
                            <span>{req.company}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-[0.85vw] px-[1vw]">
                        <div className="text-slate-800 font-medium">{req.designCategory}</div>
                        <span className="inline-block mt-[0.3vw] px-[0.55vw] py-[0.12vw] rounded-full text-[0.68vw] font-semibold bg-orange-50 text-[#F05338] border border-orange-200/70">
                          Base: {req.preferredPlan}
                        </span>
                      </td>

                      <td className="py-[0.85vw] px-[1vw] max-w-[20vw]">
                        <div className="flex flex-wrap gap-[0.3vw]">
                          {customs.map((item) => (
                            <span
                              key={item}
                              className="px-[0.48vw] py-[0.14vw] rounded-[0.35vw] bg-slate-100 text-slate-700 text-[0.68vw] font-medium"
                            >
                              {item}
                            </span>
                          ))}
                        </div>
                        {req.notes && (
                          <p className="text-[0.7vw] text-slate-500 mt-[0.35vw] line-clamp-2">
                            “{req.notes}”
                          </p>
                        )}
                      </td>

                      <td className="py-[0.85vw] px-[1vw] whitespace-nowrap">
                        <select
                          value={req.status || 'pending'}
                          disabled={updatingId === req.requestId}
                          onChange={(e) => handleStatusChange(req.requestId, e.target.value)}
                          className={`px-[0.55vw] py-[0.26vw] rounded-full border text-[0.7vw] font-semibold cursor-pointer focus:outline-none ${meta.pill} ${
                            updatingId === req.requestId ? 'opacity-60 cursor-wait' : ''
                          }`}
                        >
                          <option value="pending">Pending</option>
                          <option value="reviewed">Reviewed</option>
                          <option value="contacted">Contacted</option>
                          <option value="closed">Closed</option>
                        </select>
                      </td>

                      <td className="py-[0.85vw] px-[1vw] text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetails(req)}
                          className="inline-flex items-center gap-[0.35vw] px-[0.68vw] py-[0.34vw] rounded-[0.45vw] border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[0.72vw] font-medium transition cursor-pointer"
                        >
                          <Eye className="w-[0.78vw] h-[0.78vw] text-slate-500" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Request Detail & Admin Notes Modal */}
      {activeRequest && (
        <div
          onClick={() => !savingModal && setActiveRequest(null)}
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveModal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[600px] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">Custom Plan Request</h3>
                  <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {activeRequest.requestId}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Submitted {formatDateTime(activeRequest.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => !savingModal && setActiveRequest(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto text-sm">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100 text-xs">
                <div>
                  <span className="text-slate-400 block">Full Name</span>
                  <span className="font-semibold text-slate-800">{activeRequest.fullName}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Email</span>
                  <span className="font-semibold text-slate-800">{activeRequest.email}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Contact Number</span>
                  <span className="font-semibold text-slate-800">{activeRequest.contactNumber}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Company</span>
                  <span className="font-semibold text-slate-800">{activeRequest.company || '—'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Design Category</span>
                  <span className="font-semibold text-slate-800">{activeRequest.designCategory}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Preferred Base Plan</span>
                  <span className="font-semibold text-[#F05338]">{activeRequest.preferredPlan}</span>
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-slate-700 block mb-1.5">
                  Requested Customizations
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(activeRequest.customizations || []).map((item) => (
                    <span
                      key={item}
                      className="px-2.5 py-1 rounded-md bg-orange-50 text-[#F05338] border border-orange-200/70 text-xs font-medium"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold text-slate-700 block mb-1">
                  Additional Requirements
                </span>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 text-xs text-slate-700 whitespace-pre-wrap">
                  {activeRequest.notes || 'No additional notes provided.'}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 pt-1">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Request Status
                  </label>
                  <select
                    value={modalStatus}
                    onChange={(e) => setModalStatus(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-[#F05338]"
                  >
                    <option value="pending">Pending</option>
                    <option value="reviewed">Reviewed</option>
                    <option value="contacted">Contacted</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">
                    Admin Internal Notes
                  </label>
                  <textarea
                    rows={3}
                    value={modalNotes}
                    onChange={(e) => setModalNotes(e.target.value)}
                    placeholder="Add quote details, follow-up notes, or call summary..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-800 focus:outline-none focus:border-[#F05338] resize-none"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingModal}
                onClick={() => setActiveRequest(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F05338] hover:bg-[#d94127] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingModal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{savingModal ? 'Saving...' : 'Save Update'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
