import crypto from "node:crypto";
import { env } from "@/lib/env";

function getKey() {
  if (!env.APP_ENCRYPTION_KEY_BASE64) {
    throw new Error("Missing APP_ENCRYPTION_KEY_BASE64.");
  }
  const key = Buffer.from(env.APP_ENCRYPTION_KEY_BASE64, "base64");
  if (key.length !== 32) {
    throw new Error("APP_ENCRYPTION_KEY_BASE64 must decode to 32 bytes.");
  }
  return key;
}

export function encryptString(plaintext: string) {
  const iv = crypto.randomBytes(12);
  const key = getKey();
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  // v1:<base64(iv)>.<base64(tag)>.<base64(ciphertext)>
  return `v1:${iv.toString("base64")}.${tag.toString("base64")}.${ciphertext.toString("base64")}`;
}

export function decryptString(payload: string) {
  if (!payload.startsWith("v1:")) throw new Error("Unsupported ciphertext format.");
  const parts = payload.slice(3).split(".");
  if (parts.length !== 3) throw new Error("Invalid ciphertext format.");

  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const data = Buffer.from(dataB64, "base64");
  const key = getKey();

  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(data), decipher.final()]);
  return plaintext.toString("utf8");
}

