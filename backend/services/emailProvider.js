/**
 * Multi-Provider Email Service Adapter for Flamebox
 * Supports:
 *  1. Brevo (Sendinblue) HTTP API (supports base64 attachments)
 *  2. Standard SMTP via Nodemailer (Amazon SES, SendGrid, Mailgun, custom SMTP)
 *  3. Mock Provider (for development and tests)
 */
import nodemailer from "nodemailer";

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const DEFAULT_TIMEOUT_MS = 20_000;

// Escape HTML special chars to prevent XSS in email templates
export function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let smtpTransporter = null;

function getSmtpTransporter() {
  if (!smtpTransporter) {
    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT || "587", 10);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const secure = process.env.SMTP_SECURE === "true" || port === 465;

    if (!host) {
      throw new Error(
        "[emailProvider] SMTP_HOST is missing. Please set SMTP credentials in backend/.env"
      );
    }

    smtpTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass } : undefined,
      tls: {
        rejectUnauthorized: process.env.NODE_ENV === "production",
      },
    });
  }
  return smtpTransporter;
}

/**
 * Send email via configured provider
 * @param {{
 *   to: string,
 *   subject: string,
 *   htmlContent: string,
 *   textContent?: string,
 *   attachments?: Array<{ filename: string, content: Buffer|string, contentType?: string }>,
 *   senderName?: string,
 *   senderEmail?: string
 * }} options
 */
export async function sendEmail({
  to,
  subject,
  htmlContent,
  textContent = "",
  attachments = [],
  senderName,
  senderEmail,
}) {
  const provider = (process.env.EMAIL_PROVIDER || "brevo").toLowerCase().trim();
  const fromName = senderName || process.env.BREVO_SENDER_NAME || process.env.SMTP_FROM_NAME || "Flamebox";
  const fromEmail = senderEmail || process.env.BREVO_SENDER_EMAIL || process.env.SMTP_FROM_EMAIL || "support@flamebox.com";

  if (!to) {
    throw new Error("[emailProvider] Recipient email is required.");
  }

  // 1. Mock Provider
  if (provider === "mock") {
    console.log(`[MockEmailProvider] ✉️ Sent mock email to ${to}: "${subject}" (Attachments: ${attachments.length})`);
    return { success: true, messageId: `mock-${Date.now()}` };
  }

  // 2. SMTP Provider (Amazon SES, SendGrid, Mailgun, Custom)
  if (provider === "smtp") {
    const transporter = getSmtpTransporter();
    const mailOptions = {
      from: `"${fromName}" <${fromEmail}>`,
      to,
      subject,
      html: htmlContent,
      text: textContent,
      attachments: attachments.map((att) => ({
        filename: att.filename,
        content: att.content,
        contentType: att.contentType || "application/pdf",
      })),
    };

    const info = await transporter.sendMail(mailOptions);
    return { success: true, messageId: info.messageId };
  }

  // 3. Brevo HTTP API (Default)
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) {
    // If no Brevo API key is found, fall back to mock in development to avoid crashing
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        `[emailProvider] BREVO_API_KEY not configured. Falling back to mock dispatch for ${to}: "${subject}"`
      );
      return { success: true, messageId: `mock-fallback-${Date.now()}` };
    }
    throw new Error("[emailProvider] BREVO_API_KEY is not configured in backend/.env");
  }

  const payload = {
    sender: { name: fromName, email: fromEmail },
    to: [{ email: to.trim() }],
    subject,
    htmlContent,
    textContent: textContent || subject,
  };

  // Convert attachments to Brevo's base64 format
  if (attachments && attachments.length > 0) {
    payload.attachment = attachments.map((att) => {
      let base64Content = "";
      if (Buffer.isBuffer(att.content)) {
        base64Content = att.content.toString("base64");
      } else if (typeof att.content === "string") {
        base64Content = att.content.startsWith("data:")
          ? att.content.split(",")[1]
          : Buffer.from(att.content).toString("base64");
      }
      return {
        name: att.filename,
        content: base64Content,
      };
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const response = await fetch(BREVO_API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      let detail = "";
      try {
        const body = await response.json();
        detail = body.message || JSON.stringify(body);
      } catch (_) {
        detail = await response.text().catch(() => "");
      }
      throw new Error(`Brevo API error ${response.status}: ${detail}`);
    }

    const data = await response.json().catch(() => ({}));
    return { success: true, messageId: data.messageId || `brevo-${Date.now()}` };
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("[emailProvider] Request timed out after 20 seconds.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
