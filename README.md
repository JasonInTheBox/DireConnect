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
- **Customer Portal & Public Directory (`apps/customer`)**: Separate Next.js customer app mounted at `/customer` via Next.js Multi-Zones — public `/customer/explore` verified business directory with search/categories, QR-scannable storefronts with live balance preview, enrolled businesses dashboard with two-way & bulk email subscription toggles, per-business loyalty cards, 6-character alphanumeric claim codes with bottom auto-dismissing toasts, rich reward details (exclusions, end dates, usage terms, per-customer limits), and dedicated `/rewards` & paginated `/activities` sub-pages
- **Business Loyalty Console (`apps/web`)**: Point rewards catalog with details modal and dedicated `/loyalty/rewards` sub-page, fast counter quick-award bar with View Transitions when switching customers, 6-char claim-code fulfillment, printable Counter Sign-Up QR Poster, unread sidebar badge, and dedicated paginated `/loyalty/activities` and `/loyalty/notifications` sub-pages
- **Campaigns & Pagination**: Business campaigns list with status filtering, search, and configurable pagination (`10`, `25`, `50`, `100` per page, defaulting to `10`)
- **Operations & Verification**: Backend Admin Verification CLI (`npm run admin`), Sentry error reporting, GitHub Actions CI & Playwright E2E checks (business + customer), and a `/api/keepalive` endpoint for free-tier services

## Live Portal Links (Single Domain via Multi-Zones)

| Surface | Production URL | Local Dev URL |
| --- | --- | --- |
| Business Console Login | https://direconnect.app/business/login (or https://direconnect.app/login) | `http://localhost:3000/business/login` |
| Public Business Directory | https://direconnect.app/customer/explore | `http://localhost:3000/customer/explore` |
| Customer Portal Login | https://direconnect.app/customer/login | `http://localhost:3000/customer/login` |
| Customer Sign Up | https://direconnect.app/customer/signup | `http://localhost:3000/customer/signup` |
| Customer Portal (Direct App) | https://dire-connect-hyqs.vercel.app/customer/explore | `http://localhost:3001/customer/explore` |

## Architecture & Services

![DireConnect Full-Stack Architecture](docs/architecture.jpg)

| Concern | Service |
| --- | --- |
| Business Frontend (`apps/web`) | Next.js (App Router) on Vercel — Business Console + Multi-Zones proxy for `/customer/*` |
| Customer Frontend (`apps/customer`) | Next.js (App Router, `basePath: "/customer"`) on Vercel (port `3001` locally) |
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

Before starting, follow the [database setup and upgrade guide](docs/SECURITY-UPGRADE.md). Public signup links now require a listed, verified business and a verified customer portal account. The guide also covers consent history, campaign monitoring and disposable integration tests.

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
npm run test:e2e          # Business Playwright E2E (set PLAYWRIGHT_PORT=3100 if port 3000 is in use)
npm run test:e2e:customer # Customer Portal Playwright E2E (set PLAYWRIGHT_CUSTOMER_PORT=3101 if port 3001 is in use)
npm run build
```

CI uses placeholder Supabase configuration and `MESSAGE_MODE=fake`; it never sends real email or SMS.
