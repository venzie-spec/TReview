import { z } from "zod";

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  BASE_URL: z.string().url().optional().default("http://localhost:3000"),
  APP_ENCRYPTION_KEY_BASE64: z.string().min(1).optional(),
  APP_PHONE_HASH_SALT: z.string().min(1).optional(),
});

export const env = schema.parse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  BASE_URL: process.env.BASE_URL,
  APP_ENCRYPTION_KEY_BASE64: process.env.APP_ENCRYPTION_KEY_BASE64,
  APP_PHONE_HASH_SALT: process.env.APP_PHONE_HASH_SALT,
});

export function requirePublicSupabaseEnv() {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy `.env.example` to `.env.local` and fill in Supabase keys.",
    );
  }
  return { url, anon };
}

export function requireServiceRoleKey() {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }
  return env.SUPABASE_SERVICE_ROLE_KEY;
}

