/**
 * Distributed Background Queue & Worker Service for Flamebox
 * Powered by BullMQ + Redis with automatic in-process fallback
 */
import { Queue, Worker } from "bullmq";
import Redis from "ioredis";
import EmailLog from "../models/EmailLog.js";
import Campaign from "../models/Campaign.js";
import CampaignRecipient from "../models/CampaignRecipient.js";
import Unsubscribe from "../models/Unsubscribe.js";
import { processInvoiceEmailJob } from "./invoiceService.js";
import { sendEmail, escapeHtml } from "./emailProvider.js";

const INVOICE_QUEUE_NAME = "invoice-emails";
const CAMPAIGN_QUEUE_NAME = "campaign-batches";

let redisClient = null;
let invoiceQueue = null;
let campaignQueue = null;
let invoiceWorker = null;
let campaignWorker = null;
let isRedisAvailable = false;

// Initialize Redis connection
function getRedisConnection() {
  if (redisClient) return redisClient;

  const redisHost = process.env.REDIS_HOST || "127.0.0.1";
  const redisPort = parseInt(process.env.REDIS_PORT || "6379", 10);
  const redisPassword = process.env.REDIS_PASSWORD || undefined;
  const redisUrl = process.env.REDIS_URL;

  const options = redisUrl
    ? redisUrl
    : {
        host: redisHost,
        port: redisPort,
        password: redisPassword,
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
        retryStrategy(times) {
          if (times > 3) {
            // Stop spamming if Redis server isn't up
            return null;
          }
          return Math.min(times * 1000, 3000);
        },
      };

  redisClient = new Redis(options);

  redisClient.on("connect", () => {
    isRedisAvailable = true;
    console.log(`[Queue] ✅ Redis connected successfully at ${redisHost}:${redisPort}`);
  });

  redisClient.on("error", (err) => {
    if (isRedisAvailable) {
      console.warn(`[Queue] Redis connection lost: ${err.message}. Using fallback worker.`);
    }
    isRedisAvailable = false;
  });

  return redisClient;
}

/**
 * Initialize Queues and Workers
 */
export async function initQueueWorkers() {
  try {
    const connection = getRedisConnection();

    // Check if redis responds
    await connection.ping().then(
      () => {
        isRedisAvailable = true;
      },
      () => {
        isRedisAvailable = false;
      }
    );

    if (isRedisAvailable) {
      console.log("[Queue] Initializing BullMQ queues and distributed workers...");

      // ── 1. Invoice Queue & Worker ─────────────────────────────────────────
      invoiceQueue = new Queue(INVOICE_QUEUE_NAME, {
        connection,
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 3000,
          },
          removeOnComplete: true,
          removeOnFail: false,
        },
      });

      invoiceWorker = new Worker(
        INVOICE_QUEUE_NAME,
        async (job) => {
          const { orderId, isResend } = job.data;
          console.log(`[QueueWorker] Processing invoice email for Order ${orderId} (Attempt: ${job.attemptsMade + 1})`);
          await processInvoiceEmailJob(orderId, { isResend });
        },
        {
          connection,
          concurrency: parseInt(process.env.QUEUE_CONCURRENCY || "5", 10),
        }
      );

      invoiceWorker.on("failed", async (job, err) => {
        console.error(`[QueueWorker] Invoice job ${job?.id} failed:`, err.message);
        if (job?.data?.orderId) {
          await EmailLog.findOneAndUpdate(
            { orderId: job.data.orderId, emailType: "transactional_invoice" },
            {
              status: "failed",
              lastError: err.message,
              attempts: job.attemptsMade,
            }
          ).catch(() => {});
        }
      });

      // ── 2. Campaign Batch Queue & Worker ──────────────────────────────────
      campaignQueue = new Queue(CAMPAIGN_QUEUE_NAME, {
        connection,
        defaultJobOptions: {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 5000,
          },
          removeOnComplete: true,
          removeOnFail: false,
        },
      });

      campaignWorker = new Worker(
        CAMPAIGN_QUEUE_NAME,
        async (job) => {
          const { campaignId, batchNumber } = job.data;
          await processCampaignBatchJob(campaignId, batchNumber);
        },
        {
          connection,
          concurrency: parseInt(process.env.QUEUE_CAMPAIGN_CONCURRENCY || "3", 10),
          limiter: {
            max: parseInt(process.env.EMAIL_RATE_LIMIT_PER_SEC || "25", 10),
            duration: 1000,
          },
        }
      );

      campaignWorker.on("failed", (job, err) => {
        console.error(`[QueueWorker] Campaign batch job ${job?.id} failed:`, err.message);
      });

      console.log("[Queue] ✅ Distributed BullMQ workers are active.");
    } else {
      console.log(
        "[Queue] ℹ️ Redis server is not currently reachable. Operating in automatic in-process fallback mode."
      );
    }
  } catch (err) {
    console.warn(`[Queue] BullMQ init note: ${err.message}. Fallback mode active.`);
    isRedisAvailable = false;
  }
}

/**
 * Enqueue an invoice email
 * @param {{ orderId: string, isResend?: boolean }} data
 */
export async function addInvoiceJob({ orderId, isResend = false }) {
  if (isRedisAvailable && invoiceQueue) {
    await invoiceQueue.add(
      `invoice-${orderId}`,
      { orderId, isResend },
      {
        jobId: isResend ? `invoice-${orderId}-${Date.now()}` : `invoice-${orderId}`,
      }
    );
    console.log(`[Queue] Added invoice job to BullMQ for Order ${orderId}`);
  } else {
    // In-process resilient background worker fallback
    setImmediate(async () => {
      try {
        console.log(`[FallbackQueue] Processing invoice job for Order ${orderId}`);
        await processInvoiceEmailJob(orderId, { isResend });
      } catch (err) {
        console.error(`[FallbackQueue] Failed invoice job for Order ${orderId}:`, err.message);
      }
    });
  }
}

/**
 * Enqueue a campaign batch job
 * @param {{ campaignId: string, batchNumber: number }} data
 */
export async function addCampaignBatchJob({ campaignId, batchNumber }) {
  if (isRedisAvailable && campaignQueue) {
    await campaignQueue.add(
      `campaign-${campaignId}-batch-${batchNumber}`,
      { campaignId, batchNumber },
      {
        jobId: `camp-${campaignId}-b-${batchNumber}`,
      }
    );
    console.log(`[Queue] Added campaign batch ${batchNumber} to BullMQ for Campaign ${campaignId}`);
  } else {
    // In-process resilient fallback
    setImmediate(async () => {
      try {
        await processCampaignBatchJob(campaignId, batchNumber);
      } catch (err) {
        console.error(`[FallbackQueue] Batch ${batchNumber} error:`, err.message);
      }
    });
  }
}

/**
 * Process a single campaign batch (e.g. 500 recipients)
 * Supports resume on restart, pause/cancel checking, and unsubscribe filtering
 */
export async function processCampaignBatchJob(campaignId, batchNumber) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) {
    console.warn(`[CampaignWorker] Campaign ${campaignId} not found. Skipping batch ${batchNumber}.`);
    return;
  }

  // 1. Check if campaign was cancelled or paused mid-flight
  if (campaign.status === "cancelled" || campaign.status === "paused") {
    console.log(`[CampaignWorker] Campaign ${campaignId} is ${campaign.status}. Halting batch ${batchNumber}.`);
    return;
  }

  // 2. Fetch recipients in this batch that are still queued
  const recipients = await CampaignRecipient.find({
    campaignId,
    batchNumber,
    status: "queued",
  });

  if (recipients.length === 0) {
    console.log(`[CampaignWorker] No pending recipients in batch ${batchNumber} for Campaign ${campaignId}.`);
    return;
  }

  console.log(`[CampaignWorker] Dispatching Batch #${batchNumber} (${recipients.length} recipients) for "${campaign.title}"`);

  // Pre-fetch unsubscribed emails to guarantee zero unwanted marketing emails
  const unsubscribedList = await Unsubscribe.find({
    email: { $in: recipients.map((r) => r.email) },
  }).select("email");
  const unsubscribedSet = new Set(unsubscribedList.map((u) => u.email.toLowerCase()));

  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
  let sentInThisBatch = 0;
  let failedInThisBatch = 0;
  let unsubscribedInThisBatch = 0;

  for (const recipient of recipients) {
    // Re-check campaign state periodically
    if (campaign.status === "cancelled" || campaign.status === "paused") {
      break;
    }

    if (unsubscribedSet.has(recipient.email.toLowerCase())) {
      recipient.status = "skipped_unsubscribed";
      await recipient.save();
      unsubscribedInThisBatch++;
      continue;
    }

    // Tokenized unsubscribe link
    const token = Buffer.from(`${recipient.email}:${process.env.JWT_SECRET || "flamebox_token"}`).toString("base64");
    const unsubscribeUrl = `${frontendUrl}/unsubscribe?email=${encodeURIComponent(recipient.email)}&token=${token}`;

    // Personalized template variables
    let personalizedHtml = campaign.emailContent
      .replace(/{{name}}/g, escapeHtml(recipient.name || "Customer"))
      .replace(/{{promoCode}}/g, escapeHtml(campaign.promoCode || ""))
      .replace(/{{discountValue}}/g, escapeHtml(String(campaign.discountValue || 0)))
      .replace(/{{unsubscribeUrl}}/g, unsubscribeUrl);

    // If template doesn't include unsubscribe link, append standard footer
    if (!personalizedHtml.includes(unsubscribeUrl)) {
      personalizedHtml += `
        <div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e7eb;text-align:center;font-size:12px;color:#9ca3af;">
          <p>You received this offer because you are a registered Flamebox customer.</p>
          <p><a href="${unsubscribeUrl}" style="color:#ea580c;text-decoration:underline;">Click here to Unsubscribe</a> from promotional emails.</p>
        </div>
      `;
    }

    try {
      await sendEmail({
        to: recipient.email,
        subject: campaign.emailSubject,
        htmlContent: personalizedHtml,
      });

      recipient.status = "sent";
      recipient.sentAt = new Date();
      await recipient.save();
      sentInThisBatch++;

      // Log email
      await EmailLog.create({
        emailType: "campaign_marketing",
        recipient: recipient.email,
        subject: campaign.emailSubject,
        campaignId: campaign._id,
        status: "sent",
        sentAt: new Date(),
        attempts: 1,
      });
    } catch (err) {
      recipient.status = "failed";
      recipient.error = err.message;
      await recipient.save();
      failedInThisBatch++;

      await EmailLog.create({
        emailType: "campaign_marketing",
        recipient: recipient.email,
        subject: campaign.emailSubject,
        campaignId: campaign._id,
        status: "failed",
        lastError: err.message,
        attempts: 1,
      });
    }
  }

  // Update campaign live statistics atomically
  const updatedCampaign = await Campaign.findByIdAndUpdate(
    campaignId,
    {
      $inc: {
        "stats.sentCount": sentInThisBatch,
        "stats.failedCount": failedInThisBatch,
        "stats.unsubscribedCount": unsubscribedInThisBatch,
      },
    },
    { new: true }
  );

  // Check if all recipients for this campaign have completed
  const remainingQueued = await CampaignRecipient.countDocuments({
    campaignId,
    status: "queued",
  });

  if (remainingQueued === 0 && updatedCampaign && updatedCampaign.status === "sending") {
    updatedCampaign.status = "completed";
    updatedCampaign.completedAt = new Date();
    await updatedCampaign.save();
    console.log(`[CampaignWorker] 🎉 Campaign "${updatedCampaign.title}" has completed all batches!`);
  }
}
