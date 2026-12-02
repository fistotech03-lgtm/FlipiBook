import { paymentApi } from '../api/paymentApi';
import flipbookApi from '../api/flipbookApi';

const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
let scriptLoadPromise = null;

/**
 * Refreshes cached storage limits across the Frontend after any plan activation
 */
export const syncLocalStorageQuota = async (subscription) => {
  try {
    const res = await flipbookApi.getStorageSettings();
    if (res?.data && typeof res.data.maxStorage === 'number') {
      const storage = {
        used: typeof res.data.usedStorage === 'number' ? res.data.usedStorage : 0,
        total: res.data.maxStorage
      };
      localStorage.setItem('user_storage_settings', JSON.stringify(storage));
      window.dispatchEvent(new CustomEvent('storage', { detail: storage }));
      window.dispatchEvent(new CustomEvent('subscription-updated'));
      return;
    }
  } catch (_) {}

  if (subscription?.storageQuota?.maxStorage) {
    try {
      const cached = JSON.parse(localStorage.getItem('user_storage_settings') || '{}');
      const next = {
        used: Number(cached.used || 0),
        total: Number(subscription.storageQuota.maxStorage) + Number(subscription.storageQuota.bonusStorage || 0)
      };
      localStorage.setItem('user_storage_settings', JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('storage', { detail: next }));
      window.dispatchEvent(new CustomEvent('subscription-updated'));
    } catch (_) {}
  }
};

export const loadRazorpayScript = () => {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout requires a browser environment'));
  }

  if (window.Razorpay) {
    return Promise.resolve(true);
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay SDK')));
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Unable to load Razorpay checkout script'));
    };
    document.body.appendChild(script);
  });

  return scriptLoadPromise;
};

/**
 * Generates an idempotency key per checkout click attempt
 */
const makeIdempotencyKey = (planId, billingCycle) => {
  const rand = Math.random().toString(36).slice(2, 10);
  return `idem_${planId}_${billingCycle}_${Date.now()}_${rand}`;
};

/**
 * Executes end-to-end plan checkout:
 *  1. Calls /api/payment/checkout/create-order (activates Bronze immediately if free)
 *  2. Handles unauthenticated (401) cleanly
 *  3. Opens interactive Sandbox Checkout modal if live Razorpay keys aren't added yet
 *  4. Launches Razorpay Checkout SDK automatically once live/test keys are configured
 */
export const startRazorpayPlanCheckout = async ({
  plan,
  billingCycle = 'monthly',
  user = null,
  onSuccess,
  onAuthRequired,
  onSandboxCheckout,
  onNotConfigured,
  onDismiss,
  onError
}) => {
  try {
    const idempotencyKey = makeIdempotencyKey(plan.planId, billingCycle);
    const { data } = await paymentApi.createRazorpayOrder({
      planId: plan.planId,
      billingCycle,
      idempotencyKey
    });

    if (data?.freeActivation) {
      await syncLocalStorageQuota(data?.subscription);
      onSuccess?.(data);
      return;
    }

    // Dual-mode: Sandbox Test Checkout until Razorpay merchant kit arrives
    if (data?.sandboxMode || data?.mode === 'sandbox') {
      onSandboxCheckout?.(data);
      return;
    }

    if (!data?.order?.id || !data?.keyId) {
      throw new Error(data?.message || 'Invalid Razorpay order response from server');
    }

    await loadRazorpayScript();

    const options = {
      key: data.keyId,
      amount: data.order.amount,
      currency: data.order.currency || 'INR',
      name: 'FlipiBook',
      description: `${data.plan?.name || plan.name} Plan (${data.billingCycle === 'yearly' ? 'Annual' : 'Monthly'})`,
      order_id: data.order.id,
      prefill: {
        name: user?.displayName || user?.name || data?.prefill?.name || '',
        email: user?.emailId || user?.email || data?.prefill?.email || ''
      },
      notes: {
        planId: plan.planId,
        billingCycle: data.billingCycle,
        transactionId: data.transactionId || ''
      },
      theme: {
        color: '#ec5137'
      },
      modal: {
        ondismiss: () => {
          onDismiss?.();
        }
      },
      handler: async (razorpayResponse) => {
        try {
          const verifyRes = await paymentApi.verifyRazorpayPayment({
            razorpay_order_id: razorpayResponse.razorpay_order_id,
            razorpay_payment_id: razorpayResponse.razorpay_payment_id,
            razorpay_signature: razorpayResponse.razorpay_signature,
            planId: plan.planId,
            billingCycle: data.billingCycle,
            transactionId: data.transactionId
          });
          await syncLocalStorageQuota(verifyRes?.data?.subscription);
          onSuccess?.(verifyRes.data);
        } catch (verifyErr) {
          onError?.(
            verifyErr?.response?.data?.message ||
              verifyErr?.message ||
              'Payment verification failed. Please contact support.'
          );
        }
      }
    };

    const razorpayInstance = new window.Razorpay(options);
    razorpayInstance.on('payment.failed', (failure) => {
      const reason =
        failure?.error?.description || failure?.error?.reason || 'Payment failed or was declined.';
      onError?.(reason);
    });
    razorpayInstance.open();
  } catch (err) {
    const status = err?.response?.status;
    const payload = err?.response?.data;

    if (status === 401) {
      onAuthRequired?.(payload);
      return;
    }

    if (status === 503 && payload?.code === 'RAZORPAY_NOT_CONFIGURED') {
      onNotConfigured?.(payload);
      return;
    }

    onError?.(payload?.message || err?.message || 'Unable to start checkout');
  }
};
