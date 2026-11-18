import test from "node:test";
import assert from "node:assert";
import { sendEmail, escapeHtml } from "../services/emailProvider.js";

test("Feature 1 & 2: escapeHtml sanitizes dynamic inputs to prevent XSS", () => {
  const unsafe = `<script>alert('xss');</script> & "special" 'quotes'`;
  const sanitized = escapeHtml(unsafe);
  assert.strictEqual(
    sanitized,
    "&lt;script&gt;alert(&#39;xss&#39;);&lt;/script&gt; &amp; &quot;special&quot; &#39;quotes&#39;"
  );
});

test("Feature 1 & 2: sendEmail dispatches correctly with Mock provider and attachments", async () => {
  process.env.EMAIL_PROVIDER = "mock";

  const result = await sendEmail({
    to: "customer@example.com",
    subject: "Your Flamebox Tax Invoice",
    htmlContent: "<h1>Invoice Attached</h1>",
    textContent: "Invoice Attached",
    attachments: [
      {
        filename: "Invoice-INV-2026-000001.pdf",
        content: Buffer.from("%PDF-1.4 mock content"),
        contentType: "application/pdf",
      },
    ],
  });

  assert.strictEqual(result.success, true);
  assert.ok(result.messageId.startsWith("mock-"));
});
