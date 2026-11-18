/**
 * Invoice Service for Flamebox Restaurant
 * Handles sequential invoice numbering, database persistence,
 * PDF generation, and idempotent email dispatch.
 */
import Invoice from "../models/Invoice.js";
import Order from "../models/Order.js";
import EmailLog from "../models/EmailLog.js";
import { generateInvoicePdfBuffer } from "./invoicePdfGenerator.js";
import { sendEmail, escapeHtml } from "./emailProvider.js";
import { addInvoiceJob } from "./queueService.js";

/**
 * Generate a sequential invoice number like INV-2026-000123
 */
async function generateNextInvoiceNumber() {
  const currentYear = new Date().getFullYear();
  const prefix = `INV-${currentYear}-`;

  // Find latest invoice for this year
  const lastInvoice = await Invoice.findOne({
    invoiceNumber: new RegExp(`^${prefix}`),
  })
    .sort({ createdAt: -1 })
    .select("invoiceNumber");

  let nextSequence = 1;
  if (lastInvoice && lastInvoice.invoiceNumber) {
    const parts = lastInvoice.invoiceNumber.split("-");
    const lastNum = parseInt(parts[2], 10);
    if (!isNaN(lastNum)) {
      nextSequence = lastNum + 1;
    }
  }

  return `${prefix}${String(nextSequence).padStart(6, "0")}`;
}

/**
 * Retrieve or create an Invoice document for an Order
 * @param {string} orderId
 * @returns {Promise<Object>}
 */
export async function getOrCreateInvoice(orderId) {
  let invoice = await Invoice.findOne({ orderId });
  if (invoice) {
    return invoice;
  }

  const order = await Order.findOne({ id: orderId });
  if (!order) {
    throw new Error(`Order ${orderId} not found.`);
  }

  const invoiceNumber = await generateNextInvoiceNumber();

  // Normalize customer
  const customer = typeof order.customer === "string"
    ? JSON.parse(order.customer)
    : order.customer || {};

  // Normalize items
  const rawItems = Array.isArray(order.items)
    ? order.items
    : typeof order.items === "string"
    ? JSON.parse(order.items)
    : [];

  const items = rawItems.map((item, idx) => {
    const price = Number(item.price || 0);
    const qty = Number(item.qty || 1);
    return {
      id: String(item.id || idx),
      name: String(item.name || "Item"),
      price,
      qty,
      lineTotal: Number((price * qty).toFixed(2)),
    };
  });

  const subtotal = Number(order.subtotal || 0);
  const tax = Number(order.tax || 0);
  const deliveryFee = Number(order.delivery || 0);
  const grandTotal = Number(order.total || 0);

  // Discount calculations
  const subscriptionDiscount = Number(order.subscriptionDiscount || 0);
  const couponDiscount = Number(order.couponDiscount || 0);
  const totalDiscount = subscriptionDiscount + couponDiscount;

  invoice = await Invoice.create({
    invoiceNumber,
    orderId: order.id,
    orderType: order.orderType || "delivery",
    customer: {
      name: customer.name || "Valued Customer",
      email: customer.email || "",
      phone: customer.phone || "",
      address: customer.address || "",
      notes: customer.notes || "",
    },
    items,
    subtotal,
    tax,
    deliveryFee,
    discountAmount: totalDiscount,
    discountDetails: {
      couponCode: order.couponCode || null,
      campaignId: order.campaignId || null,
      subscriptionPercent: order.subscriptionDiscountPercent || 0,
      subscriptionPlan: order.subscriptionPlan || null,
    },
    grandTotal,
    paymentMethod: order.paymentMethod || order.payment_method || "card",
    transactionId: order.stripePaymentIntentId || null,
    paymentStatus: order.paymentStatus || "paid",
    paidAt: order.paidAt || order.created_at || new Date(),
  });

  console.log(`[InvoiceService] Created new invoice ${invoiceNumber} for Order ${orderId}`);
  return invoice;
}

/**
 * Build responsive HTML email template for the invoice
 */
function buildInvoiceHtml(invoice) {
  const cust = invoice.customer || {};
  const items = Array.isArray(invoice.items) ? invoice.items : [];
  const primaryColor = "#ea580c";

  const rowsHtml = items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#111827;">
          <strong>${escapeHtml(item.name)}</strong>
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#4b5563;text-align:right;">
          $${Number(item.price).toFixed(2)}
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#4b5563;text-align:center;">
          ${item.qty}
        </td>
        <td style="padding:10px 12px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#111827;text-align:right;font-weight:600;">
          $${Number(item.lineTotal).toFixed(2)}
        </td>
      </tr>
    `
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Your Invoice - Flamebox</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:30px 10px;">
    <tr><td align="center">
      <table width="100%" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.06);" cellpadding="0" cellspacing="0">
        
        <!-- Header -->
        <tr>
          <td style="background:${primaryColor};padding:24px 32px;text-align:center;">
            <span style="font-size:32px;">🔥</span>
            <h1 style="margin:6px 0 0;color:#ffffff;font-size:24px;font-weight:800;letter-spacing:-0.5px;">FLAMEBOX</h1>
            <p style="margin:4px 0 0;color:#fed7aa;font-size:12px;letter-spacing:1px;text-transform:uppercase;">Payment Successful & Invoice</p>
          </td>
        </tr>

        <!-- Main Body -->
        <tr>
          <td style="padding:32px;">
            <div style="text-align:center;margin-bottom:24px;">
              <span style="display:inline-block;background:#ecfdf5;color:#059669;font-weight:700;font-size:12px;padding:6px 16px;border-radius:9999px;border:1px solid #a7f3d0;">
                ✓ PAYMENT CONFIRMED
              </span>
              <h2 style="margin:12px 0 4px;font-size:20px;color:#111827;">Thank you for your order!</h2>
              <p style="margin:0;color:#6b7280;font-size:14px;">Here is your official receipt and tax invoice.</p>
            </div>

            <!-- Meta details -->
            <table width="100%" style="background:#f9fafb;border-radius:12px;padding:16px;margin-bottom:24px;font-size:13px;" cellpadding="0" cellspacing="0">
              <tr>
                <td style="padding:6px 8px;color:#6b7280;">Invoice Number:</td>
                <td style="padding:6px 8px;font-weight:700;color:${primaryColor};text-align:right;">${escapeHtml(invoice.invoiceNumber)}</td>
              </tr>
              <tr>
                <td style="padding:6px 8px;color:#6b7280;">Order ID:</td>
                <td style="padding:6px 8px;font-weight:600;color:#111827;text-align:right;">${escapeHtml(invoice.orderId)}</td>
              </tr>
              <tr>
                <td style="padding:6px 8px;color:#6b7280;">Billed To:</td>
                <td style="padding:6px 8px;font-weight:600;color:#111827;text-align:right;">${escapeHtml(cust.name)} (${escapeHtml(cust.email)})</td>
              </tr>
              <tr>
                <td style="padding:6px 8px;color:#6b7280;">Order Type:</td>
                <td style="padding:6px 8px;font-weight:700;color:${primaryColor};text-align:right;text-transform:uppercase;">${escapeHtml(invoice.orderType)}</td>
              </tr>
            </table>

            <!-- Items Table -->
            <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;border-collapse:collapse;">
              <thead>
                <tr style="background:#f9fafb;">
                  <th style="padding:10px 12px;text-align:left;font-size:11px;color:#6b7280;text-transform:uppercase;">Item</th>
                  <th style="padding:10px 12px;text-align:right;font-size:11px;color:#6b7280;text-transform:uppercase;">Price</th>
                  <th style="padding:10px 12px;text-align:center;font-size:11px;color:#6b7280;text-transform:uppercase;">Qty</th>
                  <th style="padding:10px 12px;text-align:right;font-size:11px;color:#6b7280;text-transform:uppercase;">Total</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>

            <!-- Financial Summary -->
            <table width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;margin-bottom:24px;">
              <tr>
                <td style="padding:4px 0;color:#6b7280;">Subtotal</td>
                <td style="padding:4px 0;text-align:right;color:#111827;">$${Number(invoice.subtotal).toFixed(2)}</td>
              </tr>
              <tr>
                <td style="padding:4px 0;color:#6b7280;">Tax (8%)</td>
                <td style="padding:4px 0;text-align:right;color:#111827;">$${Number(invoice.tax).toFixed(2)}</td>
              </tr>
              ${
                Number(invoice.deliveryFee) > 0
                  ? `<tr>
                <td style="padding:4px 0;color:#6b7280;">Delivery Charges</td>
                <td style="padding:4px 0;text-align:right;color:#111827;">$${Number(invoice.deliveryFee).toFixed(2)}</td>
              </tr>`
                  : ""
              }
              ${
                Number(invoice.discountAmount) > 0
                  ? `<tr>
                <td style="padding:4px 0;color:#059669;font-weight:600;">Discount</td>
                <td style="padding:4px 0;text-align:right;color:#059669;font-weight:600;">-$${Number(invoice.discountAmount).toFixed(2)}</td>
              </tr>`
                  : ""
              }
              <tr>
                <td colspan="2" style="padding:8px 0;"><div style="border-top:2px solid #e5e7eb;"></div></td>
              </tr>
              <tr>
                <td style="font-size:16px;font-weight:800;color:#111827;">Grand Total</td>
                <td style="font-size:18px;font-weight:800;color:${primaryColor};text-align:right;">$${Number(invoice.grandTotal).toFixed(2)}</td>
              </tr>
            </table>

            <div style="background:#fff7ed;border:1px dashed #fdba74;border-radius:12px;padding:14px;text-align:center;font-size:13px;color:#9a3412;">
              📎 <strong>PDF Invoice Attached:</strong> A printable PDF tax invoice is attached to this email for your records.
            </div>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#f9fafb;padding:24px 32px;text-align:center;border-top:1px solid #e5e7eb;">
            <p style="margin:0 0 6px;font-size:13px;color:#4b5563;font-weight:600;">Flamebox Restaurant</p>
            <p style="margin:0;font-size:12px;color:#9ca3af;">
              123 Food Street, Clifton, Karachi · +92 300 1234567<br/>
              © ${new Date().getFullYear()} Flamebox RMS. All rights reserved.
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/**
 * Worker handler to process sending invoice email with PDF attachment
 * @param {string} orderId
 * @param {{ isResend?: boolean }} options
 */
export async function processInvoiceEmailJob(orderId, { isResend = false } = {}) {
  const invoice = await getOrCreateInvoice(orderId);
  const recipientEmail = invoice.customer?.email?.trim();

  if (!recipientEmail) {
    console.warn(`[InvoiceEmail] Order ${orderId} does not have a customer email. Skipping.`);
    return;
  }

  const idempotencyKey = `invoice_email_${orderId}`;

  // 1. Idempotency Check (prevent duplicate emails)
  if (!isResend) {
    const existingLog = await EmailLog.findOne({ idempotencyKey });
    if (existingLog && existingLog.status === "sent") {
      console.log(`[InvoiceEmail] ℹ️ Invoice email already sent for Order ${orderId}. Skipping duplicate.`);
      return;
    }
  }

  // 2. Generate PDF Invoice Buffer
  const pdfBuffer = await generateInvoicePdfBuffer(invoice);

  // 3. Prepare Email
  const subject = `Your Flamebox Invoice: ${invoice.invoiceNumber} (Order ${orderId})`;
  const htmlContent = buildInvoiceHtml(invoice);
  const textContent = `Thank you for your order at Flamebox!\nInvoice Number: ${invoice.invoiceNumber}\nOrder ID: ${orderId}\nTotal: $${Number(invoice.grandTotal).toFixed(2)}\n\nPlease see the attached PDF for full invoice details.`;

  // 4. Create or update EmailLog as pending
  let log = await EmailLog.findOne({ idempotencyKey });
  if (!log) {
    log = new EmailLog({
      emailType: "transactional_invoice",
      recipient: recipientEmail,
      subject,
      orderId,
      invoiceNumber: invoice.invoiceNumber,
      idempotencyKey,
      status: "pending",
      attempts: 0,
    });
  }

  try {
    log.attempts += 1;

    // Send email with PDF attachment
    await sendEmail({
      to: recipientEmail,
      subject,
      htmlContent,
      textContent,
      attachments: [
        {
          filename: `Flamebox-Invoice-${invoice.invoiceNumber}.pdf`,
          content: pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    });

    log.status = "sent";
    log.sentAt = new Date();
    log.lastError = null;
    await log.save();

    console.log(`[InvoiceEmail] ✅ Successfully sent invoice ${invoice.invoiceNumber} to ${recipientEmail}`);
  } catch (err) {
    console.error(`[InvoiceEmail] ❌ Failed to send invoice to ${recipientEmail}:`, err.message);
    log.status = "failed";
    log.lastError = err.message;
    await log.save();
    throw err; // Allow queue retry mechanism
  }
}

/**
 * Trigger invoice generation and enqueue email
 * @param {string} orderId
 * @param {{ isResend?: boolean }} options
 */
export async function triggerInvoiceEmail(orderId, { isResend = false } = {}) {
  try {
    // Generate invoice immediately to guarantee sequential numbering & consistency
    await getOrCreateInvoice(orderId);
    // Enqueue the sending job
    await addInvoiceJob({ orderId, isResend });
  } catch (err) {
    console.error(`[triggerInvoiceEmail] Error queueing invoice for ${orderId}:`, err.message);
  }
}
