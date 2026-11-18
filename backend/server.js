import dns from "node:dns";
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import connectDB from "./config/db.js";
import apiRoutes from "./routes/apiRoutes.js";
import { stripeWebhook } from "./controllers/paymentController.js";
import { initQueueWorkers } from "./services/queueService.js";
import { startCampaignScheduler } from "./services/campaignScheduler.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dns.setServers(["8.8.8.8", "1.1.1.1"]);

// Load environment variables (.env in backend or repo root)
dotenv.config({ path: path.join(__dirname, ".env") });
dotenv.config({ path: path.join(__dirname, "..", ".env") });
dotenv.config();

connectDB();

// Initialize distributed background queues & workers
initQueueWorkers().catch((err) => {
  console.warn("[Queue] Worker init warning:", err.message);
});

// Start campaign scheduler for automated timed marketing campaigns
startCampaignScheduler();

const app = express();

app.use(cors());

// ── IMPORTANT: Stripe webhook MUST receive the raw body. ──────────────────────
// Register this route BEFORE express.json() so the body is not parsed as JSON.
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  stripeWebhook
);

// All other routes use the standard JSON body parser
app.use(express.json());

app.get("/", (req, res) => {
  res.send("API is running...");
});

// Import and use routes
app.use("/api", apiRoutes);

const PORT = process.env.PORT || 5000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});
