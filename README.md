# DireConnect

DireConnect is a full-stack customer and email campaign management app for small businesses. It uses Next.js, an Express API, Supabase Auth and PostgreSQL, Prisma, BullMQ/Redis, and Resend.

## Features

- **Authentication & Account**: Supabase Auth (login, invite-gated signup, password reset, email confirmation, deep-link `?next=` redirects, appearance/theme preferences)
- **Businesses**: Multi-business workspace switcher, dashboard summary metrics, setup checklist, and in-context business editing
- **Customers**: Explicit email/SMS opt-in consent tracking, private owner notes, search, consent filtering, sorting, bulk delete, and RFC 4180 CSV import/export
- **Email Campaigns**:
  - 4-step campaign wizard (basics, recipients, message with live preview, review/schedule) with unsaved-changes guard
  - Send `[Test]` preview emails to your own account before launching
  - Schedule for later, cancel queued/scheduled sends back to draft, and duplicate existing campaigns
  - Audience preview snapshots, delivery logs (searchable/filterable), analytics with partial-failure visibility, and one-click retry for failed recipients
  - RFC 8058 one-click unsubscribe links and branded unsubscribe confirmation pages
- **Safety & Reliability**: Rolling 24-hour per-account, per-platform, and per-recipient email quotas enforced via PostgreSQL advisory locks; production sender allowlist; `MESSAGE_MODE=fake` simulation for local dev and CI; SMS sending paused while preserving schema/consent data
- **Customer Portal (`apps/customer`)**: Separate Next.js customer app (port `3001` locally) sharing the Postmark visual system — free customer sign-up with verified-email linking, enrolled businesses dashboard, two-way email campaign subscription toggles, per-business loyalty card & points balance, rewards catalog with progress bars, and points activity history
- **Operations**: Sentry error reporting, GitHub Actions CI & Playwright E2E checks, and a `/api/keepalive` endpoint for free-tier services

## Architecture & Services

| Concern | Service |
| --- | --- |
| Business Frontend (`apps/web`) | Next.js (App Router) on Vercel (Hobby plan: personal/non-commercial use) |
| Customer Frontend (`apps/customer`) | Next.js (App Router) on Vercel (separate project, port `3001` locally) |
| API (`apps/api`) | Express 5 on Render Free web service |
| Worker (`apps/worker`) | BullMQ worker running beside the API on Render Free |
| Database & Auth (`packages/db`) | Supabase PostgreSQL + Auth + Prisma |
| Validation (`packages/validation`) | Shared Zod schemas & campaign safety limits |
| Email | Resend Node.js SDK |
| Queue | BullMQ with Redis (`redis://` local or `rediss://` TLS) |
| Monitoring | Sentry |

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for deployment setup, environment variables, free-tier limits, and keep-alive configuration.

## Local development

Use Node.js 22 and npm. Start local Redis with Docker Compose:

```bash
docker compose up redis -d
```

Copy and fill in the example environment files (keep `MESSAGE_MODE=fake` while developing):

```text
apps/web/.env.example       -> apps/web/.env.local
apps/customer/.env.example  -> apps/customer/.env.local
apps/api/.env.example       -> apps/api/.env
apps/worker/.env.example    -> apps/worker/.env
packages/db/.env.example    -> packages/db/.env
```

Install dependencies, generate Prisma Client, and build shared packages:

```bash
npm ci
npm run db:generate
npm run build:packages
```

Run each app in its own terminal:

```bash
npm run dev:web
npm run dev:customer
npm run dev:api
npm run dev:worker
```

`npm run process:campaigns` is retained as a worker CLI alias and listens to the same BullMQ queue. Set `MESSAGE_MODE=resend` only after reviewing the exact campaign and recipients and intentionally enabling live delivery.

## Backend Verification Terminal (`npm run admin`)

Businesses default to `verificationStatus = PENDING` and only appear in the public `/explore` directory once verified via the local backend CLI (no public admin HTTP endpoints):

```bash
npm run admin -- businesses pending
npm run admin -- businesses verify <businessId>
npm run admin -- businesses reject <businessId> --reason "Missing website details"
npm run admin -- owners inspect <ownerId>
npm run admin -- audit
```

## Checks

```bash
npm test
npm run test:e2e          # set PLAYWRIGHT_PORT=3100 if port 3000 is in use
npm run build
```

CI uses placeholder Supabase configuration and `MESSAGE_MODE=fake`; it never sends real email or SMS.
