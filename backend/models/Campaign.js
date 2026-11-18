import mongoose from "mongoose";

const CampaignSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
    },
    bannerImage: {
      type: String,
      default: "",
    },
    discountType: {
      type: String,
      enum: ["percentage", "fixed"],
      default: "percentage",
    },
    discountValue: {
      type: Number,
      required: true,
      min: 0,
    },
    promoCode: {
      type: String,
      uppercase: true,
      trim: true,
      sparse: true,
      index: true,
    },
    applicableCategories: [
      {
        type: String,
      },
    ],
    applicableItems: [
      {
        type: String,
      },
    ],
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    scheduledAt: {
      type: Date,
      required: true,
      index: true,
    },
    timezone: {
      type: String,
      default: "Asia/Karachi",
    },
    targetAudience: {
      type: String,
      enum: [
        "all",
        "active_users",
        "ordered_last_30_days",
        "ordered_last_90_days",
        "subscribers",
      ],
      default: "all",
    },
    emailSubject: {
      type: String,
      required: true,
    },
    emailContent: {
      type: String,
      required: true, // Rich HTML template supporting {{name}}, {{promoCode}}, {{discountValue}}, {{unsubscribeUrl}}
    },
    status: {
      type: String,
      enum: [
        "draft",
        "scheduled",
        "sending",
        "paused",
        "completed",
        "failed",
        "cancelled",
      ],
      default: "draft",
      index: true,
    },
    batchSize: {
      type: Number,
      default: 500,
    },
    stats: {
      totalRecipients: { type: Number, default: 0 },
      queuedCount: { type: Number, default: 0 },
      sentCount: { type: Number, default: 0 },
      failedCount: { type: Number, default: 0 },
      bouncedCount: { type: Number, default: 0 },
      unsubscribedCount: { type: Number, default: 0 },
      openCount: { type: Number, default: 0 },
      clickCount: { type: Number, default: 0 },
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true }
);

CampaignSchema.index({ status: 1, scheduledAt: 1 });
CampaignSchema.index({ promoCode: 1 });
CampaignSchema.index({ createdAt: -1 });

export default mongoose.model("Campaign", CampaignSchema);
