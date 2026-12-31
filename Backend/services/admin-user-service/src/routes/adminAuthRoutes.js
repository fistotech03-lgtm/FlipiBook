const express = require('express');
const {
  adminLogin,
  adminLogout,
  adminMe,
  changeOwnPassword
} = require('../controllers/adminAuthController');
const {
  getOwnSessions,
  getOwnActivity,
  endOwnSession,
  endOtherSessions
} = require('../controllers/adminSessionController');
const {
  forgotPassword,
  resetPassword,
  sendOwnCode,
  changeOwnPasswordWithCode
} = require('../controllers/adminPasswordResetController');
const { requireActiveStaff } = require('../../../../shared/middlewares/adminAccess');

const router = express.Router();

// Public endpoints for signing in
router.post('/login', adminLogin);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);

// Protected endpoints
router.post('/logout', adminLogout);
router.get('/me', requireActiveStaff, adminMe);
router.post('/change-password', requireActiveStaff, changeOwnPassword);
router.post('/password-code', requireActiveStaff, sendOwnCode);
router.post('/change-password-with-code', requireActiveStaff, changeOwnPasswordWithCode);
router.get('/sessions', requireActiveStaff, getOwnSessions);
router.get('/activity', requireActiveStaff, getOwnActivity);
router.post('/sessions/end', requireActiveStaff, endOwnSession);
router.post('/sessions/end-others', requireActiveStaff, endOtherSessions);

module.exports = router;
