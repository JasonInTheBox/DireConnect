import { prisma } from "@direconnect/db";
import { apiEnv } from "./config/env.js";
import { app } from "./app.js";
import { closeCampaignQueue } from "./lib/campaignQueue.js";

const PORT = apiEnv.port;

const server = app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down API gracefully...`);

  server.close(() => {
    void Promise.allSettled([closeCampaignQueue(), prisma.$disconnect()]).finally(() => {
      process.exit(0);
    });
  });

  // Force exit if connections hang past 10s.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
