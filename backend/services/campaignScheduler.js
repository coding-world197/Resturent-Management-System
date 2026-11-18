/**
 * Campaign Scheduler & Audience Segmentation Engine for Flamebox
 * Handles automated cron polling, user segmentation (100k+), batching (500/batch),
 * test emails, and campaign lifecycle controls (pause/resume/cancel).
 */
import Campaign from "../models/Campaign.js";
import CampaignRecipient from "../models/CampaignRecipient.js";
import User from "../models/User.js";
import Order from "../models/Order.js";
import Subscription from "../models/Subscription.js";
import Unsubscribe from "../models/Unsubscribe.js";
import { addCampaignBatchJob } from "./queueService.js";
import { sendEmail, escapeHtml } from "./emailProvider.js";

const SCHEDULER_INTERVAL_MS = 30_000; // Check every 30 seconds
let schedulerTimer = null;

/**
 * Resolve target audience emails based on campaign segment criteria
 * @param {string} targetAudience
 * @returns {Promise<Array<{ email: string, name: string, userId?: any }>>}
 */
export async function resolveTargetAudience(targetAudience) {
  // 1. Get unsubscribed email set
  const unsubscribedDocs = await Unsubscribe.find({}).select("email").lean();
  const unsubscribedSet = new Set(unsubscribedDocs.map((u) => u.email.toLowerCase().trim()));

  let userQuery = {};

  if (targetAudience === "active_users") {
    userQuery = { is_active: { $ne: false }, isVerified: true };
  } else if (targetAudience === "ordered_last_30_days") {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const recentOrders = await Order.find({ createdAt: { $gte: thirtyDaysAgo } })
      .select("customer.email")
      .lean();
    const emails = [...new Set(recentOrders.map((o) => o.customer?.email?.toLowerCase()?.trim()).filter(Boolean))];
    userQuery = { email: { $in: emails } };
  } else if (targetAudience === "ordered_last_90_days") {
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const recentOrders = await Order.find({ createdAt: { $gte: ninetyDaysAgo } })
      .select("customer.email")
      .lean();
    const emails = [...new Set(recentOrders.map((o) => o.customer?.email?.toLowerCase()?.trim()).filter(Boolean))];
    userQuery = { email: { $in: emails } };
  } else if (targetAudience === "subscribers") {
    const activeSubs = await Subscription.find({
      status: "active",
      expiryDate: { $gt: new Date() },
    }).select("userId").lean();
    const userIds = activeSubs.map((s) => s.userId).filter(Boolean);
    userQuery = { _id: { $in: userIds } };
  } else {
    // "all" - all verified users (or all users if verification not strict)
    userQuery = {};
  }

  // Fetch users with minimal projection for memory efficiency
  const users = await User.find(userQuery).select("email full_name _id").lean();

  const recipientMap = new Map();

  for (const user of users) {
    const cleanEmail = (user.email || "").toLowerCase().trim();
    if (!cleanEmail || unsubscribedSet.has(cleanEmail)) continue;

    if (!recipientMap.has(cleanEmail)) {
      recipientMap.set(cleanEmail, {
        email: cleanEmail,
        name: user.full_name || "Valued Customer",
        userId: user._id,
      });
    }
  }

  // Also include past guest order customers if target is "all"
  if (targetAudience === "all") {
    const pastOrders = await Order.find({}).select("customer.email customer.name").lean();
    for (const order of pastOrders) {
      const cleanEmail = (order.customer?.email || "").toLowerCase().trim();
      if (!cleanEmail || unsubscribedSet.has(cleanEmail)) continue;

      if (!recipientMap.has(cleanEmail)) {
        recipientMap.set(cleanEmail, {
          email: cleanEmail,
          name: order.customer?.name || "Valued Customer",
          userId: null,
        });
      }
    }
  }

  return Array.from(recipientMap.values());
}

/**
 * Launch a campaign: segments audience, creates batch records, enqueues worker jobs
 * @param {string} campaignId
 */
export async function launchCampaign(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) {
    throw new Error(`Campaign ${campaignId} not found.`);
  }

  if (campaign.status === "sending" || campaign.status === "completed") {
    console.log(`[CampaignScheduler] Campaign "${campaign.title}" is already ${campaign.status}.`);
    return campaign;
  }

  console.log(`[CampaignScheduler] 🚀 Launching campaign "${campaign.title}" (Audience: ${campaign.targetAudience})`);

  // 1. Resolve audience
  const audience = await resolveTargetAudience(campaign.targetAudience);
  const totalAudience = audience.length;

  console.log(`[CampaignScheduler] Found ${totalAudience} eligible recipients after unsubscribe filtering.`);

  if (totalAudience === 0) {
    campaign.status = "completed";
    campaign.stats.totalRecipients = 0;
    await campaign.save();
    return campaign;
  }

  const batchSize = campaign.batchSize || 500;
  const totalBatches = Math.ceil(totalAudience / batchSize);

  // 2. Prepare recipient bulk documents
  const bulkOps = audience.map((recipient, index) => {
    const batchNumber = Math.floor(index / batchSize);
    return {
      updateOne: {
        filter: { campaignId: campaign._id, email: recipient.email },
        update: {
          $setOnInsert: {
            campaignId: campaign._id,
            userId: recipient.userId,
            email: recipient.email,
            name: recipient.name,
            batchNumber,
            status: "queued",
          },
        },
        upsert: true,
      },
    };
  });

  // Execute in chunks to respect MongoDB bulk limits
  const BULK_CHUNK_SIZE = 1000;
  for (let i = 0; i < bulkOps.length; i += BULK_CHUNK_SIZE) {
    const chunk = bulkOps.slice(i, i + BULK_CHUNK_SIZE);
    await CampaignRecipient.bulkWrite(chunk, { ordered: false });
  }

  // 3. Update campaign state to "sending"
  campaign.status = "sending";
  campaign.startedAt = new Date();
  campaign.stats.totalRecipients = totalAudience;
  campaign.stats.queuedCount = totalAudience;
  await campaign.save();

  // 4. Enqueue all batch jobs into the queue
  for (let b = 0; b < totalBatches; b++) {
    await addCampaignBatchJob({
      campaignId: String(campaign._id),
      batchNumber: b,
    });
  }

  console.log(`[CampaignScheduler] Enqueued ${totalBatches} batches for Campaign "${campaign.title}".`);
  return campaign;
}

/**
 * Poll database for due scheduled campaigns
 */
async function checkScheduledCampaigns() {
  try {
    const now = new Date();
    const dueCampaigns = await Campaign.find({
      status: "scheduled",
      scheduledAt: { $lte: now },
    });

    for (const campaign of dueCampaigns) {
      console.log(`[CampaignScheduler] Found due scheduled campaign: "${campaign.title}". Launching...`);
      await launchCampaign(campaign._id).catch((err) => {
        console.error(`[CampaignScheduler] Failed to launch campaign ${campaign._id}:`, err.message);
      });
    }
  } catch (err) {
    console.error("[CampaignScheduler] Error in checkScheduledCampaigns:", err.message);
  }
}

/**
 * Start recurring background scheduler
 */
export function startCampaignScheduler() {
  if (schedulerTimer) return;
  console.log("[CampaignScheduler] ⏰ Campaign Scheduler active (polling every 30s).");
  schedulerTimer = setInterval(checkScheduledCampaigns, SCHEDULER_INTERVAL_MS);
  // Also run immediate check
  checkScheduledCampaigns();
}

/**
 * Send test preview email to admin
 * @param {string} campaignId
 * @param {string} testEmail
 */
export async function sendTestCampaignEmail(campaignId, testEmail) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) {
    throw new Error("Campaign not found");
  }

  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
  const dummyToken = "test_preview_token";
  const unsubscribeUrl = `${frontendUrl}/unsubscribe?email=${encodeURIComponent(testEmail)}&token=${dummyToken}`;

  let previewHtml = campaign.emailContent
    .replace(/{{name}}/g, "Test Admin")
    .replace(/{{promoCode}}/g, escapeHtml(campaign.promoCode || "MEGA11"))
    .replace(/{{discountValue}}/g, escapeHtml(String(campaign.discountValue || 15)))
    .replace(/{{unsubscribeUrl}}/g, unsubscribeUrl);

  const testSubject = `[TEST PREVIEW] ${campaign.emailSubject}`;

  await sendEmail({
    to: testEmail,
    subject: testSubject,
    htmlContent: previewHtml,
  });

  return { success: true, message: `Test email sent to ${testEmail}` };
}

/**
 * Pause sending a campaign
 */
export async function pauseCampaign(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) throw new Error("Campaign not found");
  if (campaign.status !== "sending") {
    throw new Error(`Cannot pause campaign with status "${campaign.status}"`);
  }
  campaign.status = "paused";
  await campaign.save();
  return campaign;
}

/**
 * Resume paused campaign
 */
export async function resumeCampaign(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) throw new Error("Campaign not found");
  if (campaign.status !== "paused") {
    throw new Error(`Cannot resume campaign with status "${campaign.status}"`);
  }
  campaign.status = "sending";
  await campaign.save();

  // Re-enqueue any batches that still have queued recipients
  const pendingBatches = await CampaignRecipient.distinct("batchNumber", {
    campaignId: campaign._id,
    status: "queued",
  });

  for (const b of pendingBatches) {
    await addCampaignBatchJob({
      campaignId: String(campaign._id),
      batchNumber: b,
    });
  }

  return campaign;
}

/**
 * Cancel a campaign
 */
export async function cancelCampaign(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) throw new Error("Campaign not found");
  campaign.status = "cancelled";
  await campaign.save();
  return campaign;
}
