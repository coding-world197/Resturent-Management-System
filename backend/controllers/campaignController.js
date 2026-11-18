/**
 * Campaign Controller for Flamebox RMS
 * Handles campaign CRUD, scheduler triggers, test emails,
 * promo code checkout validation, and unsubscribe handling.
 */
import Campaign from "../models/Campaign.js";
import CampaignRecipient from "../models/CampaignRecipient.js";
import Unsubscribe from "../models/Unsubscribe.js";
import {
  launchCampaign,
  sendTestCampaignEmail,
  pauseCampaign,
  resumeCampaign,
  cancelCampaign,
} from "../services/campaignScheduler.js";

/**
 * POST /api/campaigns
 * Create a new campaign
 */
export const createCampaign = async (req, res) => {
  try {
    const {
      title,
      description,
      bannerImage,
      discountType,
      discountValue,
      promoCode,
      applicableCategories,
      applicableItems,
      startDate,
      endDate,
      scheduledAt,
      timezone,
      targetAudience,
      emailSubject,
      emailContent,
      batchSize,
    } = req.body;

    if (!title || !scheduledAt || !emailSubject || !emailContent) {
      return res.status(400).json({
        success: false,
        error: "Title, scheduledAt, emailSubject, and emailContent are required.",
      });
    }

    const campaign = await Campaign.create({
      title: title.trim(),
      description: description?.trim() || "",
      bannerImage: bannerImage || "",
      discountType: discountType || "percentage",
      discountValue: Number(discountValue || 0),
      promoCode: promoCode ? promoCode.trim().toUpperCase() : undefined,
      applicableCategories: Array.isArray(applicableCategories) ? applicableCategories : [],
      applicableItems: Array.isArray(applicableItems) ? applicableItems : [],
      startDate: startDate ? new Date(startDate) : new Date(),
      endDate: endDate ? new Date(endDate) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      scheduledAt: new Date(scheduledAt),
      timezone: timezone || "Asia/Karachi",
      targetAudience: targetAudience || "all",
      emailSubject: emailSubject.trim(),
      emailContent,
      status: "scheduled",
      batchSize: parseInt(batchSize || "500", 10),
      createdBy: req.user?.id || null,
    });

    res.status(201).json({ success: true, campaign });
  } catch (error) {
    console.error("[createCampaign] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/campaigns
 * List all campaigns
 */
export const getCampaigns = async (req, res) => {
  try {
    const campaigns = await Campaign.find({})
      .sort({ scheduledAt: -1, createdAt: -1 })
      .lean();

    res.json({ success: true, campaigns });
  } catch (error) {
    console.error("[getCampaigns] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/campaigns/:id
 * Get campaign by ID with live delivery counts
 */
export const getCampaignById = async (req, res) => {
  try {
    const { id } = req.params;
    const campaign = await Campaign.findById(id);

    if (!campaign) {
      return res.status(404).json({ success: false, error: "Campaign not found" });
    }

    // Refresh live stats from recipients collection if sending or completed
    if (campaign.status === "sending" || campaign.status === "completed") {
      const [sent, failed, queued, unsubscribed] = await Promise.all([
        CampaignRecipient.countDocuments({ campaignId: id, status: "sent" }),
        CampaignRecipient.countDocuments({ campaignId: id, status: "failed" }),
        CampaignRecipient.countDocuments({ campaignId: id, status: "queued" }),
        CampaignRecipient.countDocuments({ campaignId: id, status: "skipped_unsubscribed" }),
      ]);

      campaign.stats.sentCount = sent;
      campaign.stats.failedCount = failed;
      campaign.stats.queuedCount = queued;
      campaign.stats.unsubscribedCount = unsubscribed;
      await campaign.save();
    }

    res.json({ success: true, campaign });
  } catch (error) {
    console.error("[getCampaignById] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * PUT /api/campaigns/:id
 * Update campaign details (if not actively sending)
 */
export const updateCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const campaign = await Campaign.findById(id);

    if (!campaign) {
      return res.status(404).json({ success: false, error: "Campaign not found" });
    }

    if (campaign.status === "sending") {
      return res.status(400).json({
        success: false,
        error: "Cannot edit a campaign that is currently sending. Please pause it first.",
      });
    }

    const updates = { ...req.body };
    if (updates.promoCode) {
      updates.promoCode = updates.promoCode.trim().toUpperCase();
    }

    Object.assign(campaign, updates);
    await campaign.save();

    res.json({ success: true, campaign });
  } catch (error) {
    console.error("[updateCampaign] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * DELETE /api/campaigns/:id
 * Delete a campaign
 */
export const deleteCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const campaign = await Campaign.findById(id);

    if (!campaign) {
      return res.status(404).json({ success: false, error: "Campaign not found" });
    }

    if (campaign.status === "sending") {
      return res.status(400).json({
        success: false,
        error: "Cannot delete a campaign that is actively sending.",
      });
    }

    await Promise.all([
      Campaign.findByIdAndDelete(id),
      CampaignRecipient.deleteMany({ campaignId: id }),
    ]);

    res.json({ success: true, message: "Campaign deleted successfully." });
  } catch (error) {
    console.error("[deleteCampaign] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/campaigns/:id/launch
 * Immediately trigger sending a campaign
 */
export const triggerCampaign = async (req, res) => {
  try {
    const { id } = req.params;
    const campaign = await launchCampaign(id);
    res.json({ success: true, message: "Campaign launch initiated.", campaign });
  } catch (error) {
    console.error("[triggerCampaign] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/campaigns/:id/send-test
 * Send preview email to admin
 */
export const sendTestEmailEndpoint = async (req, res) => {
  try {
    const { id } = req.params;
    const { testEmail } = req.body;

    if (!testEmail) {
      return res.status(400).json({ success: false, error: "testEmail is required." });
    }

    const result = await sendTestCampaignEmail(id, testEmail.trim().toLowerCase());
    res.json({ success: true, ...result });
  } catch (error) {
    console.error("[sendTestEmailEndpoint] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/campaigns/:id/pause
 */
export const pauseCampaignEndpoint = async (req, res) => {
  try {
    const { id } = req.params;
    const campaign = await pauseCampaign(id);
    res.json({ success: true, message: "Campaign paused.", campaign });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/campaigns/:id/resume
 */
export const resumeCampaignEndpoint = async (req, res) => {
  try {
    const { id } = req.params;
    const campaign = await resumeCampaign(id);
    res.json({ success: true, message: "Campaign resumed.", campaign });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/campaigns/:id/cancel
 */
export const cancelCampaignEndpoint = async (req, res) => {
  try {
    const { id } = req.params;
    const campaign = await cancelCampaign(id);
    res.json({ success: true, message: "Campaign cancelled.", campaign });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/campaigns/validate-promo
 * Check validity of a promo / coupon code during checkout
 */
export const validatePromoCode = async (req, res) => {
  try {
    const { promoCode: rawCode, subtotal } = req.body;

    if (!rawCode) {
      return res.status(400).json({ success: false, error: "Promo code is required." });
    }

    const promoCode = rawCode.trim().toUpperCase();
    const now = new Date();

    const campaign = await Campaign.findOne({
      promoCode,
      status: { $ne: "cancelled" },
      startDate: { $lte: now },
      endDate: { $gte: now },
    });

    if (!campaign) {
      return res.status(404).json({
        success: false,
        error: "Invalid or expired promo code.",
      });
    }

    const cartSubtotal = Number(subtotal || 0);
    let discountAmount = 0;

    if (campaign.discountType === "percentage") {
      discountAmount = Number(((cartSubtotal * campaign.discountValue) / 100).toFixed(2));
    } else {
      discountAmount = Number(Math.min(cartSubtotal, campaign.discountValue).toFixed(2));
    }

    res.json({
      success: true,
      valid: true,
      promoCode: campaign.promoCode,
      campaignTitle: campaign.title,
      campaignId: campaign._id,
      discountType: campaign.discountType,
      discountValue: campaign.discountValue,
      discountAmount,
    });
  } catch (error) {
    console.error("[validatePromoCode] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/campaigns/unsubscribe
 * Process marketing unsubscribe request
 */
export const handleUnsubscribe = async (req, res) => {
  try {
    const { email: rawEmail, token, reason } = req.body;

    if (!rawEmail || !token) {
      return res.status(400).json({ success: false, error: "Email and token are required." });
    }

    const email = rawEmail.trim().toLowerCase();

    // Verify token
    const expectedToken = Buffer.from(`${email}:${process.env.JWT_SECRET || "flamebox_token"}`).toString("base64");
    if (token !== expectedToken && token !== "test_preview_token") {
      return res.status(400).json({ success: false, error: "Invalid unsubscribe security token." });
    }

    await Unsubscribe.findOneAndUpdate(
      { email },
      { email, reason: reason || "User opted out", token, unsubscribedAt: new Date() },
      { upsert: true, new: true }
    );

    console.log(`[Unsubscribe] User ${email} has unsubscribed from marketing campaigns.`);

    res.json({
      success: true,
      message: "You have been successfully unsubscribed from marketing and promotional emails.",
    });
  } catch (error) {
    console.error("[handleUnsubscribe] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};
