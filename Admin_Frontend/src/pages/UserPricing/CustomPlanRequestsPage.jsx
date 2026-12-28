import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import AdminHeaderActions from '../../components/AdminHeaderActions';
import { useToast } from '@shared/ui';
import { getAdminCustomPlanRequests } from '../../services/adminApi';
import { subscribeAdminLive } from '../../services/adminLive';
import CustomPlanRequestsSection from './CustomPlanRequestsSection';

export default function CustomPlanRequestsPage() {
  const { showToast } = useToast();
  const [requests, setRequests] = useState([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const fetchRequests = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await getAdminCustomPlanRequests({ limit: 100 });
      if (res?.success) {
        const list = Array.isArray(res.requests) ? res.requests : [];
        setRequests(list);
        setPendingCount(
          typeof res.pendingCount === 'number'
            ? res.pendingCount
            : list.filter((r) => r.status === 'pending').length
        );
      } else if (!silent) {
        showToast(res?.message || 'Failed to load custom plan requests', 'error');
      }
    } catch (err) {
      if (!silent) {
        showToast(err?.response?.data?.message || 'Failed to load custom plan requests', 'error');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  useEffect(() => {
    const unsubscribe = subscribeAdminLive((message) => {
      if (message?.resource === 'custom_plan_request' || message?.resource === 'resync') {
        fetchRequests({ silent: true });
      }
    });

    let es = null;
    try {
      es = new EventSource('/api/realtime/events?app=admin', { withCredentials: true });
      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data || '{}');
          if (data?.resource === 'custom_plan_request') {
            fetchRequests({ silent: true });
          }
        } catch (_) {}
      };
    } catch (_) {}

    return () => {
      unsubscribe();
      if (es) es.close();
    };
  }, [fetchRequests]);

  return (
    <div className="w-full flex flex-col gap-[1vw] font-sans text-slate-800 antialiased">
      {/* Top Header */}
      <div className="flex items-start justify-between shrink-0">
        <div>
          <div className="flex items-center gap-[0.6vw]">
            <h1 className="text-[1.45vw] font-semibold text-slate-900 tracking-tight leading-tight">
              Custom Plan Requests
            </h1>
            {pendingCount > 0 && (
              <span className="px-[0.6vw] py-[0.15vw] rounded-full text-[0.7vw] font-semibold bg-[#F05338] text-white tabular-nums">
                {pendingCount} Pending
              </span>
            )}
          </div>
          <p className="text-[0.76vw] text-slate-600 font-normal mt-[0.1vw]">
            Review custom plan inquiries submitted from the Pricing page and update follow-up status.
          </p>
        </div>

        <div className="flex items-center gap-[0.7vw]">
          <button
            type="button"
            onClick={() => fetchRequests()}
            disabled={loading}
            className="inline-flex items-center gap-[0.4vw] px-[0.9vw] py-[0.42vw] text-[0.76vw] font-medium bg-white border-[1.5px] border-slate-300 hover:border-slate-400 text-slate-700 hover:bg-slate-50 rounded-[0.55vw] shadow-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-[0.85vw] h-[0.85vw] ${loading ? 'animate-spin text-[#F05338]' : 'text-slate-500'}`} />
            <span>Refresh</span>
          </button>
          <AdminHeaderActions />
        </div>
      </div>

      <CustomPlanRequestsSection
        requests={requests}
        loading={loading}
        onUpdated={(updatedReq, nextPendingCount) => {
          if (updatedReq?.requestId) {
            setRequests((prev) =>
              prev.map((item) => (item.requestId === updatedReq.requestId ? updatedReq : item))
            );
          }
          if (typeof nextPendingCount === 'number') {
            setPendingCount(nextPendingCount);
          }
        }}
      />
    </div>
  );
}
