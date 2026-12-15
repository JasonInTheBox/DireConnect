import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { customerRouter } from "./routes/customer.js";
import { businessRouter } from "./routes/business.js";
import { campaignRouter } from "./routes/campaign.js";
import { unsubscribeRouter } from "./routes/unsubscribe.js";
import { keepaliveRouter } from "./routes/keepalive.js";
import { resendWebhookRouter } from "./routes/webhooks.js";
import { publicSubscribeRouter } from "./routes/publicSubscribe.js";
import { portalRouter } from "./routes/portal.js";
import { loyaltyRouter } from "./routes/loyalty.js";
import { directoryRouter } from "./routes/directory.js";
import { initSentry, Sentry } from "./lib/sentry.js";

initSentry();

const app = express();

// Render sits one proxy in front, so the client IP is the first hop (rate limits key on it).
app.set("trust proxy", 1);
app.disable("x-powered-by");
// A JSON-only API: helmet's defaults (HSTS, nosniff, frame-deny, a locked-down CSP) fit as they are.
app.use(helmet());

const allowedOrigins = new Set([
  ...(process.env.CLIENT_URL ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean),
  ...(process.env.NODE_ENV === "production"
    ? []
    : ["http://localhost:3000", "http://localhost:3001"]),
]);

app.use(
    cors({ 
        origin(origin, callback) {
            if (!origin || allowedOrigins.has(origin)) {
                callback(null, true);
                return;
            }

            callback(null, false);
        },
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
        exposedHeaders: ["X-Total-Count"],
    })
);

// Resend webhooks need the raw JSON body for HMAC signature verification.
app.use("/api/webhooks/resend", resendWebhookRouter);

app.use(express.json({ limit: "100kb" }));

// shortcut: in-memory counters per API instance; move to a Redis store if the API scales out.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});
// Public directory runs ILIKE searches across business profiles; keep a tighter budget.
const directoryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});
// Prevent mass-enrollment spam across businesses.
const enrollmentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});
const unsubscribeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});


app.get("/health", (_req, res) => {
    res.json({ 
        status: "ok",
        service: "direconnect-api",
        timestamp: new Date().toISOString(),
    });
});

// Authenticated by its own shared bearer token (no Supabase user), for the daily keep-alive ping.
app.use("/api", apiLimiter);
app.use("/api/keepalive", keepaliveRouter);

app.use("/api/businesses", businessRouter);
app.use("/api/businesses/:businessId/customers", customerRouter);
app.use("/api/businesses/:businessId/campaigns", campaignRouter);
app.use("/api/businesses/:businessId", loyaltyRouter);
app.use("/api/unsubscribe", unsubscribeLimiter, unsubscribeRouter);
app.use("/api/public/businesses", unsubscribeLimiter, publicSubscribeRouter);
app.use("/api/directory", directoryLimiter, directoryRouter);
app.post("/api/portal/enrollments/:businessId", enrollmentLimiter);
app.use("/api/portal", portalRouter);

// Convert body-parser client errors (malformed JSON, payload too large) to 4xx
// before Sentry so invalid client input does not produce 500s or error noise.
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const bodyErr = err as { type?: unknown; status?: unknown } | null;
    if (bodyErr?.type === "entity.parse.failed" || bodyErr?.status === 400) {
      return res.status(400).json({ error: "Invalid JSON body" });
    }
    if (bodyErr?.type === "entity.too.large" || bodyErr?.status === 413) {
      return res.status(413).json({ error: "Request body too large" });
    }
    return next(err);
  },
);

Sentry.setupExpressErrorHandler(app);

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error(err);

    res.status(500).json({
      error: "Internal server error",
    });
  },
);


export { app };
