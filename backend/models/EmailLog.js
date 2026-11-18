import mongoose from "mongoose";

const EmailLogSchema = new mongoose.Schema(
  {
    emailType: {
      type: String,
      enum: [
        "transactional_invoice",
        "campaign_marketing",
        "verification_otp",
        "password_reset",
        "test_email",
      ],
      required: true,
      index: true,
    },
    recipient: {
      type: String,
      required: true,
      index: true,
    },
    subject: {
      type: String,
      required: true,
    },
    orderId: {
      type: String,
      index: true,
      default: null,
    },
    invoiceNumber: {
      type: String,
      index: true,
      default: null,
    },
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Campaign",
      index: true,
      default: null,
    },
    status: {
      type: String,
      enum: ["pending", "queued", "sent", "failed", "bounced"],
      default: "pending",
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 3,
    },
    lastError: {
      type: String,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

EmailLogSchema.index({ campaignId: 1, status: 1 });
EmailLogSchema.index({ recipient: 1, createdAt: -1 });

export default mongoose.model("EmailLog", EmailLogSchema);
