/**
 * Stripe Payment Controller for FLAMEBOX
 * Uses Stripe Payment Intents API + Stripe Elements + Webhooks
 */
import Stripe from "stripe";
import jwt from "jsonwebtoken";
import Order from "../models/Order.js";
import MenuItem from "../models/MenuItem.js";
import Campaign from "../models/Campaign.js";
import { handleSubscriptionWebhookEvent } from "./subscriptionController.js";
import Subscription from "../models/Subscription.js";
import { triggerInvoiceEmail } from "../services/invoiceService.js";

// Initialize Stripe instance lazily to ensure environment variables are loaded
function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error(
      "[Stripe] STRIPE_SECRET_KEY is missing. Please set it in backend/.env"
    );
  }
  return new Stripe(secretKey, {
    apiVersion: "2024-04-10",
  });
}

const DELIVERY_FEE = 2.99;
const TAX_RATE = 0.08; // 8%

/**
 * Helper to optionally extract and verify JWT user from Authorization header
 */
function extractUserFromHeader(req) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET || "fallback_secret"
      );
      return decoded;
    }
  } catch (err) {
    // Optional token expired or invalid
  }
  return null;
}

/**
 * GET /api/payments/config
 * Returns the publishable key to the client
 */
export const getPaymentConfig = (req, res) => {
  const publishableKey =
    process.env.STRIPE_PUBLISHABLE_KEY ||
    process.env.VITE_STRIPE_PUBLISHABLE_KEY ||
    "";
  res.json({ publishableKey });
};

/**
 * POST /api/payments/create-payment-intent
 * Calculates server-side prices from MongoDB, validates items, creates/updates
 * a Stripe PaymentIntent and persists the pending order.
 */
export const createPaymentIntent = async (req, res) => {
  try {
    const stripe = getStripe();
    const user = extractUserFromHeader(req);

    const { orderId: clientOrderId, customer, items } = req.body;

    // 1. Validate customer information
    if (
      !customer ||
      !customer.name ||
      !customer.email ||
      !customer.phone ||
      !customer.address
    ) {
      return res.status(400).json({
        success: false,
        error: "Complete delivery information is required.",
      });
    }

    // 2. Validate items
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        error: "Cart is empty. Please add items to your cart.",
      });
    }

    // 3. Fetch current products from database to ensure genuine prices
    const itemIds = items.map((i) => String(i.id));
    const dbMenuItems = await MenuItem.find({ id: { $in: itemIds } });
    const menuMap = new Map(dbMenuItems.map((m) => [String(m.id), m]));

    const validatedItems = [];
    let serverSubtotal = 0;

    for (const item of items) {
      const dbItem = menuMap.get(String(item.id));
      if (!dbItem) {
        return res.status(400).json({
          success: false,
          error: `Dish "${item.name || item.id}" is no longer on the menu.`,
        });
      }

      if (dbItem.in_stock === false) {
        return res.status(400).json({
          success: false,
          error: `"${dbItem.name}" is currently out of stock.`,
        });
      }

      const qty = parseInt(item.qty, 10);
      if (isNaN(qty) || qty < 1 || qty > 100) {
        return res.status(400).json({
          success: false,
          error: `Invalid quantity for "${dbItem.name}".`,
        });
      }

      const itemPrice = Number(dbItem.price);
      serverSubtotal += itemPrice * qty;

      validatedItems.push({
        id: String(dbItem.id),
        name: dbItem.name,
        price: itemPrice,
        qty,
        image: dbItem.image || "",
      });
    }

    // 4. Calculate Delivery, Tax, and Total on the server
    const delivery = serverSubtotal > 0 ? DELIVERY_FEE : 0;
    const tax = Number((serverSubtotal * TAX_RATE).toFixed(2));
    let total = Number((serverSubtotal + delivery + tax).toFixed(2));

    // ── Subscription discount ───────────────────────────────────────────
    let subscriptionDiscount = 0;
    let subscriptionDiscountPercent = 0;
    let subscriptionPlan = null;
    let totalBeforeDiscount = null;

    if (user?.id) {
      const activeSub = await Subscription.findOne({
        userId: user.id,
        status: "active",
        expiryDate: { $gt: new Date() },
      });

      if (activeSub) {
        totalBeforeDiscount = total;
        subscriptionDiscountPercent = activeSub.discountPercent;
        subscriptionPlan = activeSub.plan;
        subscriptionDiscount = Number((serverSubtotal * (activeSub.discountPercent / 100)).toFixed(2));
        total = Number((serverSubtotal + delivery + tax - subscriptionDiscount).toFixed(2));
      }
    }

    // ── Campaign / Promo code discount ──────────────────────────────────
    let couponDiscount = 0;
    let validPromoCode = null;
    let campaignId = null;

    if (req.body.promoCode) {
      const pCode = String(req.body.promoCode).trim().toUpperCase();
      const campaign = await Campaign.findOne({
        promoCode: pCode,
        status: { $ne: "cancelled" },
        startDate: { $lte: new Date() },
        endDate: { $gte: new Date() },
      });

      if (campaign) {
        if (!totalBeforeDiscount) totalBeforeDiscount = total;
        validPromoCode = campaign.promoCode;
        campaignId = campaign._id;
        if (campaign.discountType === "percentage") {
          couponDiscount = Number(((serverSubtotal * campaign.discountValue) / 100).toFixed(2));
        } else {
          couponDiscount = Number(Math.min(serverSubtotal, campaign.discountValue).toFixed(2));
        }
        total = Number(Math.max(0, total - couponDiscount).toFixed(2));
      }
    }

    // Convert total to smallest currency unit (cents for USD)
    const amountInCents = Math.round(total * 100);
    const currency = (process.env.STRIPE_CURRENCY || "usd").toLowerCase();

    // 5. Generate or verify Order ID
    const orderId =
      clientOrderId || `ORD-${Date.now().toString().slice(-6)}`;

    // 6. Check if an existing order with a payment intent already exists for this orderId
    const existingOrder = await Order.findOne({ id: orderId });
    let paymentIntent;

    if (existingOrder && existingOrder.stripePaymentIntentId) {
      try {
        // Retrieve and update existing PaymentIntent if still pending
        const existingPi = await stripe.paymentIntents.retrieve(
          existingOrder.stripePaymentIntentId
        );
        if (
          existingPi.status === "requires_payment_method" ||
          existingPi.status === "requires_confirmation" ||
          existingPi.status === "requires_action"
        ) {
          paymentIntent = await stripe.paymentIntents.update(
            existingOrder.stripePaymentIntentId,
            {
              amount: amountInCents,
              currency,
              metadata: {
                orderId,
                customerEmail: customer.email.trim(),
                customerName: customer.name.trim(),
                userId: user?.id || "",
              },
            }
          );
        }
      } catch (piErr) {
        console.warn(
          "[PaymentIntent] Could not update existing PI, creating new:",
          piErr.message
        );
      }
    }

    if (!paymentIntent) {
      paymentIntent = await stripe.paymentIntents.create({
        amount: amountInCents,
        currency,
        automatic_payment_methods: {
          enabled: true,
        },
        metadata: {
          orderId,
          customerEmail: customer.email.trim(),
          customerName: customer.name.trim(),
          customerPhone: customer.phone.trim(),
          userId: user?.id || "",
        },
        receipt_email: customer.email.trim() || undefined,
        description: `Flamebox Order ${orderId}`,
      });
    }

    // 7. Upsert the Order in MongoDB in pending state
    await Order.findOneAndUpdate(
      { id: orderId },
      {
        id: orderId,
        customer: {
          name: customer.name.trim(),
          email: customer.email.trim(),
          phone: customer.phone.trim(),
          address: customer.address.trim(),
          notes: customer.notes?.trim() || "",
        },
        items: validatedItems,
        payment_method: "stripe",
        paymentMethod: "stripe",
        subtotal: Number(serverSubtotal.toFixed(2)),
        delivery: Number(delivery.toFixed(2)),
        tax: Number(tax.toFixed(2)),
        total: Number(total.toFixed(2)),
        status: "Pending",
        paymentStatus: "pending",
        stripePaymentIntentId: paymentIntent.id,
        created_at: existingOrder?.created_at || new Date(),
        subscriptionDiscount,
        subscriptionDiscountPercent,
        subscriptionPlan,
        totalBeforeDiscount,
        couponDiscount,
        couponCode: validPromoCode,
        campaignId,
        orderType: req.body.orderType || "delivery",
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    console.log(
      `[Stripe] Created PaymentIntent ${paymentIntent.id} for Order ${orderId} ($${total})`
    );

    res.json({
      success: true,
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      orderId,
      subtotal: Number(serverSubtotal.toFixed(2)),
      delivery: Number(delivery.toFixed(2)),
      tax: Number(tax.toFixed(2)),
      total: Number(total.toFixed(2)),
      subscriptionDiscount,
      subscriptionDiscountPercent,
      subscriptionPlan,
      totalBeforeDiscount,
      couponDiscount,
      couponCode: validPromoCode,
    });
  } catch (error) {
    console.error("[createPaymentIntent] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/payments/webhook
 * Handles Stripe webhook events with raw request body signature verification.
 * Events: payment_intent.succeeded, payment_intent.payment_failed, payment_intent.canceled
 */
export const stripeWebhook = async (req, res) => {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("[Webhook] STRIPE_WEBHOOK_SECRET is not configured.");
    return res.status(500).json({ error: "Webhook secret not configured." });
  }

  const sig = req.headers["stripe-signature"];
  if (!sig) {
    console.warn("[Webhook] Missing stripe-signature header.");
    return res.status(400).json({ error: "Missing stripe-signature header" });
  }

  let event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err) {
    console.error("[Webhook] Signature verification failed:", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  console.log(`[Webhook] Verified event received: ${event.type}`);

  try {
    // 1. Process Subscription Events
    if (
      event.type.startsWith("customer.subscription.") ||
      event.type.startsWith("invoice.") ||
      (event.type === "checkout.session.completed" &&
        event.data.object.mode === "subscription")
    ) {
      await handleSubscriptionWebhookEvent(event);
    }

    switch (event.type) {
      case "payment_intent.succeeded": {
        const paymentIntent = event.data.object;
        const orderId = paymentIntent.metadata?.orderId;

        console.log(
          `[Webhook] Payment succeeded for PI: ${paymentIntent.id}, Order: ${orderId}`
        );

        // Find order by stripePaymentIntentId or by metadata orderId
        const query = orderId
          ? { $or: [{ id: orderId }, { stripePaymentIntentId: paymentIntent.id }] }
          : { stripePaymentIntentId: paymentIntent.id };

        const order = await Order.findOne(query);

        if (!order) {
          console.warn(
            `[Webhook] Order not found for succeeded PaymentIntent: ${paymentIntent.id}`
          );
          // Return 200 so Stripe doesn't continually retry if order wasn't found
          return res.status(200).json({ received: true });
        }

        // Idempotency: Skip if already marked as paid
        if (order.paymentStatus === "paid") {
          console.log(
            `[Webhook] Order ${order.id} is already marked as paid. Skipping.`
          );
          return res.status(200).json({ received: true });
        }

        order.paymentStatus = "paid";
        order.paymentMethod = "stripe";
        order.payment_method = "stripe";
        order.stripePaymentIntentId = paymentIntent.id;
        order.paidAt = new Date();
        order.status = "Preparing"; // Automatically send to kitchen upon verified payment

        await order.save();
        console.log(
          `[Webhook] ✅ Order ${order.id} updated to paymentStatus: 'paid' and status: 'Preparing'.`
        );
        // Automatically generate & queue invoice email
        triggerInvoiceEmail(order.id).catch((e) =>
          console.error(`[Webhook] triggerInvoiceEmail error for ${order.id}:`, e.message)
        );
        break;
      }

      case "payment_intent.payment_failed": {
        const paymentIntent = event.data.object;
        const orderId = paymentIntent.metadata?.orderId;
        const failureMessage =
          paymentIntent.last_payment_error?.message || "Payment failed";

        console.warn(
          `[Webhook] Payment failed for PI: ${paymentIntent.id}, reason: ${failureMessage}`
        );

        const query = orderId
          ? { $or: [{ id: orderId }, { stripePaymentIntentId: paymentIntent.id }] }
          : { stripePaymentIntentId: paymentIntent.id };

        const order = await Order.findOne(query);
        if (order && order.paymentStatus !== "paid") {
          order.paymentStatus = "failed";
          await order.save();
          console.log(`[Webhook] Order ${order.id} marked as 'failed'.`);
        }
        break;
      }

      case "payment_intent.canceled": {
        const paymentIntent = event.data.object;
        const orderId = paymentIntent.metadata?.orderId;

        console.log(`[Webhook] PaymentIntent canceled: ${paymentIntent.id}`);

        const query = orderId
          ? { $or: [{ id: orderId }, { stripePaymentIntentId: paymentIntent.id }] }
          : { stripePaymentIntentId: paymentIntent.id };

        const order = await Order.findOne(query);
        if (order && order.paymentStatus !== "paid") {
          order.paymentStatus = "cancelled";
          await order.save();
          console.log(`[Webhook] Order ${order.id} marked as 'cancelled'.`);
        }
        break;
      }

      default:
        // Ignore unhandled event types gracefully
        break;
    }
  } catch (handlerErr) {
    console.error("[Webhook] Handler error:", handlerErr.message);
    // Still send 200 so Stripe doesn't bombard the server on unhandled exceptions
  }

  res.status(200).json({ received: true });
};

/**
 * GET /api/payments/order-status/:orderId
 * Returns order payment status for the frontend polling / confirmation page.
 * If the order is not yet marked as 'paid', checks Stripe API directly to ensure
 * instantaneous updates even before webhooks arrive or in local testing.
 */
export const getPaymentStatus = async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = await Order.findOne({ id: orderId });

    if (!order) {
      return res
        .status(404)
        .json({ success: false, error: "Order not found." });
    }

    // Direct verification fallback with Stripe:
    if (order.paymentStatus !== "paid" && order.stripePaymentIntentId) {
      try {
        const stripe = getStripe();
        const paymentIntent = await stripe.paymentIntents.retrieve(
          order.stripePaymentIntentId
        );

        if (paymentIntent && paymentIntent.status === "succeeded") {
          order.paymentStatus = "paid";
          order.paidAt = new Date();
          order.paymentMethod = "stripe";
          order.payment_method = "stripe";
          if (order.status === "Pending") {
            order.status = "Preparing";
          }
          await order.save();
          console.log(
            `[getPaymentStatus] Verified directly with Stripe: Order ${order.id} is paid.`
          );
          triggerInvoiceEmail(order.id).catch((e) =>
            console.error(`[getPaymentStatus] triggerInvoiceEmail error for ${order.id}:`, e.message)
          );
        } else if (paymentIntent && paymentIntent.status === "canceled") {
          order.paymentStatus = "cancelled";
          await order.save();
        }
      } catch (stripeErr) {
        console.warn(
          `[getPaymentStatus] Direct Stripe check failed for ${order.id}:`,
          stripeErr.message
        );
      }
    }

    res.json({
      success: true,
      order: {
        id: order.id,
        status: order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod || order.payment_method,
        paidAt: order.paidAt,
        total: order.total,
        customerName: order.customer?.name,
        createdAt: order.created_at,
      },
    });
  } catch (err) {
    console.error("[getPaymentStatus] Error:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
};

/**
 * POST /api/payments/confirm-client-payment
 * Called right after client-side Stripe confirmation succeeds to instantly mark order as paid
 * after verifying with Stripe API.
 */
export const confirmClientPayment = async (req, res) => {
  try {
    const { orderId, paymentIntentId } = req.body;
    if (!orderId) {
      return res.status(400).json({ success: false, error: "orderId is required" });
    }

    const order = await Order.findOne({ id: orderId });
    if (!order) {
      return res.status(404).json({ success: false, error: "Order not found" });
    }

    if (order.paymentStatus === "paid") {
      return res.json({ success: true, order });
    }

    const piId = paymentIntentId || order.stripePaymentIntentId;
    if (piId) {
      const stripe = getStripe();
      const paymentIntent = await stripe.paymentIntents.retrieve(piId);

      if (paymentIntent && paymentIntent.status === "succeeded") {
        order.paymentStatus = "paid";
        order.paidAt = new Date();
        order.paymentMethod = "stripe";
        order.payment_method = "stripe";
        order.stripePaymentIntentId = paymentIntent.id;
        if (order.status === "Pending") {
          order.status = "Preparing";
        }
        await order.save();
        console.log(`[confirmClientPayment] Successfully confirmed order ${order.id}`);
        triggerInvoiceEmail(order.id).catch((e) =>
          console.error(`[confirmClientPayment] triggerInvoiceEmail error for ${order.id}:`, e.message)
        );
        return res.json({ success: true, order });
      }
    }

    res.json({ success: false, error: "Payment not verified as succeeded yet" });
  } catch (err) {
    console.error("[confirmClientPayment] Error:", err.message);
    res.status(500).json({ success: false, error: err.message });
  }
};
