/**
 * Invoice Controller for Flamebox RMS
 */
import Invoice from "../models/Invoice.js";
import EmailLog from "../models/EmailLog.js";
import Order from "../models/Order.js";
import {
  getOrCreateInvoice,
  triggerInvoiceEmail,
} from "../services/invoiceService.js";
import { generateInvoicePdfBuffer } from "../services/invoicePdfGenerator.js";

/**
 * GET /api/invoices/:orderId
 * Fetch invoice details and associated email delivery status
 */
export const getInvoiceByOrderId = async (req, res) => {
  try {
    const { orderId } = req.params;
    const invoice = await getOrCreateInvoice(orderId);
    const emailLog = await EmailLog.findOne({
      orderId,
      emailType: "transactional_invoice",
    }).sort({ createdAt: -1 });

    res.json({
      success: true,
      invoice,
      emailStatus: emailLog ? emailLog.status : "pending",
      emailLog,
    });
  } catch (error) {
    console.error("[getInvoiceByOrderId] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/invoices/:orderId/download
 * Generates and streams PDF invoice for customer download
 */
export const downloadInvoicePdf = async (req, res) => {
  try {
    const { orderId } = req.params;
    const invoice = await getOrCreateInvoice(orderId);

    const pdfBuffer = await generateInvoicePdfBuffer(invoice);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Flamebox-Invoice-${invoice.invoiceNumber}.pdf"`
    );
    res.setHeader("Content-Length", pdfBuffer.length);

    res.send(pdfBuffer);
  } catch (error) {
    console.error("[downloadInvoicePdf] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/invoices/:orderId/resend
 * Admin trigger to resend the invoice email to the customer
 */
export const resendInvoiceEmail = async (req, res) => {
  try {
    const { orderId } = req.params;
    const invoice = await getOrCreateInvoice(orderId);

    if (!invoice.customer?.email) {
      return res.status(400).json({
        success: false,
        error: "Cannot resend invoice: Customer has no email address.",
      });
    }

    await triggerInvoiceEmail(orderId, { isResend: true });

    res.json({
      success: true,
      message: `Invoice email queued for resending to ${invoice.customer.email}.`,
      invoiceNumber: invoice.invoiceNumber,
    });
  } catch (error) {
    console.error("[resendInvoiceEmail] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/invoices
 * Admin endpoint to list all invoices with pagination
 */
export const getInvoices = async (req, res) => {
  try {
    const page = parseInt(req.query.page || "1", 10);
    const limit = parseInt(req.query.limit || "20", 10);
    const search = req.query.search ? req.query.search.trim() : "";

    const query = {};
    if (search) {
      query.$or = [
        { invoiceNumber: { $regex: search, $options: "i" } },
        { orderId: { $regex: search, $options: "i" } },
        { "customer.email": { $regex: search, $options: "i" } },
        { "customer.name": { $regex: search, $options: "i" } },
      ];
    }

    const [invoices, total] = await Promise.all([
      Invoice.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Invoice.countDocuments(query),
    ]);

    // Attach latest email status for each invoice
    const orderIds = invoices.map((inv) => inv.orderId);
    const emailLogs = await EmailLog.find({
      orderId: { $in: orderIds },
      emailType: "transactional_invoice",
    }).lean();

    const logMap = new Map();
    emailLogs.forEach((log) => {
      logMap.set(log.orderId, log.status);
    });

    const enriched = invoices.map((inv) => ({
      ...inv,
      emailStatus: logMap.get(inv.orderId) || "pending",
    }));

    res.json({
      success: true,
      invoices: enriched,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("[getInvoices] Error:", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};
