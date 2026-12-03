import axios from 'axios';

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

const api = axios.create({
  baseURL: backendUrl,
  withCredentials: true
});

export const paymentApi = {
  // Public plans & comparison matrix from database
  getPlans: () => api.get('/api/payment/plans'),
  getPlanById: (planId) => api.get(`/api/payment/plans/${encodeURIComponent(planId)}`),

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
  getMySubscription: () => api.get('/api/payment/subscription/my-subscription'),
  getEntitlements: () => api.get('/api/payment/subscription/entitlements'),
  subscribeFreePlan: (planId = null) =>
    api.post('/api/payment/subscription/subscribe', {
      ...(planId ? { planId } : {}),
      billingCycle: 'free'
    }),
  toggleAutoRenew: (autoRenew) =>
    api.post('/api/payment/subscription/toggle-auto-renew', { autoRenew }),
  cancelSubscription: (payload = {}) =>
    api.post('/api/payment/subscription/cancel', payload)
};

export default paymentApi;
