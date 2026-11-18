/**
 * PDF Invoice Generator for Flamebox Restaurant
 * Pure JavaScript implementation using PDFKit
 */
import PDFDocument from "pdfkit";

/**
 * Generate a PDF Buffer for a given invoice object
 * @param {Object} invoice
 * @returns {Promise<Buffer>}
 */
export function generateInvoicePdfBuffer(invoice) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margin: 40,
        info: {
          Title: `Invoice ${invoice.invoiceNumber}`,
          Author: "Flamebox Restaurant",
          Subject: `Order Receipt for ${invoice.orderId}`,
        },
      });

      const buffers = [];
      doc.on("data", (chunk) => buffers.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(buffers)));
      doc.on("error", (err) => reject(err));

      const primaryColor = "#ea580c"; // Flamebox orange
      const darkColor = "#111827"; // Dark slate
      const mutedColor = "#6b7280"; // Gray
      const lightBg = "#f9fafb";
      const borderColor = "#e5e7eb";

      // ── Header Bar ──────────────────────────────────────────────────────────
      doc.rect(40, 40, 515, 6).fill(primaryColor);

      // Restaurant Brand
      doc
        .fillColor(primaryColor)
        .fontSize(24)
        .font("Helvetica-Bold")
        .text("FLAMEBOX", 40, 60);

      doc
        .fontSize(10)
        .font("Helvetica")
        .fillColor(mutedColor)
        .text("RESTAURANT & BAR", 40, 88);

      // Restaurant Contact Info (Right aligned)
      const restInfo = invoice.restaurantInfo || {};
      doc
        .fontSize(9)
        .fillColor(mutedColor)
        .text(restInfo.name || "Flamebox Restaurant", 300, 60, { align: "right", width: 255 })
        .text(restInfo.address || "123 Food Street, Clifton, Karachi", 300, 73, { align: "right", width: 255 })
        .text(`Phone: ${restInfo.phone || "+92 300 1234567"}`, 300, 86, { align: "right", width: 255 })
        .text(`Email: ${restInfo.email || "support@flamebox.com"}`, 300, 99, { align: "right", width: 255 });

      // Divider
      doc.moveTo(40, 120).lineTo(555, 120).strokeColor(borderColor).stroke();

      // ── Invoice Title & Metadata ────────────────────────────────────────────
      doc
        .fillColor(darkColor)
        .fontSize(18)
        .font("Helvetica-Bold")
        .text("TAX INVOICE", 40, 135);

      // Invoice & Order meta grid
      const metaY = 165;
      doc.fontSize(9).font("Helvetica-Bold").fillColor(darkColor);

      doc.text("Invoice Number:", 40, metaY);
      doc.font("Helvetica").fillColor(primaryColor).text(invoice.invoiceNumber, 120, metaY);

      doc.font("Helvetica-Bold").fillColor(darkColor).text("Date & Time:", 40, metaY + 16);
      const paidDate = invoice.paidAt ? new Date(invoice.paidAt) : new Date();
      doc.font("Helvetica").fillColor(mutedColor).text(paidDate.toLocaleString(), 120, metaY + 16);

      doc.font("Helvetica-Bold").fillColor(darkColor).text("Order ID:", 40, metaY + 32);
      doc.font("Helvetica").fillColor(darkColor).text(invoice.orderId, 120, metaY + 32);

      doc.font("Helvetica-Bold").fillColor(darkColor).text("Order Type:", 40, metaY + 48);
      const orderTypeCap = (invoice.orderType || "delivery").toUpperCase();
      doc.font("Helvetica-Bold").fillColor(primaryColor).text(orderTypeCap, 120, metaY + 48);

      // Bill To (Right column)
      const cust = invoice.customer || {};
      doc.font("Helvetica-Bold").fillColor(darkColor).text("BILLED TO:", 320, metaY);
      doc.font("Helvetica-Bold").fillColor(darkColor).text(cust.name || "Customer", 320, metaY + 16);
      doc.font("Helvetica").fillColor(mutedColor).text(cust.email || "", 320, metaY + 30);
      doc.text(cust.phone || "", 320, metaY + 44);
      if (cust.address) {
        doc.text(cust.address, 320, metaY + 58, { width: 235 });
      }

      // Paid Stamp Badge
      doc
        .roundedRect(440, 132, 115, 26, 6)
        .fillAndStroke("#ecfdf5", "#10b981");
      doc
        .fillColor("#059669")
        .fontSize(12)
        .font("Helvetica-Bold")
        .text("PAID IN FULL", 440, 139, { width: 115, align: "center" });

      // ── Items Table ─────────────────────────────────────────────────────────
      const tableTop = 245;

      // Table Header Row
      doc
        .rect(40, tableTop, 515, 24)
        .fill(lightBg);

      doc
        .fillColor(darkColor)
        .fontSize(9)
        .font("Helvetica-Bold")
        .text("ITEM DESCRIPTION", 50, tableTop + 7)
        .text("UNIT PRICE", 310, tableTop + 7, { width: 70, align: "right" })
        .text("QTY", 390, tableTop + 7, { width: 45, align: "center" })
        .text("TOTAL", 450, tableTop + 7, { width: 95, align: "right" });

      doc.moveTo(40, tableTop + 24).lineTo(555, tableTop + 24).strokeColor(borderColor).stroke();

      let currentY = tableTop + 30;
      const items = Array.isArray(invoice.items) ? invoice.items : [];

      items.forEach((item, index) => {
        const itemPrice = Number(item.price || 0).toFixed(2);
        const itemQty = item.qty || 1;
        const itemLineTotal = Number(item.lineTotal || (item.price * itemQty) || 0).toFixed(2);

        doc
          .font("Helvetica")
          .fontSize(9)
          .fillColor(darkColor)
          .text(item.name || `Dish ${index + 1}`, 50, currentY, { width: 250 });

        doc.text(`$${itemPrice}`, 310, currentY, { width: 70, align: "right" });
        doc.text(String(itemQty), 390, currentY, { width: 45, align: "center" });
        doc.font("Helvetica-Bold").text(`$${itemLineTotal}`, 450, currentY, { width: 95, align: "right" });

        currentY += 22;

        // Light row border
        doc.moveTo(40, currentY - 4).lineTo(555, currentY - 4).strokeColor("#f3f4f6").stroke();
      });

      // ── Financial Summary ───────────────────────────────────────────────────
      const summaryStartY = Math.max(currentY + 15, 420);

      // Payment Details (Left box)
      doc
        .roundedRect(40, summaryStartY, 260, 110, 8)
        .fillAndStroke(lightBg, borderColor);

      doc
        .fillColor(darkColor)
        .fontSize(10)
        .font("Helvetica-Bold")
        .text("Payment Details", 55, summaryStartY + 14);

      doc.fontSize(9).font("Helvetica").fillColor(mutedColor);
      const payMethodLabel = (invoice.paymentMethod || "Card").toUpperCase();
      doc.text(`Payment Method:`, 55, summaryStartY + 34);
      doc.font("Helvetica-Bold").fillColor(darkColor).text(payMethodLabel, 150, summaryStartY + 34);

      if (invoice.transactionId) {
        doc.font("Helvetica").fillColor(mutedColor).text(`Transaction Ref:`, 55, summaryStartY + 50);
        const shortTrx = String(invoice.transactionId).length > 18
          ? `${String(invoice.transactionId).slice(0, 18)}...`
          : String(invoice.transactionId);
        doc.font("Helvetica").fillColor(darkColor).text(shortTrx, 150, summaryStartY + 50);
      }

      doc.font("Helvetica").fillColor(mutedColor).text(`Payment Status:`, 55, summaryStartY + 66);
      doc.font("Helvetica-Bold").fillColor("#059669").text("Completed", 150, summaryStartY + 66);

      // Financials breakdown (Right aligned)
      const rightLabelX = 330;
      const rightValueX = 450;
      let sumY = summaryStartY + 5;

      const subtotal = Number(invoice.subtotal || 0).toFixed(2);
      const tax = Number(invoice.tax || 0).toFixed(2);
      const deliveryFee = Number(invoice.deliveryFee || 0).toFixed(2);
      const discount = Number(invoice.discountAmount || 0).toFixed(2);
      const grandTotal = Number(invoice.grandTotal || 0).toFixed(2);

      const addSummaryRow = (label, val, isNegative = false, isBold = false) => {
        doc.fontSize(9).font(isBold ? "Helvetica-Bold" : "Helvetica").fillColor(darkColor);
        doc.text(label, rightLabelX, sumY, { width: 110, align: "left" });
        doc.text(
          `${isNegative ? "-" : ""}$${val}`,
          rightValueX,
          sumY,
          { width: 95, align: "right" }
        );
        sumY += 18;
      };

      addSummaryRow("Subtotal", subtotal);
      addSummaryRow("Tax / GST (8%)", tax);
      if (Number(deliveryFee) > 0) {
        addSummaryRow("Delivery Charges", deliveryFee);
      }
      if (Number(discount) > 0) {
        addSummaryRow("Discount Applied", discount, true);
      }

      // Grand Total Box
      sumY += 4;
      doc.rect(rightLabelX - 10, sumY - 4, 235, 30).fill(primaryColor);
      doc
        .fontSize(11)
        .font("Helvetica-Bold")
        .fillColor("#ffffff")
        .text("GRAND TOTAL", rightLabelX, sumY + 4)
        .text(`$${grandTotal}`, rightValueX - 10, sumY + 4, { width: 105, align: "right" });

      // ── Footer ──────────────────────────────────────────────────────────────
      const footerY = 730;
      doc.moveTo(40, footerY).lineTo(555, footerY).strokeColor(borderColor).stroke();

      doc
        .fontSize(9)
        .font("Helvetica-Bold")
        .fillColor(darkColor)
        .text("Thank you for choosing Flamebox Restaurant!", 40, footerY + 12, {
          align: "center",
          width: 515,
        });

      doc
        .fontSize(8)
        .font("Helvetica")
        .fillColor(mutedColor)
        .text(
          "For inquiries or support regarding this invoice, email support@flamebox.com or call +92 300 1234567.",
          40,
          footerY + 28,
          { align: "center", width: 515 }
        )
        .text(
          `Generated automatically by Flamebox RMS · ${new Date().getFullYear()} All rights reserved.`,
          40,
          footerY + 40,
          { align: "center", width: 515 }
        );

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
