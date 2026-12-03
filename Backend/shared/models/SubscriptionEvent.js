const mongoose = global.mongoose || require('mongoose');

/**
 * Immutable append-only audit ledger for all subscription & billing transitions.
 * Enables full compliance, debugging, revenue reconciliation, and admin timeline views.
 */
const subscriptionEventSchema = new mongoose.Schema(
  {
    userObjectID: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'user',
      required: false,
      index: true
    },
    userID: {
      type: String,
      trim: true,
      index: true
    },
    emailId: {
      type: String,
      trim: true,
      lowercase: true,
      index: true
    },
    subscriptionRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'userSubscription',
      default: null,
      index: true
    },
    transactionRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'paymentTransaction',
      default: null
    },
    eventType: {
      type: String,
      required: true,
      enum: [
        'PURCHASED',
        'UPGRADED',
        'DOWNGRADED',
        'RENEWED',
        'SANDBOX_PURCHASED',
        'FREE_ACTIVATED',
        'AUTO_RENEW_TOGGLED',
        'CANCELED',
        'EXPIRED',
        'BLOCKED',
        'REACTIVATED',
        'ADMIN_ASSIGNED',
        'BONUS_STORAGE_GRANTED',
        'PAYMENT_FAILED',
        'REFUNDED'
      ],
      index: true
    },
    actorRole: {
      type: String,
      enum: ['user', 'admin', 'webhook', 'system'],
      default: 'user'
    },
    actorEmail: {
      type: String,
      default: null
    },
    fromPlanId: {
      type: String,
      default: null
    },
    toPlanId: {
      type: String,
      default: null
    },
    billingCycle: {
      type: String,
      default: null
    },
    amount: {
      type: Number,
      default: 0
    },
    currency: {
      type: String,
      default: 'INR'
    },
    reason: {
      type: String,
      default: ''
    },
    ipAddress: {
      type: String,
      default: null
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

subscriptionEventSchema.index({ emailId: 1, createdAt: -1 });
subscriptionEventSchema.index({ userObjectID: 1, createdAt: -1 });

module.exports =
  (mongoose.models.subscriptionEvent || mongoose.models.SubscriptionEvent) ||
  mongoose.model('subscriptionEvent', subscriptionEventSchema, 'subscriptionEvents');
