import { parsePhoneNumberFromString } from "libphonenumber-js";

export function normalizeToE164(input: string, defaultCountry: "US" | "CA" = "US") {
  const parsed = parsePhoneNumberFromString(input, defaultCountry);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number; // E.164
}

