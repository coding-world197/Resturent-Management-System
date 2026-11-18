import jwt from "jsonwebtoken";
import Order from "../models/Order.js";
import Subscription from "../models/Subscription.js";
import Campaign from "../models/Campaign.js";
import { triggerInvoiceEmail } from "../services/invoiceService.js";

export const createOrder = async (req, res) => {
  try {
    const rawOrder = req.body;
    const paymentMethod = (
      rawOrder.paymentMethod ||
      rawOrder.payment_method ||
      "cod"
    ).toLowerCase();

    // ── Optional subscription discount ──────────────────────────────────
    let subscriptionDiscount = 0;
    let subscriptionDiscountPercent = 0;
    let subscriptionPlan = null;
    let totalBeforeDiscount = null;

    // Try to extract userId from JWT (optional – don't fail if missing)
    let userId = null;
    try {
      const token = req.headers.authorization?.split(" ")[1];
      if (token) {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || "fallback_secret");
        userId = decoded.id;
      }
    } catch {
      // no valid token – proceed without discount
    }

    let subtotal = Number(rawOrder.subtotal || 0);
    let delivery = Number(rawOrder.delivery || 0);
    let tax = Number(rawOrder.tax || 0);
    let total = Number(rawOrder.total || 0);

    if (userId) {
      const activeSub = await Subscription.findOne({
        userId,
        status: "active",
        expiryDate: { $gt: new Date() },
      });

      if (activeSub) {
        totalBeforeDiscount = subtotal + delivery + tax;
        subscriptionDiscountPercent = activeSub.discountPercent;
        subscriptionPlan = activeSub.plan;
        subscriptionDiscount = Number((subtotal * (activeSub.discountPercent / 100)).toFixed(2));
        total = Number((subtotal + delivery + tax - subscriptionDiscount).toFixed(2));
      }
    }

    // ── Campaign / Promo code discount ──────────────────────────────────
    let couponDiscount = 0;
    let validPromoCode = null;
    let campaignId = null;

    if (rawOrder.promoCode) {
      const pCode = String(rawOrder.promoCode).trim().toUpperCase();
      const campaign = await Campaign.findOne({
        promoCode: pCode,
        status: { $ne: "cancelled" },
        startDate: { $lte: new Date() },
        endDate: { $gte: new Date() },
      });

      if (campaign) {
        if (!totalBeforeDiscount) totalBeforeDiscount = subtotal + delivery + tax;
        validPromoCode = campaign.promoCode;
        campaignId = campaign._id;
        if (campaign.discountType === "percentage") {
          couponDiscount = Number(((subtotal * campaign.discountValue) / 100).toFixed(2));
        } else {
          couponDiscount = Number(Math.min(subtotal, campaign.discountValue).toFixed(2));
        }
        total = Number(Math.max(0, total - couponDiscount).toFixed(2));
      }
    }

    const initialPaymentStatus =
      rawOrder.paymentStatus || (paymentMethod === "stripe" ? "pending" : "pending");

    const orderData = {
      ...rawOrder,
      paymentMethod,
      payment_method: paymentMethod,
      paymentStatus: initialPaymentStatus,
      status: rawOrder.status || "Pending",
      created_at: rawOrder.created_at || new Date(),
      total,
      subscriptionDiscount,
      subscriptionDiscountPercent,
      subscriptionPlan,
      totalBeforeDiscount,
      couponDiscount,
      couponCode: validPromoCode,
      campaignId,
      orderType: rawOrder.orderType || "delivery",
    };

    const order = await Order.create(orderData);

    // If order was created directly in paid state, trigger invoice
    if (order.paymentStatus === "paid") {
      triggerInvoiceEmail(order.id).catch((err) =>
        console.error(`[createOrder] triggerInvoiceEmail error for ${order.id}:`, err.message)
      );
    }

    res.status(201).json(order);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const getOrders = async (req, res) => {
  try {
    const orders = await Order.find({}).sort({ created_at: -1, createdAt: -1 });
    res.json(orders);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, paymentStatus } = req.body;
    const update = {};
    if (status) update.status = status;
    if (paymentStatus) {
      update.paymentStatus = paymentStatus;
      if (paymentStatus === "paid") {
        update.paidAt = new Date();
      }
    }

    const oldOrder = await Order.findOne({ id });
    const order = await Order.findOneAndUpdate({ id }, update, { new: true });

    // If status transitioned to "paid", automatically queue invoice email
    if (order && paymentStatus === "paid" && oldOrder?.paymentStatus !== "paid") {
      triggerInvoiceEmail(order.id).catch((err) =>
        console.error(`[updateOrderStatus] triggerInvoiceEmail error for ${order.id}:`, err.message)
      );
    }

    res.json(order);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
