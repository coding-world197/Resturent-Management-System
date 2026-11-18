import jwt from "jsonwebtoken";
import Stripe from "stripe";
import Subscription from "../models/Subscription.js";
import User from "../models/User.js";
import Order from "../models/Order.js";
import ProcessedEvent from "../models/ProcessedEvent.js";

// ── Helpers ─────────────────────────────────────────────────────────────────

function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("[Stripe] STRIPE_SECRET_KEY is missing in backend/.env");
  }
  return new Stripe(secretKey, { apiVersion: "2024-04-10" });
}

const PLAN_CONFIG = {
  monthly: {
    name: "Monthly Subscription",
    price: 50,
    discountPercent: 5,
    getPriceId: () => process.env.STRIPE_MONTHLY_PRICE_ID,
  },
  yearly: {
    name: "Yearly Subscription",
    price: 189,
    discountPercent: 2,
    getPriceId: () => process.env.STRIPE_YEARLY_PRICE_ID,
  },
};

function extractUser(req) {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || "fallback_secret");
    return decoded;
  } catch {
    return null;
  }
}

// ── Controllers ─────────────────────────────────────────────────────────────

/**
 * POST /api/subscriptions/create-checkout-session
 * Authenticates user, loads corresponding plan's Stripe price ID from env,
 * and creates a Stripe Checkout Session in subscription mode.
 */
export const createSubscriptionCheckoutSession = async (req, res) => {
  try {
    const userPayload = extractUser(req);
    if (!userPayload?.id) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }

    const { plan } = req.body;
    const planType = (plan || "").toLowerCase();
    const config = PLAN_CONFIG[planType];

    if (!config) {
      return res.status(400).json({
        success: false,
        error: "Invalid plan. Choose 'monthly' or 'yearly'.",
      });
    }

    const priceId = config.getPriceId();
    if (!priceId) {
      return res.status(500).json({
        success: false,
        error: `Stripe Price ID for ${planType} plan is not configured.`,
      });
    }

    const user = await User.findById(userPayload.id);
    if (!user) {
      return res.status(404).json({ success: false, error: "User not found." });
    }

    // Check for an already active subscription
    const existingActive = await Subscription.findOne({
      userId: user._id,
      status: "active",
      currentPeriodEnd: { $gt: new Date() },
    });

    if (existingActive) {
      return res.status(400).json({
        success: false,
        error: "You already have an active subscription.",
      });
    }

    const stripe = getStripe();
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";

    // Re-use or locate existing Stripe customer ID
    let customerId = existingActive?.stripeCustomerId;
    if (!customerId) {
      const existingSub = await Subscription.findOne({
        userId: user._id,
        stripeCustomerId: { $exists: true, $ne: null },
      });
      customerId = existingSub?.stripeCustomerId;
    }

    if (!customerId) {
      // Find customer on Stripe by email or create new
      const customers = await stripe.customers.list({ email: user.email, limit: 1 });
      if (customers.data.length > 0) {
        customerId = customers.data[0].id;
      } else {
        const newCustomer = await stripe.customers.create({
          email: user.email,
          name: user.full_name,
          metadata: { userId: String(user._id) },
        });
        customerId = newCustomer.id;
      }
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      payment_method_types: ["card"],
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${frontendUrl}/subscription-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${frontendUrl}/subscription-cancel`,
      client_reference_id: String(user._id),
      metadata: {
        userId: String(user._id),
        planType,
        userEmail: user.email,
      },
      subscription_data: {
        metadata: {
          userId: String(user._id),
          planType,
          userEmail: user.email,
        },
      },
    });

    res.json({ success: true, url: session.url, sessionId: session.id });
  } catch (error) {
    console.error("[createSubscriptionCheckoutSession]", error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/subscriptions/verify-session/:sessionId
 * Allows the success page to immediately verify and confirm subscription activation
 */
export const verifySubscriptionSession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!sessionId) {
      return res.status(400).json({ success: false, error: "Missing sessionId" });
    }

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["subscription", "customer"],
    });

    if (!session) {
      return res.status(404).json({ success: false, error: "Session not found." });
    }

    const userId = session.metadata?.userId || session.client_reference_id;
    const planType = session.metadata?.planType || "monthly";

    if (session.payment_status === "paid" || session.status === "complete") {
      const stripeSub = session.subscription;
      const stripeCustomerId =
        typeof session.customer === "string" ? session.customer : session.customer?.id;

      if (stripeSub && userId) {
        const periodStart = new Date(stripeSub.current_period_start * 1000);
        const periodEnd = new Date(stripeSub.current_period_end * 1000);
        const config = PLAN_CONFIG[planType] || PLAN_CONFIG.monthly;

        const sub = await Subscription.findOneAndUpdate(
          {
            $or: [
              { stripeSubscriptionId: stripeSub.id },
              { userId, status: "active" },
            ],
          },
          {
            userId,
            stripeCustomerId,
            stripeSubscriptionId: stripeSub.id,
            stripePriceId: stripeSub.items?.data[0]?.price?.id || null,
            planType,
            plan: planType,
            amount: config.price,
            price: config.price,
            currency: session.currency || "usd",
            discountPercentage: config.discountPercent,
            discountPercent: config.discountPercent,
            status: stripeSub.status === "active" ? "active" : stripeSub.status,
            startDate: periodStart,
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
            expiryDate: periodEnd,
            cancelAtPeriodEnd: stripeSub.cancel_at_period_end || false,
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        return res.json({
          success: true,
          status: "active",
          subscription: sub,
        });
      }
    }

    res.json({
      success: true,
      status: session.status,
      paymentStatus: session.payment_status,
    });
  } catch (error) {
    console.error("[verifySubscriptionSession]", error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/subscriptions/my
 * Fetches logged-in customer's active subscription, auto-syncing with Stripe if available
 */
export const getMySubscription = async (req, res) => {
  try {
    const userPayload = extractUser(req);
    if (!userPayload?.id) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }

    let subscription = await Subscription.findOne({
      userId: userPayload.id,
      status: { $in: ["active", "past_due"] },
    }).sort({ createdAt: -1 });

    if (subscription) {
      const now = new Date();
      // If currentPeriodEnd has passed, update status to expired
      if (subscription.currentPeriodEnd && subscription.currentPeriodEnd <= now) {
        subscription.status = "expired";
        await subscription.save();
        subscription = null;
      }
    }

    res.json({ success: true, subscription: subscription || null });
  } catch (error) {
    console.error("[getMySubscription]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/subscriptions/cancel
 * Cancels active subscription at period end (via Stripe API)
 */
export const cancelSubscription = async (req, res) => {
  try {
    const userPayload = extractUser(req);
    if (!userPayload?.id) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }

    const subscription = await Subscription.findOne({
      userId: userPayload.id,
      status: "active",
    });

    if (!subscription) {
      return res.status(404).json({ success: false, error: "No active subscription found." });
    }

    if (subscription.stripeSubscriptionId) {
      try {
        const stripe = getStripe();
        await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
          cancel_at_period_end: true,
        });
      } catch (stripeErr) {
        console.warn("[cancelSubscription] Stripe API error:", stripeErr.message);
      }
    }

    subscription.cancelAtPeriodEnd = true;
    await subscription.save();

    res.json({
      success: true,
      message: "Subscription will cancel at the end of the current billing cycle.",
      subscription,
    });
  } catch (error) {
    console.error("[cancelSubscription]", error);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/subscriptions/active-discount
 * Fast, lightweight check for checkout discount calculation
 */
export const getActiveDiscount = async (req, res) => {
  try {
    const userPayload = extractUser(req);
    if (!userPayload?.id) {
      return res.json({ success: true, discountPercent: 0, plan: null });
    }

    const now = new Date();
    const activeSub = await Subscription.findOne({
      userId: userPayload.id,
      status: "active",
      currentPeriodEnd: { $gt: now },
    });

    if (activeSub) {
      return res.json({
        success: true,
        discountPercent: activeSub.discountPercentage || activeSub.discountPercent || 0,
        plan: activeSub.planType || activeSub.plan,
      });
    }

    res.json({ success: true, discountPercent: 0, plan: null });
  } catch (error) {
    console.error("[getActiveDiscount]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/subscriptions/all
 * Admin: returns all subscriptions with customer details
 */
export const getAllSubscriptions = async (req, res) => {
  try {
    const subscriptions = await Subscription.find({})
      .populate("userId", "full_name email")
      .sort({ createdAt: -1 });

    res.json({ success: true, subscriptions });
  } catch (error) {
    console.error("[getAllSubscriptions]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/subscriptions/stats
 * Admin: KPI metrics for subscribers, revenue and customer discounts
 */
export const getSubscriptionStats = async (req, res) => {
  try {
    const now = new Date();

    const [
      totalSubscribers,
      activeMonthly,
      activeYearly,
      expiredCount,
      revenueAgg,
      discountAgg,
    ] = await Promise.all([
      Subscription.countDocuments({ status: "active", currentPeriodEnd: { $gt: now } }),
      Subscription.countDocuments({
        status: "active",
        $or: [{ planType: "monthly" }, { plan: "monthly" }],
        currentPeriodEnd: { $gt: now },
      }),
      Subscription.countDocuments({
        status: "active",
        $or: [{ planType: "yearly" }, { plan: "yearly" }],
        currentPeriodEnd: { $gt: now },
      }),
      Subscription.countDocuments({
        $or: [{ status: "expired" }, { status: "cancelled" }],
      }),
      Subscription.aggregate([
        { $match: { status: "active" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
      Order.aggregate([
        { $match: { subscriptionDiscount: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: "$subscriptionDiscount" } } },
      ]),
    ]);

    res.json({
      success: true,
      stats: {
        totalSubscribers,
        activeMonthly,
        activeYearly,
        expiredCount,
        totalRevenue: revenueAgg[0]?.total || 0,
        totalDiscountsGiven: discountAgg[0]?.total || 0,
      },
    });
  } catch (error) {
    console.error("[getSubscriptionStats]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

// ── Webhook Handler for Subscriptions ───────────────────────────────────────

/**
 * Handles subscription-specific Stripe webhook events idempotently
 */
export async function handleSubscriptionWebhookEvent(event) {
  // Idempotency check via ProcessedEvent model
  const existingEvent = await ProcessedEvent.findOne({ eventId: event.id });
  if (existingEvent) {
    console.log(`[SubscriptionWebhook] Event ${event.id} already processed. Skipping.`);
    return;
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode === "subscription") {
          const userId = session.metadata?.userId || session.client_reference_id;
          const planType = session.metadata?.planType || "monthly";
          const stripeSubscriptionId = session.subscription;
          const stripeCustomerId = session.customer;

          if (userId && stripeSubscriptionId) {
            const stripe = getStripe();
            const stripeSub = await stripe.subscriptions.retrieve(stripeSubscriptionId);
            const periodStart = new Date(stripeSub.current_period_start * 1000);
            const periodEnd = new Date(stripeSub.current_period_end * 1000);
            const config = PLAN_CONFIG[planType] || PLAN_CONFIG.monthly;

            await Subscription.findOneAndUpdate(
              {
                $or: [
                  { stripeSubscriptionId },
                  { userId, status: "active" },
                ],
              },
              {
                userId,
                stripeCustomerId,
                stripeSubscriptionId,
                stripePriceId: stripeSub.items?.data[0]?.price?.id || null,
                planType,
                plan: planType,
                amount: config.price,
                price: config.price,
                currency: session.currency || "usd",
                discountPercentage: config.discountPercent,
                discountPercent: config.discountPercent,
                status: "active",
                startDate: periodStart,
                currentPeriodStart: periodStart,
                currentPeriodEnd: periodEnd,
                expiryDate: periodEnd,
                cancelAtPeriodEnd: stripeSub.cancel_at_period_end || false,
              },
              { upsert: true, new: true, setDefaultsOnInsert: true }
            );

            console.log(`[SubscriptionWebhook] ✅ Subscription activated for user ${userId} (${planType})`);
          }
        }
        break;
      }

      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const stripeSub = event.data.object;
        const stripeSubscriptionId = stripeSub.id;
        const stripeCustomerId = stripeSub.customer;
        const userId = stripeSub.metadata?.userId;
        const planType = stripeSub.metadata?.planType || "monthly";
        const config = PLAN_CONFIG[planType] || PLAN_CONFIG.monthly;

        const periodStart = new Date(stripeSub.current_period_start * 1000);
        const periodEnd = new Date(stripeSub.current_period_end * 1000);

        let mappedStatus = "active";
        if (stripeSub.status === "past_due") mappedStatus = "past_due";
        else if (stripeSub.status === "canceled") mappedStatus = "cancelled";
        else if (stripeSub.status === "unpaid") mappedStatus = "expired";
        else if (stripeSub.status !== "active") mappedStatus = stripeSub.status;

        const query = stripeSubscriptionId
          ? { stripeSubscriptionId }
          : userId
          ? { userId }
          : { stripeCustomerId };

        await Subscription.findOneAndUpdate(
          query,
          {
            stripeCustomerId,
            stripeSubscriptionId,
            stripePriceId: stripeSub.items?.data[0]?.price?.id || null,
            planType,
            plan: planType,
            amount: config.price,
            price: config.price,
            currency: stripeSub.currency || "usd",
            discountPercentage: config.discountPercent,
            discountPercent: config.discountPercent,
            status: mappedStatus,
            startDate: periodStart,
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
            expiryDate: periodEnd,
            cancelAtPeriodEnd: stripeSub.cancel_at_period_end || false,
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        console.log(`[SubscriptionWebhook] Subscription ${stripeSubscriptionId} status updated: ${mappedStatus}`);
        break;
      }

      case "customer.subscription.deleted": {
        const stripeSub = event.data.object;
        await Subscription.findOneAndUpdate(
          { stripeSubscriptionId: stripeSub.id },
          { status: "cancelled", cancelAtPeriodEnd: false }
        );
        console.log(`[SubscriptionWebhook] Subscription ${stripeSub.id} marked as cancelled.`);
        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object;
        if (invoice.subscription) {
          await Subscription.findOneAndUpdate(
            { stripeSubscriptionId: invoice.subscription },
            { status: "active" }
          );
          console.log(`[SubscriptionWebhook] Invoice paid for subscription ${invoice.subscription}`);
        }
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object;
        if (invoice.subscription) {
          await Subscription.findOneAndUpdate(
            { stripeSubscriptionId: invoice.subscription },
            { status: "past_due" }
          );
          console.warn(`[SubscriptionWebhook] Payment failed for subscription ${invoice.subscription} (marked past_due)`);
        }
        break;
      }

      default:
        break;
    }

    await ProcessedEvent.create({ eventId: event.id, type: event.type });
  } catch (err) {
    console.error("[SubscriptionWebhook] Error processing event:", err);
  }
}
