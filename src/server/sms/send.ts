import { getTenantTwilioClient } from "@/server/twilio/tenant";
import { logEvent } from "@/server/events/log";

export async function sendTenantSms(args: {
  tenantId: string;
  to: string;
  body: string;
  statusCallbackUrl?: string;
  metadata?: Record<string, unknown>;
}) {
  const twilio = await getTenantTwilioClient(args.tenantId);
  if (!twilio) {
    throw new Error("Tenant Twilio is not active.");
  }

  const message = await twilio.client.messages.create({
    from: twilio.from,
    to: args.to,
    body: args.body,
    statusCallback: args.statusCallbackUrl,
  });

  await logEvent(args.tenantId, "sms_sent", {
    to: args.to,
    messageSid: message.sid,
    ...args.metadata,
  });

  return message;
}

