import { configureStore } from '@reduxjs/toolkit';
import adminAuthReducer from './slices/adminAuthSlice';
import authReducer from '@frontend/store/slices/authSlice';
import subscriptionReducer, { LOCKED_FEATURES } from '@frontend/store/slices/subscriptionSlice';
import uiModalReducer from '@frontend/store/slices/uiModalSlice';
import activeBookReducer from '@frontend/store/slices/activeBookSlice';
import pageEditorReducer from '@frontend/store/slices/pageEditorSlice';
import customizedEditorReducer from '@frontend/store/slices/customizedEditorSlice';

const ADMIN_EDITOR_AUTH_INITIAL = {
  isAuthenticated: false,
  user: null,
  isLoading: false,
  isAuthModalOpen: false,
  authModalMode: 'signin',
  authRedirectPath: null,
};

const DESIGNER_ENABLED_FEATURES = Object.keys(LOCKED_FEATURES).reduce(
  (acc, key) => ({ ...acc, [key]: true }),
  {}
);

const ADMIN_EDITOR_SUBSCRIPTION_INITIAL = {
  status: 'succeeded',
  isLoading: false,
  isLoaded: true,
  planId: 'designer',
  planName: 'Designer',
  tier: 99,
  subscriptionStatus: 'active',
  billingCycle: null,
  autoRenew: false,
  endDate: null,
  isExpired: false,
  isBlocked: false,
  isAccountBlocked: false,
  daysRemaining: null,
  isExpiringSoon: false,
  expiredMessage: null,
  maxStorage: 0,
  bonusStorage: 0,
  formattedStorage: 'Unlimited',
  isUnlimitedStorage: true,
  usage: {
    flipbooksCreated: 0,
    maxFlipbooks: 9999,
    canCreateFlipbook: true,
  },
  limits: {
    maxFlipbooks: 9999,
  },
  features: DESIGNER_ENABLED_FEATURES,
  lastFetchedAt: Date.now(),
  error: null,
};

function adminIsolatedAuthReducer(state = ADMIN_EDITOR_AUTH_INITIAL, action) {
  return authReducer(state, action);
}

function adminIsolatedSubscriptionReducer(state = ADMIN_EDITOR_SUBSCRIPTION_INITIAL, action) {
  return subscriptionReducer(state, action);
}

function adminIsolatedActiveBookReducer(state, action) {
  if (state === undefined) {
    const base = activeBookReducer(undefined, action);
    return { ...base, isAutoSaveEnabled: false };
  }
  return activeBookReducer(state, action);
}

export const store = configureStore({
  reducer: {
    adminAuth: adminAuthReducer,
    auth: adminIsolatedAuthReducer,
    subscription: adminIsolatedSubscriptionReducer,
    uiModal: uiModalReducer,
    activeBook: adminIsolatedActiveBookReducer,
    pageEditor: pageEditorReducer,
    customizedEditor: customizedEditorReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false,
    }),
  devTools: process.env.NODE_ENV !== 'production',
});

export default store;
