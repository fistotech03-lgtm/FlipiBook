import axios from 'axios';
import { attachAuthInterceptors } from '../utils/auth/tokenRefreshCoordinator';

let backendUrl = (import.meta.env.VITE_BACKEND_URL || '').trim().replace(/\/+$/, '');
if (
  typeof window !== 'undefined' &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1'
) {
  if (backendUrl.includes('localhost') || backendUrl.includes('127.0.0.1')) {
    backendUrl = '';
  }
}

const api = attachAuthInterceptors(
  axios.create({
    baseURL: backendUrl,
    withCredentials: true
  }),
  backendUrl
);

export const paymentApi = {
  // Public plans & comparison matrix from database (bypass browser/ETag cache for live-sync)
  getPlans: () => api.get('/api/payment/plans', { params: { _t: Date.now() }, headers: { 'Cache-Control': 'no-cache' } }),
  getPlanById: (planId) => api.get(`/api/payment/plans/${encodeURIComponent(planId)}`, { params: { _t: Date.now() } }),

  // Razorpay / Sandbox checkout readiness & orders
  getCheckoutConfig: () => api.get('/api/payment/checkout/config'),
  createRazorpayOrder: ({ planId, billingCycle, idempotencyKey }) =>
    api.post(
      '/api/payment/checkout/create-order',
      { planId, billingCycle, ...(idempotencyKey ? { idempotencyKey } : {}) },
      idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined
    ),
  verifyRazorpayPayment: (payload) =>
    api.post('/api/payment/checkout/verify-payment', payload),
  verifySandboxPayment: (payload) =>
    api.post('/api/payment/checkout/verify-sandbox', payload),
  getMyTransactions: () => api.get('/api/payment/checkout/transactions'),

  // Subscription & Entitlement management
  getMySubscription: () => api.get('/api/payment/subscription/my-subscription', { params: { _t: Date.now() }, headers: { 'Cache-Control': 'no-cache' } }),
  getEntitlements: () => api.get('/api/payment/subscription/entitlements', { params: { _t: Date.now() }, headers: { 'Cache-Control': 'no-cache' } }),
  subscribeFreePlan: (planId = null) =>
    api.post('/api/payment/subscription/subscribe', {
      ...(planId ? { planId } : {}),
      billingCycle: 'free'
    }),
  toggleAutoRenew: (autoRenew) =>
    api.post('/api/payment/subscription/toggle-auto-renew', { autoRenew }),
  cancelSubscription: (payload = {}) =>
    api.post('/api/payment/subscription/cancel', payload),

  // Custom Plan Requests
  submitCustomPlanRequest: (payload) =>
    api.post('/api/payment/custom-plan-requests', payload),
  getMyCustomPlanRequests: () =>
    api.get('/api/payment/custom-plan-requests/my')
};

export default paymentApi;
