-- Upgrade from 527e4a7, once only. Pause API and workers first.
BEGIN;
SET LOCAL search_path = public, pg_catalog;
LOCK TABLE "Customer", "MessageLog" IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Customer" WHERE nullif(trim(email), '') IS NOT NULL
    GROUP BY "businessId", lower(trim(email)) HAVING count(*) > 1
  ) OR EXISTS (
    SELECT 1 FROM "Customer" WHERE "userId" IS NOT NULL
    GROUP BY "businessId", "userId" HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate customer identities. Reconcile per business before upgrading.';
  END IF;
END $$;
UPDATE "Customer" SET email = nullif(lower(trim(email)), '')
WHERE email IS DISTINCT FROM nullif(lower(trim(email)), '');

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "consentOrigin" TEXT;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "attemptHistory" JSONB[] DEFAULT ARRAY[]::JSONB[],
ADD COLUMN     "attemptId" TEXT,
ADD COLUMN     "claimedAt" TIMESTAMP(3),
ADD COLUMN     "enqueuedAt" TIMESTAMP(3),
ADD COLUMN     "retryLogIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "MessageLog" ADD COLUMN     "attemptId" TEXT,
ADD COLUMN     "providerMessageId" TEXT;

-- CreateTable
CREATE TABLE "EmailReservation" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "recipientHash" TEXT NOT NULL,
    "reservedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailSuppression" (
    "recipientHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailSuppression_pkey" PRIMARY KEY ("recipientHash")
);

-- CreateTable
CREATE TABLE "ConsentEvent" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "customerId" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "emailOptIn" BOOLEAN NOT NULL,
    "origin" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConsentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmailReservation_reservedAt_idx" ON "EmailReservation"("reservedAt");

-- CreateIndex
CREATE INDEX "EmailReservation_ownerId_reservedAt_idx" ON "EmailReservation"("ownerId", "reservedAt");

-- CreateIndex
CREATE INDEX "EmailReservation_recipientHash_reservedAt_idx" ON "EmailReservation"("recipientHash", "reservedAt");

-- CreateIndex
CREATE INDEX "ConsentEvent_businessId_customerId_createdAt_idx" ON "ConsentEvent"("businessId", "customerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_businessId_userId_key" ON "Customer"("businessId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_businessId_email_key" ON "Customer"("businessId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "MessageLog_providerMessageId_key" ON "MessageLog"("providerMessageId");

INSERT INTO "EmailReservation" (id, "ownerId", "recipientHash", "reservedAt")
SELECT id, "ownerId", encode(sha256(convert_to(lower(trim(recipient)), 'UTF8')), 'hex'), "updatedAt"
FROM "MessageLog" WHERE channel = 'EMAIL' AND status IN ('PENDING', 'SENT')
AND "updatedAt" > (now() AT TIME ZONE 'UTC') - interval '24 hours';

-- Protect new data immediately, before the repeatable hardening script runs.
ALTER TABLE "EmailReservation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailSuppression" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConsentEvent" ENABLE ROW LEVEL SECURITY;
COMMIT;
