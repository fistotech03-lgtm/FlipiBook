const mongoose = global.mongoose || require('mongoose');

const paymentTransactionSchema = new mongoose.Schema(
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
    planName: {
      type: String,
      default: ''
    },
    billingCycle: {
      type: String,
      enum: ['free', 'monthly', 'yearly', 'lifetime'],
      default: 'monthly'
    },
    // Server-verified financial breakdown (in INR or transaction currency)
    subtotalAmount: {
      type: Number,
      default: 0
    },
    discountAmount: {
      type: Number,
      default: 0
    },
    gstRate: {
      type: Number,
      default: 0
    },
    gstAmount: {
      type: Number,
      default: 0
    },
    amount: {
      type: Number,
      required: true
    },
    currency: {
      type: String,
      default: 'INR',
      uppercase: true
    },
    status: {
      type: String,
      enum: ['pending', 'success', 'failed', 'refunded'],
      default: 'pending',
      index: true
    },
    paymentGateway: {
      type: String,
      enum: ['free', 'manual', 'stripe', 'razorpay', 'paypal', 'sandbox'],
      default: 'razorpay'
    },
    paymentMethod: {
      type: String,
      default: null // e.g., 'UPI', 'Card', 'NetBanking', 'Admin Grant'
    },
    idempotencyKey: {
      type: String,
      default: undefined,
      index: { unique: true, sparse: true }
    },
    gatewayOrderId: {
      type: String,
      default: null,
      index: true
    },
    gatewayTransactionId: {
      type: String,
      default: null,
      index: true
    },
    gatewaySignature: {
      type: String,
      default: null
    },
    invoiceNumber: {
      type: String,
      default: null,
      index: true
    },
    receiptUrl: {
      type: String,
      default: null
    },
    refundInfo: {
      status: {
        type: String,
        enum: ['none', 'pending', 'completed'],
        default: 'none'
      },
      refundId: { type: String, default: null },
      refundAmount: { type: Number, default: 0 },
      refundReason: { type: String, default: '' },
      refundMethod: { type: String, default: '' },
      refundedBy: { type: String, default: null },
      refundedAt: { type: Date, default: null }
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    }
  },
  {
    timestamps: true
  }
);

paymentTransactionSchema.index({ emailId: 1, createdAt: -1 });
paymentTransactionSchema.index({ userObjectID: 1, createdAt: -1 });

module.exports =
  (mongoose.models.paymentTransaction || mongoose.models.PaymentTransaction) ||
  mongoose.model('paymentTransaction', paymentTransactionSchema, 'paymentTransactions');
