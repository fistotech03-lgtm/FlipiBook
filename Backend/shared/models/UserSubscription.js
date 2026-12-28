const mongoose = global.mongoose || require('mongoose');

const userSubscriptionSchema = new mongoose.Schema(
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
    planId: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    planRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'plan'
    },
    planName: {
      type: String,
      default: 'Bronze'
    },
    tier: {
      type: Number,
      default: 1
    },
    storageQuota: {
      maxStorage: {
        type: Number,
        required: true,
        default: 100 * 1024 * 1024 // 100 MB Bronze default
      },
      bonusStorage: {
        type: Number,
        default: 0
      },
      formattedStorage: {
        type: String,
        default: '100 MB'
      },
      isUnlimited: {
        type: Boolean,
        default: false
      }
    },
    // Authoritative entitlement snapshot active for this subscription period
    limitsSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    featuresSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    status: {
      type: String,
      enum: ['active', 'trialing', 'past_due', 'canceled', 'expired'],
      default: 'active',
      index: true
    },
    billingCycle: {
      type: String,
      enum: ['free', 'monthly', 'yearly', 'lifetime'],
      default: 'free'
    },
    startDate: {
      type: Date,
      default: Date.now
    },
    endDate: {
      type: Date,
      default: null
    },
    autoRenew: {
      type: Boolean,
      default: false
    },
    cancelAtPeriodEnd: {
      type: Boolean,
      default: false
    },
    canceledAt: {
      type: Date,
      default: null
    },
    cancelReason: {
      type: String,
      default: ''
    },
    appliedPayments: { type: [mongoose.Schema.Types.ObjectId], select: false, default: undefined },
    lastTransactionRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'paymentTransaction',
      default: null
    },
    paymentGateway: {
      provider: {
        type: String,
        enum: ['free', 'manual', 'stripe', 'razorpay', 'paypal', 'sandbox'],
        default: 'free'
      },
      customerId: {
        type: String,
        default: null
      },
      subscriptionId: {
        type: String,
        default: null
      },
      method: {
        type: String,
        default: null
      }
    },
    adminNotes: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

userSubscriptionSchema.index({ userObjectID: 1, status: 1 });
userSubscriptionSchema.index({ emailId: 1, status: 1 });

module.exports =
  (mongoose.models.userSubscription || mongoose.models.UserSubscription) ||
  mongoose.model('userSubscription', userSubscriptionSchema, 'userSubscriptions');
