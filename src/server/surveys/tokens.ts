import crypto from "node:crypto";

export function newOpaqueToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString("base64url");
}

