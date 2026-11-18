import test from "node:test";
import assert from "node:assert";
import { generateInvoicePdfBuffer } from "../services/invoicePdfGenerator.js";

test("Feature 1: generateInvoicePdfBuffer generates valid PDF binary buffer", async () => {
  const mockInvoice = {
    invoiceNumber: "INV-2026-000123",
    orderId: "ORD-987654",
    orderType: "delivery",
    customer: {
      name: "Ahmed Khan",
      email: "ahmed@example.com",
      phone: "+92 300 1234567",
      address: "House 45, Street 12, Phase 5 DHA, Karachi",
    },
    items: [
      { id: "dish-1", name: "Flamebox Special Burger", price: 12.99, qty: 2, lineTotal: 25.98 },
      { id: "dish-2", name: "Loaded Cheese Fries", price: 5.50, qty: 1, lineTotal: 5.50 },
    ],
    subtotal: 31.48,
    tax: 2.52,
    deliveryFee: 2.99,
    discountAmount: 5.00,
    grandTotal: 31.99,
    paymentMethod: "stripe",
    transactionId: "pi_test_123456789ABCDEF",
    paidAt: new Date(),
    restaurantInfo: {
      name: "Flamebox Restaurant",
      address: "123 Food Street, Clifton, Karachi",
      phone: "+92 300 1234567",
      email: "support@flamebox.com",
    },
  };

  const buffer = await generateInvoicePdfBuffer(mockInvoice);

  assert.ok(Buffer.isBuffer(buffer), "Result must be a Node.js Buffer");
  assert.ok(buffer.length > 500, `Buffer size should be reasonable (got ${buffer.length} bytes)`);

  // Verify PDF header magic bytes "%PDF-"
  const header = buffer.subarray(0, 5).toString("utf-8");
  assert.strictEqual(header, "%PDF-", "PDF Buffer must start with standard '%PDF-' magic bytes");
});
