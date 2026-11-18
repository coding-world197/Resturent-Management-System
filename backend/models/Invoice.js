import mongoose from "mongoose";

const InvoiceItemSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    qty: { type: Number, required: true },
    lineTotal: { type: Number, required: true },
  },
  { _id: false }
);

const InvoiceCustomerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    notes: { type: String, default: "" },
  },
  { _id: false }
);

const InvoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    orderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    orderType: {
      type: String,
      enum: ["delivery", "takeaway", "dine-in"],
      default: "delivery",
    },
    customer: {
      type: InvoiceCustomerSchema,
      required: true,
    },
    items: [InvoiceItemSchema],
    subtotal: { type: Number, required: true },
    tax: { type: Number, required: true },
    deliveryFee: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    discountDetails: {
      couponCode: { type: String, default: null },
      campaignId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Campaign",
        default: null,
      },
      subscriptionPercent: { type: Number, default: 0 },
      subscriptionPlan: { type: String, default: null },
    },
    grandTotal: { type: Number, required: true },
    paymentMethod: { type: String, required: true }, // "stripe", "cod", "card"
    transactionId: { type: String, default: null }, // stripePaymentIntentId or cod
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed", "cancelled"],
      default: "paid",
    },
    paidAt: { type: Date, default: Date.now },
    restaurantInfo: {
      name: { type: String, default: "Flamebox Restaurant" },
      address: { type: String, default: "123 Food Street, Clifton, Karachi, Pakistan" },
      phone: { type: String, default: "+92 300 1234567" },
      email: { type: String, default: "support@flamebox.com" },
      taxNumber: { type: String, default: "NTN-9876543-2" },
    },
    pdfUrl: { type: String, default: null },
  },
  { timestamps: true }
);

InvoiceSchema.index({ "customer.email": 1 });
InvoiceSchema.index({ createdAt: -1 });

export default mongoose.model("Invoice", InvoiceSchema);
