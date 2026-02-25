import crypto from "node:crypto";
import { env } from "@/lib/env";

export function hashPhoneE164(phoneE164: string) {
  if (!env.APP_PHONE_HASH_SALT) {
    throw new Error("Missing APP_PHONE_HASH_SALT.");
  }
  return crypto
    .createHash("sha256")
    .update(`${env.APP_PHONE_HASH_SALT}:${phoneE164}`, "utf8")
    .digest("hex");
}

