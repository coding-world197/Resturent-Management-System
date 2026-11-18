/**
 * One-time script: Fix all orders stuck as "pending" where Stripe actually succeeded.
 * Run from backend/ directory: node fixStuckOrders.js
 */
import "dotenv/config";
import dns from "dns";
import mongoose from "mongoose";
import Stripe from "stripe";

dns.setServers(["8.8.8.8", "1.1.1.1"]);

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// Inline Order model reference
const orderSchema = new mongoose.Schema({}, { strict: false });
const Order = mongoose.models.Order || mongoose.model("Order", orderSchema, "orders");

async function fixStuckOrders() {
  console.log("Connecting to MongoDB...");
  await mongoose.connect(process.env.MONGO_URI);
  console.log("Connected.\n");

  // Find all orders with pending payment that have a Stripe PI ID
  const pendingOrders = await Order.find({
    paymentStatus: { $in: ["pending", null, undefined] },
    stripePaymentIntentId: { $exists: true, $ne: null, $ne: "" },
  });

  console.log(`Found ${pendingOrders.length} pending order(s) with Stripe PI IDs.\n`);

  let fixed = 0;
  let skipped = 0;

  for (const order of pendingOrders) {
    const piId = order.stripePaymentIntentId;
    try {
      const pi = await stripe.paymentIntents.retrieve(piId);
      console.log(`Order ${order.id} | PI ${piId} | Stripe status: ${pi.status}`);

      if (pi.status === "succeeded") {
        order.paymentStatus = "paid";
        order.paidAt = order.paidAt || new Date(pi.created * 1000);
        order.paymentMethod = "stripe";
        order.payment_method = "stripe";
        if (!order.status || order.status === "Pending") {
          order.status = "Preparing";
        }
        await order.save();
        console.log(`  ✅ Fixed! Order ${order.id} → paymentStatus: 'paid', status: 'Preparing'\n`);
        fixed++;
      } else {
        console.log(`  ⏭  Skipped (PI not succeeded: ${pi.status})\n`);
        skipped++;
      }
    } catch (err) {
      console.error(`  ❌ Error checking PI ${piId}:`, err.message, "\n");
      skipped++;
    }
  }

  console.log(`\n=== Done: ${fixed} fixed, ${skipped} skipped ===`);
  await mongoose.disconnect();
}

fixStuckOrders().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});

