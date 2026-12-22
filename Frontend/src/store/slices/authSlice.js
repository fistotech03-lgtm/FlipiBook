import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axios from "axios";
import {
  verifyToken,
  getInitialUser,
  setClientUserCookie,
  clearSession,
} from "../../utils/auth/authUtils";
import { prefetchMyFlipbooks } from "../../queryClient";
import { fetchEntitlements } from "./subscriptionSlice";
import {
  refreshSessionSingleFlight,
  notifySessionEndedAcrossTabs,
} from "../../utils/auth/tokenRefreshCoordinator";

export const checkAuth = createAsyncThunk(
  "auth/checkAuth",
  async (_, { dispatch, rejectWithValue }) => {
    try {
      const backendUrl = import.meta.env.VITE_BACKEND_URL || "";

      const res = await axios.get(`${backendUrl}/api/auth/verify`, {
        withCredentials: true,
      });

      if (res.data?.success && res.data?.isAuthenticated) {
        const targetEmail = res.data.user?.emailId || res.data.user?.email;
        dispatch(fetchEntitlements());
        if (targetEmail) {
          prefetchMyFlipbooks(targetEmail);
        }
        return { isAuthenticated: true, user: res.data.user || null };
      }

      // Access token expired/missing while refresh cookie exists: run single-flight POST /api/auth/refresh
      if (res.data?.needsRefresh) {
        try {
          const refreshRes = await refreshSessionSingleFlight(backendUrl);
          if (refreshRes?.success && refreshRes?.isAuthenticated) {
            const refreshedUser = refreshRes.user || getInitialUser();
            const targetEmail = refreshedUser?.emailId || refreshedUser?.email;
            dispatch(fetchEntitlements());
            if (targetEmail) {
              prefetchMyFlipbooks(targetEmail);
            }
            return { isAuthenticated: true, user: refreshedUser || null };
          }
          // Sibling tab refreshed: re-read verify once
          if (refreshRes?.coordinatedFromSiblingTab) {
            const verifyAgain = await axios.get(`${backendUrl}/api/auth/verify`, {
              withCredentials: true,
            });
            if (verifyAgain.data?.isAuthenticated) {
              const targetEmail = verifyAgain.data.user?.emailId || verifyAgain.data.user?.email;
              dispatch(fetchEntitlements());
              if (targetEmail) prefetchMyFlipbooks(targetEmail);
              return { isAuthenticated: true, user: verifyAgain.data.user || null };
            }
          }
        } catch (refreshErr) {
          const rStatus = refreshErr?.response?.status;
          if (rStatus === 503) {
            // Transient session store outage: preserve recoverable local state
            return rejectWithValue({
              message: refreshErr?.response?.data?.message || "Session service unavailable",
              isAuthFailure: false,
            });
          }
        }
      }

      // Explicit unauthenticated response from server
      if (res.data && res.data.isAuthenticated === false) {
        clearSession();
      }
      return { isAuthenticated: false, user: null };
    } catch (err) {
      const status = err.response?.status;
      const isAuthFailure = status === 401 || status === 403;
      if (isAuthFailure) {
        clearSession();
      }
      return rejectWithValue({
        message: err.response?.data?.message || "Verification failed",
        isAuthFailure,
      });
    }
  },
);

export const logoutUser = createAsyncThunk("auth/logoutUser", async () => {
  try {
    const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
    await axios.post(
      `${backendUrl}/api/auth/logout`,
      {},
      { withCredentials: true },
    );
  } catch (err) {
    console.warn("Logout request warning:", err);
  } finally {
    clearSession();
    notifySessionEndedAcrossTabs();
  }
  return null;
});

const initialUser = getInitialUser();
const initialIsAuth = verifyToken();

const initialState = {
  isAuthenticated: initialIsAuth,
  user: initialUser,
  // If user profile is already present from cookie, isLoading is false immediately (0ms wait)
  isLoading: initialIsAuth && !initialUser,
  isAuthModalOpen: false,
  authModalMode: "signin",
  authRedirectPath: null,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    setUser: (state, action) => {
      if (typeof action.payload === 'function') {
        console.error("Redux setUser action received a function updater instead of plain object payload!");
        return;
      }
      state.user = action.payload;
      state.isAuthenticated = !!action.payload;
      if (action.payload) {
        setClientUserCookie(action.payload);
      } else {
        clearSession();
      }
    },
    setIsAuthenticated: (state, action) => {
      state.isAuthenticated = action.payload;
    },
    openAuthModal: (state, action) => {
      state.authModalMode = action.payload?.mode || "signin";
      state.authRedirectPath = action.payload?.redirectPath || null;
      state.isAuthModalOpen = true;
    },
    closeAuthModal: (state) => {
      state.isAuthModalOpen = false;
      state.authRedirectPath = null;
    },
    setAuthModalMode: (state, action) => {
      state.authModalMode = action.payload;
    },
    logout: (state) => {
      state.isAuthenticated = false;
      state.user = null;
      state.isAuthModalOpen = false;
      state.authRedirectPath = null;
      clearSession();
    },
  },
  extraReducers: (builder) => {
    builder
      // checkAuth
      .addCase(checkAuth.pending, (state) => {
        // If user already loaded from cookie, perform re-verification invisibly in background
        if (!state.user) {
          state.isLoading = true;
        }
      })
      .addCase(checkAuth.fulfilled, (state, action) => {
        state.isAuthenticated = action.payload.isAuthenticated;
        state.user = action.payload.user;
        state.isLoading = false;
        if (action.payload.user) {
          setClientUserCookie(action.payload.user);
        }
      })
      .addCase(checkAuth.rejected, (state, action) => {
        // Only invalidate if the backend explicitly rejected authentication (e.g. 401/403)
        // Never wipe session on temporary server lags or 500 startup buffering errors
        if (action.payload?.isAuthFailure) {
          state.isAuthenticated = false;
          state.user = null;
        }
        state.isLoading = false;
      })
      // logoutUser
      .addCase(logoutUser.pending, (state) => {
        state.isAuthenticated = false;
        state.user = null;
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.isAuthenticated = false;
        state.user = null;
      })
      .addCase(logoutUser.rejected, (state) => {
        state.isAuthenticated = false;
        state.user = null;
      });
  },
});

export const {
  setUser,
  setIsAuthenticated,
  openAuthModal,
  closeAuthModal,
  setAuthModalMode,
  logout,
} = authSlice.actions;

export default authSlice.reducer;
