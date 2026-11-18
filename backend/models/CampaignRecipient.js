import mongoose from "mongoose";

const CampaignRecipientSchema = new mongoose.Schema(
  {
    campaignId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Campaign",
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      default: "Valued Customer",
    },
    batchNumber: {
      type: Number,
      default: 0,
      index: true,
    },
    status: {
      type: String,
      enum: ["queued", "sent", "failed", "bounced", "skipped_unsubscribed"],
      default: "queued",
      index: true,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    error: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

// Compound unique index ensures idempotency: a user can never be inserted twice for the same campaign
CampaignRecipientSchema.index({ campaignId: 1, email: 1 }, { unique: true });
// Fast query for batch workers and resume on restart
CampaignRecipientSchema.index({ campaignId: 1, status: 1, batchNumber: 1 });

export default mongoose.model("CampaignRecipient", CampaignRecipientSchema);
