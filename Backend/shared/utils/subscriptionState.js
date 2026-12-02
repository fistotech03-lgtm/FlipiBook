const UserSubscription = require('../models/UserSubscription');
const SubscriptionEvent = require('../models/SubscriptionEvent');
const User = require('../models/User');

/**
 * Transitions an overdue active/trialing subscription to 'expired', updates the User
 * summary record, and records an immutable EXPIRED audit event.
 */
const syncSubscriptionExpiry = async (subDoc) => {
  if (!subDoc) return null;

  const isPaidCycle =
    subDoc.billingCycle !== 'free' &&
    subDoc.billingCycle !== 'lifetime' &&
    Number(subDoc.tier || 1) > 1;

  if (
    isPaidCycle &&
    subDoc.endDate &&
    ['active', 'trialing'].includes(subDoc.status) &&
    new Date(subDoc.endDate).getTime() <= Date.now()
  ) {
    const updated = await UserSubscription.findOneAndUpdate(
      { _id: subDoc._id, status: { $in: ['active', 'trialing'] } },
      {
        $set: {
          status: 'expired',
          autoRenew: false
        }
      },
      { returnDocument: 'after' }
    );

    if (updated) {
      const userConds = [];
      if (updated.userObjectID) userConds.push({ _id: updated.userObjectID });
      if (updated.userID) userConds.push({ userID: updated.userID });
      if (updated.emailId) userConds.push({ emailId: updated.emailId });

      if (userConds.length > 0) {
        await User.findOneAndUpdate(
          userConds.length === 1 ? userConds[0] : { $or: userConds },
          { $set: { subscriptionStatus: 'expired' } }
        ).catch(() => {});
      }

      await SubscriptionEvent.create({
        ...(updated.userObjectID ? { userObjectID: updated.userObjectID } : {}),
        ...(updated.userID ? { userID: updated.userID } : {}),
        ...(updated.emailId ? { emailId: updated.emailId } : {}),
        subscriptionRef: updated._id,
        eventType: 'EXPIRED',
        actorRole: 'system',
        fromPlanId: updated.planId,
        toPlanId: updated.planId,
        billingCycle: updated.billingCycle,
        reason: `Plan expired on ${new Date(updated.endDate).toISOString()}`
      }).catch(() => {});

      return updated;
    }
  }

  return subDoc;
};

/**
 * Bulk background sweep for overdue subscriptions.
 */
const expireOverdueSubscriptions = async () => {
  const overdueList = await UserSubscription.find({
    billingCycle: { $nin: ['free', 'lifetime'] },
    tier: { $gt: 1 },
    status: { $in: ['active', 'trialing'] },
    endDate: { $lte: new Date() }
  }).limit(200);

  let expiredCount = 0;
  for (const sub of overdueList) {
    const res = await syncSubscriptionExpiry(sub);
    if (res && res.status === 'expired') expiredCount += 1;
  }
  return expiredCount;
};

/**
 * Computes human-readable expiry / blocking state metadata for API & Frontend banners.
 */
const computeSubscriptionFlags = (subDoc, userDoc = null) => {
  const userStatus = String(userDoc?.status || 'active').toLowerCase();
  const isAccountBlocked =
    userDoc?.isActive === false || ['suspended', 'banned', 'blocked'].includes(userStatus);

  const status = subDoc?.status || 'active';
  const endDate = subDoc?.endDate ? new Date(subDoc.endDate) : null;
  const nowMs = Date.now();

  const isFreeSub = subDoc?.billingCycle === 'free' || Number(subDoc?.tier || 1) <= 1;

  const isExpired =
    status === 'expired' ||
    (Boolean(endDate) &&
      !isFreeSub &&
      subDoc?.billingCycle !== 'lifetime' &&
      endDate.getTime() <= nowMs);

  const isBlocked = isAccountBlocked || isExpired || ['canceled', 'past_due'].includes(status);

  const msRemaining = endDate ? endDate.getTime() - nowMs : null;
  const daysRemaining = msRemaining !== null ? Math.ceil(msRemaining / (24 * 60 * 60 * 1000)) : null;
  const isExpiringSoon =
    Boolean(endDate) &&
    !isExpired &&
    !isFreeSub &&
    daysRemaining !== null &&
    daysRemaining >= 0 &&
    daysRemaining <= 7;

  return {
    isAccountBlocked,
    userStatus,
    isExpired,
    isBlocked,
    daysRemaining,
    isExpiringSoon
  };
};

module.exports = {
  syncSubscriptionExpiry,
  expireOverdueSubscriptions,
  computeSubscriptionFlags
};
