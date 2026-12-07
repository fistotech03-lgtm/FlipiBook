import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { paymentApi } from '../../api/paymentApi';

/**
 * Memory-only fail-closed default features.
 * NEVER stored in localStorage or cookies so refreshing the browser
 * never briefly unlocks paid features before backend confirmation arrives.
 */
export const LOCKED_FEATURES = {
  customBranding: false,
  passwordProtection: false,
  leadForm: false,
  customDomain: false,
  analytics: false,
  downloadPdf: false,
  removeWatermark: false,
  prioritySupport: false,
  batchConvert: false,
  autoLinkDetection: false,
  publishingSupport: false,
  websiteEmbed: false,
  languageOptions: false,
  urlMediaEmbed: false,
  privateEmailSharing: false,
  arPlacement: false,
  arRotationZoom: false,
  qrArAccess: false,
  arHotspots: false,
  arOcclusion: false,
};

const initialState = {
  status: 'idle', // 'idle' | 'loading' | 'succeeded' | 'failed'
  isLoading: false,
  isLoaded: false,
  planId: null,
  planName: 'Bronze',
  tier: 0,
  subscriptionStatus: 'loading',
  billingCycle: null,
  autoRenew: false,
  endDate: null,
  isExpired: false,
  isBlocked: true, // Fail-closed until backend /entitlements verifies active subscription
  isAccountBlocked: false,
  daysRemaining: null,
  isExpiringSoon: false,
  expiredMessage: null,
  maxStorage: 0,
  bonusStorage: 0,
  formattedStorage: '0 MB',
  isUnlimitedStorage: false,
  usage: {
    flipbooksCreated: 0,
    maxFlipbooks: 0,
    canCreateFlipbook: false,
  },
  limits: {
    maxFlipbooks: 0,
  },
  features: { ...LOCKED_FEATURES },
  comparisonValues: {},
  lastFetchedAt: 0,
  error: null,
};

export const fetchEntitlements = createAsyncThunk(
  'subscription/fetchEntitlements',
  async (_, { rejectWithValue }) => {
    try {
      const res = await paymentApi.getEntitlements();
      if (res?.data?.success && res.data.entitlements) {
        return res.data.entitlements;
      }
      return rejectWithValue({ message: 'Invalid entitlements response' });
    } catch (err) {
      const status = err?.response?.status;
      const data = err?.response?.data;
      return rejectWithValue({
        status,
        code: data?.code || null,
        message: data?.message || 'Failed to load entitlements',
        data,
      });
    }
  }
);

const subscriptionSlice = createSlice({
  name: 'subscription',
  initialState,
  reducers: {
    resetEntitlements: () => initialState,
    setBlockedFromGatewayError: (state, action) => {
      const payload = action.payload || {};
      const code = payload.code;
      state.isBlocked = true;
      if (code === 'ACCOUNT_BLOCKED') {
        state.isAccountBlocked = true;
        state.subscriptionStatus = 'suspended';
      } else if (code === 'PLAN_EXPIRED' || code === 'SUBSCRIPTION_BLOCKED') {
        state.isExpired = Boolean(payload.expired || code === 'PLAN_EXPIRED');
        state.subscriptionStatus = state.isExpired ? 'expired' : 'canceled';
      }
      state.expiredMessage = payload.message || state.expiredMessage;
      state.features = { ...LOCKED_FEATURES };
      state.usage = {
        ...state.usage,
        canCreateFlipbook: false,
      };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchEntitlements.pending, (state) => {
        state.status = 'loading';
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchEntitlements.fulfilled, (state, action) => {
        const ent = action.payload || {};
        const blocked = Boolean(ent.isBlocked || ent.isExpired || ent.isAccountBlocked);

        state.status = 'succeeded';
        state.isLoading = false;
        state.isLoaded = true;
        state.planId = ent.planId || null;
        state.planName = ent.planName || 'Bronze';
        state.tier = Number(ent.tier || 1);
        state.subscriptionStatus = ent.status || 'active';
        state.billingCycle = ent.billingCycle || 'free';
        state.autoRenew = Boolean(ent.autoRenew);
        state.endDate = ent.endDate || null;
        state.isExpired = Boolean(ent.isExpired);
        state.isBlocked = blocked;
        state.isAccountBlocked = Boolean(ent.isAccountBlocked);
        state.daysRemaining = ent.daysRemaining ?? null;
        state.isExpiringSoon = Boolean(ent.isExpiringSoon);
        state.expiredMessage = ent.expiredMessage || null;
        state.maxStorage = Number(ent.maxStorage || 0);
        state.bonusStorage = Number(ent.bonusStorage || 0);
        state.formattedStorage = ent.formattedStorage || '100 MB';
        state.isUnlimitedStorage = Boolean(ent.isUnlimitedStorage);
        state.limits = ent.limits || { maxFlipbooks: 0 };
        state.usage = ent.usage || {
          flipbooksCreated: 0,
          maxFlipbooks: 0,
          canCreateFlipbook: false,
        };
        // Only unlock features when subscription is verified active and unblocked
        state.features = blocked
          ? { ...LOCKED_FEATURES }
          : { ...LOCKED_FEATURES, ...(ent.features || {}) };
        state.comparisonValues = blocked ? {} : (ent.comparisonValues || {});
        state.lastFetchedAt = Date.now();
        state.error = null;
      })
      .addCase(fetchEntitlements.rejected, (state, action) => {
        // Fail-closed on error: do not leave paid features unlocked
        state.status = 'failed';
        state.isLoading = false;
        state.isLoaded = true;
        state.isBlocked = true;
        state.features = { ...LOCKED_FEATURES };
        state.usage = {
          ...state.usage,
          canCreateFlipbook: false,
        };
        state.error = action.payload?.message || 'Unable to verify plan entitlements';
      })
      // Automatically wipe memory entitlements on sign-out / unauthenticated session
      .addMatcher(
        (action) =>
          action.type === 'auth/logout' ||
          action.type === 'auth/logoutUser/pending' ||
          action.type === 'auth/logoutUser/fulfilled' ||
          (action.type === 'auth/checkAuth/fulfilled' && action.payload?.isAuthenticated === false),
        () => initialState
      );
  },
});

export const { resetEntitlements, setBlockedFromGatewayError } = subscriptionSlice.actions;

export default subscriptionSlice.reducer;
