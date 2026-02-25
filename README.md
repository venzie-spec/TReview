# TReview (Premium multi-tenant reviews SaaS)

## Local dev

1. Install deps

```bash
npm install
```

2. Create env file

- Copy `.env.example` → `.env.local`
- Fill in:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY` (server-only)
  - `APP_ENCRYPTION_KEY_BASE64` (32 bytes base64)
  - `APP_PHONE_HASH_SALT`
  - `BASE_URL` (default is `http://localhost:3000`)

3. Apply database migrations in Supabase

- Run the SQL files in `supabase/migrations/` in order:
  - `0001_init_multi_tenant.sql`
  - `0002_updated_at_triggers.sql`

4. Run the app

```bash
npm run dev
```

## What’s implemented so far

- Multi-tenant schema + strict RLS (tenant isolation by `tenant_id`)
- Auth UI (`/login`)
- Setup bootstrap (`/setup`) to create tenant + owner membership + initial settings/templates
- Survey landing (`/s/[token]`) + submission API (`/api/survey/submit`)
- 4–5 flow: follow-up SMS-only using tracked redirect links (`/r/[token]`)
- Twilio delivery status webhook (`/api/webhooks/twilio/status`)
- Debug endpoint to send a survey SMS (`/api/debug/send-survey`) (requires tenant Twilio active)

## Security notes

- Phone numbers and Twilio tokens are designed to be stored encrypted (`*_ciphertext` columns).
- Do **not** commit `.env.local`. It is ignored by `.gitignore`.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
