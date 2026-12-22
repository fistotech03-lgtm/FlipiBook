const mongoose = require('mongoose');
const crypto = require('crypto');
const User = require('../../../../shared/models/User');
const Profile = require('../../../../shared/models/Profile');
const Flipbook = require('../../../../shared/models/Flipbook');
const Plan = require('../../../../shared/models/Plan');
const UserSubscription = require('../../../../shared/models/UserSubscription');
const PaymentTransaction = require('../../../../shared/models/PaymentTransaction');
const SubscriptionEvent = require('../../../../shared/models/SubscriptionEvent');
const { syncSubscriptionExpiry } = require('../../../../shared/utils/subscriptionState');
const { getRedis, isAvailable } = require('../../../../shared/redisClient');
const { subGuardKey } = require('../../../../shared/redisKeys');
const backupService = require('../../../../shared/backupService');

const clearUserGuardCache = async (user) => {
    const redis = getRedis();
    if (!isAvailable() || !redis || !user) return;
    try {
        const keys = [];
        if (user._id) keys.push(subGuardKey(String(user._id)), `sub:guard:${String(user._id)}`);
        if (user.userID) keys.push(subGuardKey(String(user.userID)), `sub:guard:${String(user.userID)}`);
        if (user.emailId) keys.push(subGuardKey(String(user.emailId).toLowerCase()), `sub:guard:${String(user.emailId).toLowerCase()}`);
        if (keys.length > 0) await redis.del(...keys);
    } catch (_) {}
};

/**
 * 1. List All Users (with Search, Filtering, Pagination)
 * GET /api/admin/users
 */
const listUsers = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 20,
            search = '',
            role = 'all',
            status = 'all',
            sort = 'newest'
        } = req.query;

        const filter = {
            role: { $nin: ['admin', 'superadmin', 'Super Admin'] },
            userID: { $nin: ['Admin', 'admin'], $not: /^FLIPI?_/i }
        };

        if (role && role !== 'all') {
            filter.role = role;
        }

        if (status && status !== 'all') {
            filter.status = status;
        }

        if (search && search.trim()) {
            const q = search.trim();
            filter.$or = [
                { name: { $regex: q, $options: 'i' } },
                { emailId: { $regex: q, $options: 'i' } },
                { email: { $regex: q, $options: 'i' } },
                { userID: { $regex: q, $options: 'i' } }
            ];
        }

        const sortOptions = {};
        if (sort === 'oldest') {
            sortOptions.createdAt = 1;
        } else if (sort === 'name') {
            sortOptions.name = 1;
        } else {
            sortOptions.createdAt = -1;
        }

        const skip = (Number(page) - 1) * Number(limit);

        const [users, total] = await Promise.all([
            User.find(filter)
                .sort(sortOptions)
                .skip(skip)
                .limit(Number(limit))
                .select('-password')
                .lean(),
            User.countDocuments(filter)
        ]);

        // Attach profile and flipbook count for each user safely
        const usersWithCounts = await Promise.all(
            users.map(async (u) => {
                let profile = null;
                let bookCount = 0;

                try {
                    const profileOrConditions = [
                        ...(u.userID ? [{ userID: String(u.userID) }] : []),
                        ...(u.emailId ? [{ emailId: String(u.emailId).toLowerCase().trim() }] : []),
                        ...(u.email ? [{ emailId: String(u.email).toLowerCase().trim() }] : [])
                    ];

                    if (profileOrConditions.length > 0) {
                        profile = await Profile.findOne({ $or: profileOrConditions }).lean();
                    }
                } catch (err) {
                    console.warn(`[UserController] Could not fetch profile for user ${u._id}:`, err.message);
                }

                try {
                    const bookOrConditions = [
                        { userObjectID: u._id },
                        ...(u.userID ? [{ userID: String(u.userID) }] : []),
                        ...(u.emailId ? [{ userEmail: String(u.emailId) }] : [])
                    ];

                    bookCount = await Flipbook.countDocuments({ $or: bookOrConditions });
                } catch (err) {
                    console.warn(`[UserController] Could not count flipbooks for user ${u._id}:`, err.message);
                }

                let subscription = null;
                try {
                    const subConds = [
                        { userObjectID: u._id },
                        ...(u.userID ? [{ userID: String(u.userID) }] : []),
                        ...(u.emailId ? [{ emailId: String(u.emailId).toLowerCase().trim() }] : [])
                    ];
                    subscription = await UserSubscription.findOne({ $or: subConds }).lean();
                } catch (_) {}

                const resolvedAccountType = profile?.accountType || profile?.profileType || u.accountType || u.profileType || 'Individual';
                const resolvedPlanName = subscription?.planName || u.plan || 'Bronze';
                const resolvedPlanId = subscription?.planId || u.planId || null;

                return {
                    ...u,
                    displayName: profile?.displayName || u.displayName || u.name || 'User',
                    accountType: resolvedAccountType,
                    profileType: resolvedAccountType,
                    picture: profile?.picture || u.picture || null,
                    // framing matches whichever picture is used (Profile first)
                    pictureCrop: profile?.picture ? (profile?.pictureCrop ?? null) : (u.pictureCrop ?? null),
                    avatarBgColor: profile?.avatarBgColor || u.avatarBgColor || '#E8D4C8',
                    plan: resolvedPlanName,
                    planId: resolvedPlanId,
                    subscriptionStatus: subscription?.status || u.subscriptionStatus || 'active',
                    status: u.status || 'Active',
                    booksCount: bookCount,
                    profile: profile || null
                };
            })
        );

        res.json({
            success: true,
            total,
            page: Number(page),
            totalPages: Math.ceil(total / Number(limit)),
            users: usersWithCounts
        });
    } catch (error) {
        console.error('[UserController - listUsers] Error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch users', error: error.message });
    }
};

/**
 * 2. Get Single User Details
 * GET /api/admin/users/:id
 */
const getUserDetails = async (req, res) => {
    try {
        const { id } = req.params;
        let user = null;

        if (mongoose.Types.ObjectId.isValid(id)) {
            user = await User.findById(id).select('-password').lean();
        }

        if (!user) {
            user = await User.findOne({
                $or: [
                    { userID: id },
                    { emailId: id.toLowerCase().trim() }
                ]
            }).select('-password').lean();
        }

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        let flipbooks = [];
        let profile = null;
        let loginLogs = [];

        try {
            const bookOrConditions = [
                { userObjectID: user._id },
                ...(user.userID ? [{ userID: String(user.userID) }] : []),
                ...(user.emailId ? [{ userEmail: String(user.emailId) }] : [])
            ];
            flipbooks = await Flipbook.find({ $or: bookOrConditions }).sort({ createdAt: -1 }).lean();
        } catch (err) {
            console.warn(`[UserController] Could not fetch flipbooks for user ${user._id}:`, err.message);
        }

        try {
            const profileOrConditions = [
                ...(user.userID ? [{ userID: String(user.userID) }] : []),
                ...(user.emailId ? [{ emailId: String(user.emailId).toLowerCase().trim() }] : []),
                ...(user.email ? [{ emailId: String(user.email).toLowerCase().trim() }] : [])
            ];
            if (profileOrConditions.length > 0) {
                profile = await Profile.findOne({ $or: profileOrConditions }).lean();
            }
        } catch (err) {
            console.warn(`[UserController] Could not fetch profile for user ${user._id}:`, err.message);
        }

        try {
            const emailVal = (user.emailId || user.email || '').toLowerCase().trim();
            const logOrConditions = [
                ...(user.userID ? [{ userId: String(user.userID) }] : []),
                ...(user._id ? [{ userObjectId: user._id }] : []),
                ...(emailVal ? [{ emailId: emailVal }] : [])
            ];
            if (logOrConditions.length > 0) {
                loginLogs = await mongoose.connection
                    .collection('loginlogs')
                    .find({ $or: logOrConditions })
                    .sort({ loginTime: -1, createdAt: -1 })
                    .limit(50)
                    .toArray();
            }
        } catch (err) {
            console.warn(`[UserController] Could not fetch loginLogs for user ${user._id}:`, err.message);
        }

        let subscription = null;
        let transactions = [];
        let subscriptionEvents = [];

        try {
            const subConds = [
                { userObjectID: user._id },
                ...(user.userID ? [{ userID: String(user.userID) }] : []),
                ...(user.emailId ? [{ emailId: String(user.emailId).toLowerCase().trim() }] : [])
            ];
            const subQuery = { $or: subConds };
            const [subDoc, txDocs, evDocs] = await Promise.all([
                UserSubscription.findOne(subQuery),
                PaymentTransaction.find(subQuery).sort({ createdAt: -1 }).limit(100).lean(),
                SubscriptionEvent.find(subQuery).sort({ createdAt: -1 }).limit(100).lean()
            ]);
            subscription = subDoc ? await syncSubscriptionExpiry(subDoc) : null;
            if (subscription?.toObject) subscription = subscription.toObject();
            transactions = txDocs || [];
            subscriptionEvents = evDocs || [];
        } catch (err) {
            console.warn(`[UserController] Could not fetch billing details for user ${user._id}:`, err.message);
        }

        const latestLogin = loginLogs[0] || null;
        const resolvedAccountType = profile?.accountType || profile?.profileType || user.accountType || user.profileType || 'Individual';
        const resolvedPlanName = subscription?.planName || user.plan || 'Bronze';
        const resolvedPlanId = subscription?.planId || user.planId || null;

        res.json({
            success: true,
            user: {
                ...user,
                displayName: profile?.displayName || user.displayName || user.name || 'User',
                accountType: resolvedAccountType,
                profileType: resolvedAccountType,
                picture: profile?.picture || user.picture || null,
                // framing matches whichever picture is used (Profile first)
                pictureCrop: profile?.picture ? (profile?.pictureCrop ?? null) : (user.pictureCrop ?? null),
                avatarBgColor: profile?.avatarBgColor || user.avatarBgColor || '#E8D4C8',
                plan: resolvedPlanName,
                planId: resolvedPlanId,
                subscriptionStatus: subscription?.status || user.subscriptionStatus || 'active',
                storageQuota: subscription?.storageQuota || { maxStorage: user.storageLimit || 100 * 1024 * 1024, formattedStorage: '100 MB' },
                status: user.status || 'Active',
                lastLogin: latestLogin
            },
            profile: profile || null,
            flipbooks,
            loginLogs,
            lastLogin: latestLogin,
            totalBooks: flipbooks.length,
            subscription: subscription || null,
            transactions,
            subscriptionEvents
        });
    } catch (error) {
        console.error('[UserController - getUserDetails] Error:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch user profile', error: error.message });
    }
};

/**
 * 3. Update User Role (Admin / Moderator / User)
 * PATCH /api/admin/users/:id/role
 */
const updateUserRole = async (req, res) => {
    try {
        const { id } = req.params;
        const { role } = req.body;

        const allowedRoles = ['user', 'admin', 'moderator', 'staff'];
        if (!allowedRoles.includes(role)) {
            return res.status(400).json({ success: false, message: `Invalid role: ${role}` });
        }

        const user = await User.findByIdAndUpdate(
            id,
            { $set: { role, isAdmin: role === 'admin' } },
            { new: true }
        ).select('-password');

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        res.json({
            success: true,
            message: `User role successfully updated to ${role}`,
            user
        });
    } catch (error) {
        console.error('[UserController - updateUserRole] Error:', error);
        res.status(500).json({ success: false, message: 'Failed to update user role', error: error.message });
    }
};

/**
 * 4. Update User Account Status (Active, Suspended, Banned)
 * PATCH /api/admin/users/:id/status
 */
const updateUserStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, reason = '' } = req.body;

        const allowedStatuses = ['active', 'suspended', 'banned'];
        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: `Invalid status: ${status}` });
        }

        const user = await User.findByIdAndUpdate(
            id,
            {
                $set: {
                    status,
                    isActive: status === 'active'
                }
            },
            { new: true }
        ).select('-password');

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        await clearUserGuardCache(user);

        res.json({
            success: true,
            message: `User status set to ${status}`,
            user
        });
    } catch (error) {
        console.error('[UserController - updateUserStatus] Error:', error);
        res.status(500).json({ success: false, message: 'Failed to update user status', error: error.message });
    }
};

/**
 * 5. Delete User Account
 * DELETE /api/admin/users/:id
 */
const deleteUser = async (req, res) => {
    try {
        const { id } = req.params;
        let user = null;

        if (mongoose.Types.ObjectId.isValid(id)) {
            user = await User.findByIdAndDelete(id);
        }

        if (!user) {
            user = await User.findOneAndDelete({
                $or: [
                    { userID: id },
                    { emailId: id.toLowerCase().trim() }
                ]
            });
        }

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found or already deleted' });
        }

        // Clean up related user profiles & flipbooks if needed
        try {
            await Profile.deleteMany({
                $or: [
                    { userObjectID: user._id },
                    ...(user.userID ? [{ userID: String(user.userID) }] : []),
                    ...(user.emailId ? [{ emailId: user.emailId.toLowerCase().trim() }] : [])
                ]
            });
        } catch (cleanErr) {
            console.warn('[UserController - deleteUser] Profile cleanup warning:', cleanErr.message);
        }

        // Record user deletion in backup database
        if (backupService && typeof backupService.recordUserDeletion === 'function') {
            backupService.recordUserDeletion(user, {
                req,
                user: req.admin,
                reason: 'ADMIN_DELETE'
            });
        }

        res.json({
            success: true,
            message: `User ${user.emailId || user.name || id} permanently removed from platform`,
            id
        });
    } catch (error) {
        console.error('[UserController - deleteUser] Error:', error);
        res.status(500).json({ success: false, message: 'Failed to delete user', error: error.message });
    }
};

/**
 * 6. Admin Manage User Subscription / Plan / Bonus Storage
 * PATCH /api/admin/users/:id/subscription
 */
const updateUserSubscription = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            planId,
            billingCycle = 'monthly',
            status = 'active',
            autoRenew,
            bonusStorageMB,
            extendDays,
            expireImmediately = false,
            endDate: customEndDate = null,
            reason = 'Updated by Administrator'
        } = req.body || {};

        let user = null;
        if (mongoose.Types.ObjectId.isValid(id)) {
            user = await User.findById(id).select('-password');
        }
        if (!user) {
            user = await User.findOne({
                $or: [{ userID: id }, { emailId: String(id).toLowerCase().trim() }]
            }).select('-password');
        }
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const subQuery = {
            $or: [
                { userObjectID: user._id },
                ...(user.userID ? [{ userID: String(user.userID) }] : []),
                ...(user.emailId ? [{ emailId: String(user.emailId).toLowerCase().trim() }] : [])
            ]
        };

        const previousSub = await UserSubscription.findOne(subQuery).lean();
        const resolvedPlanId = String(planId || previousSub?.planId || '').trim();
        const plan = resolvedPlanId
            ? await Plan.findOne({ planId: resolvedPlanId })
            : await Plan.findOne({ price: 0, billingCycle: 'free', isActive: true });
        if (!plan) {
            return res.status(404).json({ success: false, message: 'Plan not found' });
        }

        const isFreeTarget = Number(plan.price) === 0 || plan.billingCycle === 'free';
        const normalizedCycle = isFreeTarget
            ? 'free'
            : billingCycle === 'annual' || billingCycle === 'yearly'
            ? 'yearly'
            : billingCycle === 'lifetime'
            ? 'lifetime'
            : 'monthly';

        let resolvedStatus = expireImmediately ? 'expired' : status;
        let endDate = previousSub?.endDate || null;
        const now = new Date();
        if (expireImmediately) {
            endDate = new Date(Date.now() - 60 * 1000);
        } else if (customEndDate) {
            const parsedEnd = new Date(customEndDate);
            if (!Number.isNaN(parsedEnd.getTime())) {
                endDate = parsedEnd;
                if (parsedEnd.getTime() <= Date.now() && normalizedCycle !== 'free' && normalizedCycle !== 'lifetime') {
                    resolvedStatus = 'expired';
                }
            }
        } else if (normalizedCycle === 'free' || normalizedCycle === 'lifetime') {
            endDate = null;
        } else if (extendDays && Number(extendDays) > 0) {
            const baseDate = previousSub?.endDate && new Date(previousSub.endDate) > now
                ? new Date(previousSub.endDate)
                : now;
            endDate = new Date(baseDate.getTime() + Number(extendDays) * 24 * 60 * 60 * 1000);
        } else if (planId && (planId !== previousSub?.planId || resolvedStatus === 'active')) {
            endDate = normalizedCycle === 'yearly'
                ? new Date(new Date().setFullYear(now.getFullYear() + 1))
                : new Date(new Date().setMonth(now.getMonth() + 1));
        }

        const bonusBytes =
            typeof bonusStorageMB === 'number' && bonusStorageMB >= 0
                ? Math.round(bonusStorageMB * 1024 * 1024)
                : previousSub?.storageQuota?.bonusStorage || 0;

        const subscription = await UserSubscription.findOneAndUpdate(
            subQuery,
            {
                $set: {
                    userObjectID: user._id,
                    ...(user.userID ? { userID: user.userID } : {}),
                    ...(user.emailId ? { emailId: user.emailId.toLowerCase() } : {}),
                    planId: plan.planId,
                    planRef: plan._id,
                    planName: plan.name,
                    tier: Number(plan.tier || 1),
                    'storageQuota.maxStorage': plan.storage?.maxStorage || 100 * 1024 * 1024,
                    'storageQuota.bonusStorage': bonusBytes,
                    'storageQuota.formattedStorage': plan.storage?.formattedStorage || '100 MB',
                    'storageQuota.isUnlimited': Boolean(plan.storage?.isUnlimited),
                    limitsSnapshot: plan.limits || {},
                    featuresSnapshot: plan.features || {},
                    status: resolvedStatus,
                    billingCycle: normalizedCycle,
                    startDate: previousSub?.planId === plan.planId ? (previousSub?.startDate || now) : now,
                    endDate,
                    autoRenew: resolvedStatus === 'expired'
                        ? false
                        : typeof autoRenew === 'boolean'
                        ? autoRenew
                        : Boolean(previousSub?.autoRenew),
                    adminNotes: reason,
                    paymentGateway: {
                        provider: 'manual',
                        customerId: previousSub?.paymentGateway?.customerId || null,
                        subscriptionId: `admin_${crypto.randomBytes(4).toString('hex')}`,
                        method: 'Admin Assignment'
                    }
                }
            },
            { upsert: true, returnDocument: 'after' }
        );

        await User.findByIdAndUpdate(user._id, {
            $set: {
                planId: plan.planId,
                plan: plan.name,
                subscriptionStatus: resolvedStatus,
                storageLimit: resolvedStatus === 'expired' ? 0 : (plan.storage?.maxStorage || 100 * 1024 * 1024) + bonusBytes
            }
        });

        await clearUserGuardCache(user);

        await SubscriptionEvent.create({
            userObjectID: user._id,
            ...(user.userID ? { userID: user.userID } : {}),
            ...(user.emailId ? { emailId: user.emailId.toLowerCase() } : {}),
            subscriptionRef: subscription._id,
            eventType: resolvedStatus === 'expired' ? 'EXPIRED' : 'ADMIN_ASSIGNED',
            actorRole: 'admin',
            actorEmail: req.admin?.emailId || 'admin',
            fromPlanId: previousSub?.planId || null,
            toPlanId: plan.planId,
            billingCycle: normalizedCycle,
            reason,
            metadata: {
              bonusStorageBytes: bonusBytes,
              status: resolvedStatus
            }
        });

        res.status(200).json({
            success: true,
            message: resolvedStatus === 'expired'
                ? `Marked ${user.name || user.emailId} subscription (${plan.name}) as expired`
                : `Updated ${user.name || user.emailId} subscription to ${plan.name} (${normalizedCycle})`,
            subscription
        });
    } catch (error) {
        console.error('[UserController - updateUserSubscription] Error:', error);
        res.status(500).json({ success: false, message: 'Failed to update user subscription', error: error.message });
    }
};

/**
 * 7. Admin Refund Transaction
 * POST /api/admin/users/:id/transactions/:txId/refund
 */
const refundUserTransaction = async (req, res) => {
    try {
        const { txId } = req.params;
        const { reason = 'Admin initiated refund' } = req.body || {};

        const tx = await PaymentTransaction.findById(txId);
        if (!tx) {
            return res.status(404).json({ success: false, message: 'Transaction not found' });
        }

        if (tx.status === 'refunded') {
            return res.status(400).json({ success: false, message: 'Transaction is already refunded' });
        }

        tx.status = 'refunded';
        tx.refundInfo = {
            status: 'completed',
            refundId: `REF_${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            refundAmount: tx.amount,
            refundReason: reason,
            refundMethod: tx.paymentMethod || 'Original Method',
            refundedBy: req.admin?.emailId || 'admin',
            refundedAt: new Date()
        };
        await tx.save();

        await SubscriptionEvent.create({
            ...(tx.userObjectID ? { userObjectID: tx.userObjectID } : {}),
            ...(tx.userID ? { userID: tx.userID } : {}),
            ...(tx.emailId ? { emailId: tx.emailId } : {}),
            transactionRef: tx._id,
            eventType: 'REFUNDED',
            actorRole: 'admin',
            actorEmail: req.admin?.emailId || 'admin',
            fromPlanId: tx.planId,
            toPlanId: tx.planId,
            amount: tx.amount,
            currency: tx.currency,
            reason
        }).catch(() => {});

        res.status(200).json({
            success: true,
            message: 'Transaction marked as refunded',
            transaction: tx
        });
    } catch (error) {
        console.error('[UserController - refundUserTransaction] Error:', error);
        res.status(500).json({ success: false, message: 'Failed to process refund', error: error.message });
    }
};

module.exports = {
    listUsers,
    getUserDetails,
    updateUserRole,
    updateUserStatus,
    deleteUser,
    updateUserSubscription,
    refundUserTransaction
};
