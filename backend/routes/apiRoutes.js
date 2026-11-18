import express from "express";
import rateLimit from "express-rate-limit";
import {
  loginAdmin,
  checkAuth,
  registerUser,
  verifyEmail,
  resendOtp,
  forgotPassword,
  resetPassword,
} from "../controllers/authController.js";
import {
  getMenuItems,
  upsertMenuItem,
  deleteMenuItem,
} from "../controllers/menuController.js";
import {
  createOrder,
  getOrders,
  updateOrderStatus,
} from "../controllers/orderController.js";
import {
  getUsers,
  updateUserRole,
  getProfile,
  updateProfile,
} from "../controllers/userController.js";
import {
  getPaymentConfig,
  createPaymentIntent,
  getPaymentStatus,
  confirmClientPayment,
} from "../controllers/paymentController.js";
import {
  createSubscriptionCheckoutSession,
  verifySubscriptionSession,
  getMySubscription,
  cancelSubscription,
  getAllSubscriptions,
  getSubscriptionStats,
  getActiveDiscount,
} from "../controllers/subscriptionController.js";
import {
  getInvoiceByOrderId,
  downloadInvoicePdf,
  resendInvoiceEmail,
  getInvoices,
} from "../controllers/invoiceController.js";
import {
  createCampaign,
  getCampaigns,
  getCampaignById,
  updateCampaign,
  deleteCampaign,
  triggerCampaign,
  sendTestEmailEndpoint,
  pauseCampaignEndpoint,
  resumeCampaignEndpoint,
  cancelCampaignEndpoint,
  validatePromoCode,
  handleUnsubscribe,
} from "../controllers/campaignController.js";

const router = express.Router();

// ── Rate limiters ──────────────────────────────────────────────────────────
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many requests, please try again later." },
});

const otpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many OTP requests, please try again later." },
});

const promoLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many promo validations, please try again later." },
});

// ── Auth Routes ────────────────────────────────────────────────────────────
router.post("/auth/login", authLimiter, loginAdmin);
router.post("/auth/signup", authLimiter, registerUser);
router.get("/auth/check", checkAuth);
router.post("/auth/verify-email", authLimiter, verifyEmail);
router.post("/auth/resend-otp", otpLimiter, resendOtp);
router.post("/auth/forgot-password", otpLimiter, forgotPassword);
router.post("/auth/reset-password", authLimiter, resetPassword);

// ── Menu Routes ────────────────────────────────────────────────────────────
router.get("/menu", getMenuItems);
router.post("/menu", upsertMenuItem);
router.delete("/menu/:id", deleteMenuItem);

// ── Order Routes ───────────────────────────────────────────────────────────
router.post("/orders", createOrder);
router.get("/orders", getOrders);
router.put("/orders/:id", updateOrderStatus);

// ── Payment Routes (Stripe) ────────────────────────────────────────────────
router.get("/payments/config", getPaymentConfig);
router.post("/payments/create-payment-intent", createPaymentIntent);
router.post("/payments/confirm-client-payment", confirmClientPayment);
router.get("/payments/order-status/:orderId", getPaymentStatus);

// ── Subscription Routes (Stripe Recurring) ───────────────────────────────
router.post("/subscriptions/create-checkout-session", createSubscriptionCheckoutSession);
router.get("/subscriptions/verify-session/:sessionId", verifySubscriptionSession);
router.get("/subscriptions/my", getMySubscription);
router.post("/subscriptions/cancel", cancelSubscription);
router.get("/subscriptions/all", getAllSubscriptions);
router.get("/subscriptions/stats", getSubscriptionStats);
router.get("/subscriptions/active-discount", getActiveDiscount);

// ── Invoice Routes ─────────────────────────────────────────────────────────
router.get("/invoices", getInvoices);
router.get("/invoices/:orderId", getInvoiceByOrderId);
router.get("/invoices/:orderId/download", downloadInvoicePdf);
router.post("/invoices/:orderId/resend", resendInvoiceEmail);

// ── Campaign & Offer Routes ────────────────────────────────────────────────
router.post("/campaigns/validate-promo", promoLimiter, validatePromoCode);
router.post("/campaigns/unsubscribe", handleUnsubscribe);
router.post("/campaigns", createCampaign);
router.get("/campaigns", getCampaigns);
router.get("/campaigns/:id", getCampaignById);
router.put("/campaigns/:id", updateCampaign);
router.delete("/campaigns/:id", deleteCampaign);
router.post("/campaigns/:id/launch", triggerCampaign);
router.post("/campaigns/:id/send-test", sendTestEmailEndpoint);
router.post("/campaigns/:id/pause", pauseCampaignEndpoint);
router.post("/campaigns/:id/resume", resumeCampaignEndpoint);
router.post("/campaigns/:id/cancel", cancelCampaignEndpoint);

// ── User Routes ────────────────────────────────────────────────────────────
router.get("/users", getUsers);
router.put("/users/role", updateUserRole);
router.get("/profile", getProfile);
router.put("/profile", updateProfile);

export default router;
