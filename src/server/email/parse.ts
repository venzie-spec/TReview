import { normalizeToE164 } from "@/server/phone/normalize";

function extractFromName(from: string) {
  // Examples:
  // "Jane Doe <jane@example.com>"
  // "Jane Doe"
  const m = from.match(/^"?([^"<]+?)"?\s*(<.+>)?$/);
  const name = m?.[1]?.trim();
  if (!name) return null;
  if (name.includes("@")) return null;
  return name;
}

const phoneLike = /(\+?\d[\d\s().-]{7,}\d)/g;

export function parseCustomerLead(input: { from?: string; text?: string; subject?: string }) {
  const fromName = input.from ? extractFromName(input.from) : null;
  const text = input.text ?? "";

  let phoneE164: string | null = null;
  const candidates = text.match(phoneLike) ?? [];
  for (const c of candidates) {
    const normalized = normalizeToE164(c);
    if (normalized) {
      phoneE164 = normalized;
      break;
    }
  }

  return {
    customerName: fromName,
    customerPhoneE164: phoneE164,
  };
}

