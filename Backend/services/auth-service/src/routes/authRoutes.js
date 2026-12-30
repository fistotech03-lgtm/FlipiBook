const express = require('express');
const router = express.Router();
const {
  signup,
  sendSignupOtp,
  verifySignupOtp,
  resendSignupOtp,
  login,
  googleLogin,
  forgotPassword,
  resetPassword,
  sendAddPasswordOtp,
  setPasswordWithOtp,
  logout,
  getLoginLogs,
  verifySession,
  refreshSession,
  issueCsrfToken,
  checkInternalAdminSessionStatus,
  checkInternalSessionStatus,
  getActiveSessions,
  revokeSession,
  revokeOtherSessions,
  getRecentActivities,
  sendDeviceLogoutOtp
} = require('../controllers/authController');

const { authLimiter, refreshLimiter, otpLimiter, otpVerifyLimiter } = require('../middlewares/rateLimiter');
const { authenticateUser } = require('../middlewares/authMiddleware');
const { createCsrfMiddleware } = require('../../../../shared/middlewares/csrfMiddleware');

// Enforce trusted origin & CSRF double-submit verification on cookie-authenticated mutations
const authCsrfGuard = createCsrfMiddleware({
  exemptPaths: [
    '/api/auth/login',
    '/api/auth/google-login',
    '/api/auth/signup',
    '/api/auth/signup-otp',
    '/api/auth/verify-signup-otp',
    '/api/auth/resend-signup-otp',
    '/api/auth/forgot-password',
    '/api/auth/reset-password',
    '/api/auth/device-limit/send-otp'
  ]
});
router.use(authCsrfGuard);

// Public Auth Endpoints (Registration strictly requires email OTP verification)
router.post('/signup', otpLimiter, sendSignupOtp);
router.post('/signup-otp', otpLimiter, sendSignupOtp);
router.post('/verify-signup-otp', otpVerifyLimiter, verifySignupOtp);
router.post('/resend-signup-otp', otpLimiter, resendSignupOtp);
router.post('/login', authLimiter, login);
router.post('/google-login', authLimiter, googleLogin);
router.post('/device-limit/send-otp', otpLimiter, sendDeviceLogoutOtp);
router.post('/forgot-password', otpLimiter, forgotPassword);
router.post('/reset-password', otpVerifyLimiter, resetPassword);
router.post('/send-add-password-otp', authenticateUser, otpLimiter, sendAddPasswordOtp);
router.post('/set-password-otp', authenticateUser, otpVerifyLimiter, setPasswordWithOtp);
router.post('/logout', logout);

// Explicit Refresh & Read-Only Session Endpoints
router.get('/csrf', issueCsrfToken);
router.get('/verify', verifySession);
router.post('/refresh', refreshLimiter, refreshSession);

// Gateway Internal Authoritative Session Status Check (HMAC / Internal Secret protected)
router.get('/internal/session-status/:sessionId', checkInternalSessionStatus);
router.get('/internal/admin-session-status/:sessionId', checkInternalAdminSessionStatus);

// Tracked Login History Endpoint (Protected - only authenticated users can access)
router.get('/logs', authenticateUser, getLoginLogs);

// Account Security / Active Sessions Endpoints (Protected)
router.get('/sessions', authenticateUser, getActiveSessions);
router.post('/sessions/revoke', authenticateUser, revokeSession);
router.post('/sessions/revoke-others', authenticateUser, revokeOtherSessions);
router.get('/recent-activity', authenticateUser, getRecentActivities);

module.exports = router;
