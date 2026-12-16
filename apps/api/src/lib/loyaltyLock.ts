import type { prisma } from "@direconnect/db";

// Keep the lock key identical across point adjustments, claims and fulfillment.
export function lockCustomerPoints(
  tx: Pick<typeof prisma, "$executeRaw">,
  customerId: string,
): Promise<number> {
  const key = "loyalty:points:" + customerId;
  return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
