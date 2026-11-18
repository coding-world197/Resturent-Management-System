import mongoose from "mongoose";

const OrderItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    qty: { type: Number, required: true },
    image: { type: String },
  },
  { _id: false }
);

const CustomerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    notes: { type: String },
  },
  { _id: false }
);

const OrderSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true },
    customer: { type: CustomerSchema, required: true },
    items: [OrderItemSchema],
    payment_method: { type: String, required: true },
    subtotal: { type: Number, required: true },
    delivery: { type: Number, required: true },
    tax: { type: Number, required: true },
    total: { type: Number, required: true },
    status: { type: String, default: "Pending" },
    created_at: { type: Date, default: Date.now },

    // ── Stripe & Payment Fields ──────────────────────────────────────────
    paymentMethod: {
      type: String,
      enum: ["cod", "card", "stripe"],
      default: "cod",
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "cancelled"],
      default: "pending",
    },
    stripePaymentIntentId: { type: String, default: null },
    stripeSessionId: { type: String, default: null },
    paidAt: { type: Date, default: null },

    // ── Subscription Discount Fields ─────────────────────────────────────
    subscriptionDiscount: { type: Number, default: 0 },      // discount amount in currency
    subscriptionDiscountPercent: { type: Number, default: 0 }, // 5 or 2
    subscriptionPlan: { type: String, default: null },         // "monthly" or "yearly"
    totalBeforeDiscount: { type: Number, default: null },      // original total before discount

    // ── Campaign / Coupon Discount Fields ────────────────────────────────
    couponDiscount: { type: Number, default: 0 },
    couponCode: { type: String, default: null },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "Campaign", default: null },

    // ── Order Type ───────────────────────────────────────────────────────
    orderType: {
      type: String,
      enum: ["delivery", "takeaway", "dine-in"],
      default: "delivery",
    },
  },
  { timestamps: true }
);

export default mongoose.model("Order", OrderSchema);
