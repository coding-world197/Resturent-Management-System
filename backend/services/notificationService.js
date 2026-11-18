/**
 * Notification Dispatcher Extension Point for Flamebox
 * Provides pluggable channels (Email, SMS, WhatsApp, Push Notifications)
 */
import { sendEmail } from "./emailProvider.js";

/**
 * Base Notification Interface
 */
export const NotificationChannels = {
  EMAIL: "email",
  SMS: "sms",
  WHATSAPP: "whatsapp",
  PUSH: "push",
};

/**
 * Send notification across configured channels
 * @param {{
 *   channel: string,
 *   recipient: { email?: string, phone?: string, pushToken?: string },
 *   payload: { subject?: string, content: string, templateData?: any }
 * }} param0
 */
export async function sendNotification({ channel, recipient, payload }) {
  switch (channel) {
    case NotificationChannels.EMAIL: {
      if (!recipient.email) throw new Error("Email recipient missing");
      return await sendEmail({
        to: recipient.email,
        subject: payload.subject || "Flamebox Notification",
        htmlContent: payload.content,
      });
    }

    case NotificationChannels.SMS: {
      // Future Extension: Twilio / Infobip / SMS Gateway
      console.log(`[Notification:SMS] [STUB] Would send SMS to ${recipient.phone}: ${payload.content}`);
      return { success: true, channel: "sms", status: "mock_delivered" };
    }

    case NotificationChannels.WHATSAPP: {
      // Future Extension: WhatsApp Business Cloud API
      console.log(`[Notification:WhatsApp] [STUB] Would send WhatsApp message to ${recipient.phone}`);
      return { success: true, channel: "whatsapp", status: "mock_delivered" };
    }

    case NotificationChannels.PUSH: {
      // Future Extension: Firebase Cloud Messaging (FCM) / WebPush
      console.log(`[Notification:Push] [STUB] Would send Push Notification to token: ${recipient.pushToken}`);
      return { success: true, channel: "push", status: "mock_delivered" };
    }

    default:
      throw new Error(`Unsupported notification channel: ${channel}`);
  }
}
