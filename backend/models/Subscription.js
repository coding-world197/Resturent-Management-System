import mongoose from "mongoose";

const SubscriptionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    stripeCustomerId: { type: String, default: null },
    stripeSubscriptionId: { type: String, default: null },
    stripePriceId: { type: String, default: null },
    planType: { type: String, enum: ["monthly", "yearly"], required: true },
    plan: { type: String, enum: ["monthly", "yearly"] }, // Backwards compatibility
    amount: { type: Number, required: true }, // 50 or 189
    price: { type: Number }, // Backwards compatibility
    currency: { type: String, default: "usd" },
    discountPercentage: { type: Number, required: true }, // 5 or 2
    discountPercent: { type: Number }, // Backwards compatibility
    status: {
      type: String,
      enum: ["active", "past_due", "cancelled", "expired", "incomplete"],
      default: "active",
    },
    startDate: { type: Date, default: Date.now },
    currentPeriodStart: { type: Date },
    currentPeriodEnd: { type: Date },
    expiryDate: { type: Date }, // Backwards compatibility
    cancelAtPeriodEnd: { type: Boolean, default: false },
    renewedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Middleware to keep backwards compatibility fields synchronized
SubscriptionSchema.pre("save", function (next) {
  if (this.planType && !this.plan) this.plan = this.planType;
  if (this.plan && !this.planType) this.planType = this.plan;
  if (this.amount != null && this.price == null) this.price = this.amount;
  if (this.price != null && this.amount == null) this.amount = this.price;
  if (this.discountPercentage != null && this.discountPercent == null)
    this.discountPercent = this.discountPercentage;
  if (this.discountPercent != null && this.discountPercentage == null)
    this.discountPercentage = this.discountPercent;
  if (this.currentPeriodEnd && !this.expiryDate)
    this.expiryDate = this.currentPeriodEnd;
  if (this.expiryDate && !this.currentPeriodEnd)
    this.currentPeriodEnd = this.expiryDate;
  next();
});

// Fast indexing for active lookups and stripe IDs
SubscriptionSchema.index({ userId: 1, status: 1 });
SubscriptionSchema.index({ stripeSubscriptionId: 1 });
SubscriptionSchema.index({ stripeCustomerId: 1 });

export default mongoose.model("Subscription", SubscriptionSchema);
