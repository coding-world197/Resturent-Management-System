const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const TIMEOUT_MS = 15_000;

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `[emailService] Missing required environment variable: ${name}. ` +
        `Set it in backend/.env before sending emails.`
    );
  }
  return value;
}

/** Escape HTML special chars to prevent XSS in email templates */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildHtml({ title, greeting, bodyLines, otp, footerNote }) {
  const escapedOtp = escapeHtml(String(otp));
  const bodyHtml = bodyLines.map((l) => `<p style="margin:0 0 12px 0;color:#4b5563;">${escapeHtml(l)}</p>`).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:40px 0;">
    <tr><td align="center">
      <table width="100%" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);" cellpadding="0" cellspacing="0">
        <!-- Header -->
        <tr>
          <td style="background:#ea580c;padding:28px 32px;text-align:center;">
            <span style="font-size:28px;">🔥</span>
            <h1 style="margin:8px 0 0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.5px;">Flamebox</h1>
          </td>
        </tr>
        <!-- Body -->
        <tr>
          <td style="padding:36px 32px;">
            <h2 style="margin:0 0 16px;color:#111827;font-size:20px;font-weight:600;">${escapeHtml(greeting)}</h2>
            ${bodyHtml}
            <!-- OTP box -->
            <div style="margin:28px 0;text-align:center;">
              <div style="display:inline-block;background:#fff7ed;border:2px dashed #ea580c;border-radius:12px;padding:20px 36px;">
                <p style="margin:0 0 4px;font-size:12px;color:#9ca3af;text-transform:uppercase;letter-spacing:1px;">Your verification code</p>
                <span style="font-size:40px;font-weight:800;color:#ea580c;letter-spacing:8px;">${escapedOtp}</span>
                <p style="margin:8px 0 0;font-size:12px;color:#6b7280;">Valid for 10 minutes</p>
              </div>
            </div>
            <p style="margin:0 0 12px 0;color:#4b5563;">
              🔒 <strong>Security note:</strong> Never share this code with anyone — Flamebox staff will never ask for it.
            </p>
            ${footerNote ? `<p style="margin:16px 0 0;font-size:13px;color:#9ca3af;">${escapeHtml(footerNote)}</p>` : ""}
          </td>
        </tr>
        <!-- Footer -->
        <tr>
          <td style="background:#f9fafb;padding:20px 32px;text-align:center;border-top:1px solid #e5e7eb;">
            <p style="margin:0;font-size:12px;color:#9ca3af;">
              © ${new Date().getFullYear()} Flamebox Restaurant. All rights reserved.
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function sendEmail({ to, subject, htmlContent, textContent }) {
  const apiKey = requireEnv("BREVO_API_KEY");
  const senderEmail = requireEnv("BREVO_SENDER_EMAIL");
  const senderName = process.env.BREVO_SENDER_NAME || "Flamebox";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  try {
    response = await fetch(BREVO_API_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: to }],
        subject,
        htmlContent,
        textContent,
      }),
    });
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("[emailService] Request timed out after 15 seconds.");
    }
    throw new Error(`[emailService] Network error: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let detail = "";
    try {
      const body = await response.json();
      detail = body.message || JSON.stringify(body);
    } catch (_) {
      detail = await response.text().catch(() => "");
    }
    throw new Error(
      `[emailService] Brevo API error ${response.status}: ${detail}`
    );
  }
}

/**
 * Send a 6-digit email verification OTP.
 * @param {{ email: string, name: string, otp: string|number }} opts
 */
export async function sendVerificationOtpEmail({ email, name, otp }) {
  const subject = "Verify your Flamebox email";
  const htmlContent = buildHtml({
    title: "Email Verification",
    greeting: `Hi ${escapeHtml(name)}, welcome to Flamebox! 🎉`,
    bodyLines: [
      "Thank you for signing up. Please use the code below to verify your email address.",
      "If you didn't create an account, you can safely ignore this email.",
    ],
    otp,
    footerNote: "This code expires in 10 minutes.",
  });
  const textContent = `Hi ${name},\n\nYour Flamebox email verification code is: ${otp}\n\nThis code is valid for 10 minutes.\n\nNever share this code with anyone.\n\nIf you didn't sign up, ignore this email.`;

  await sendEmail({ to: email, subject, htmlContent, textContent });
}

/**
 * Send a 6-digit password reset OTP.
 * @param {{ email: string, name: string, otp: string|number }} opts
 */
export async function sendPasswordResetOtpEmail({ email, name, otp }) {
  const subject = "Reset your Flamebox password";
  const htmlContent = buildHtml({
    title: "Password Reset",
    greeting: `Hi ${escapeHtml(name)}, reset your password`,
    bodyLines: [
      "We received a request to reset the password for your Flamebox account.",
      "Use the code below to set a new password. If you didn't request this, you can ignore this email — your password won't change.",
    ],
    otp,
    footerNote: "This code expires in 10 minutes.",
  });
  const textContent = `Hi ${name},\n\nYour Flamebox password reset code is: ${otp}\n\nThis code is valid for 10 minutes.\n\nNever share this code with anyone.\n\nIf you didn't request a reset, ignore this email.`;

  await sendEmail({ to: email, subject, htmlContent, textContent });
}

