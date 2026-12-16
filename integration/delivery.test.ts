import { randomUUID } from "node:crypto";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { prisma } from "@direconnect/db";
import { app } from "../apps/api/src/app";
import { runAdminCommand } from "../apps/api/src/cli/adminCommands";
import {
  closeCampaignQueue,
  getCampaignQueue,
} from "../apps/api/src/lib/campaignQueue";
import { processCampaignJob } from "../apps/worker/src/campaignWorker";

const getUser = vi.hoisted(() => vi.fn());
vi.mock("../apps/api/src/lib/supabase.js", () => ({
  supabase: { auth: { getUser } },
}));

it("checks every application table against both REST roles", async () => {
  const tables = await prisma.$queryRaw<
    { tablename: string; rowsecurity: boolean; exposed: boolean }[]
  >`
    SELECT tablename, rowsecurity,
      has_table_privilege('anon', format('public.%I', tablename), 'SELECT,INSERT,UPDATE,DELETE')
      OR has_table_privilege('authenticated', format('public.%I', tablename), 'SELECT,INSERT,UPDATE,DELETE') AS exposed
    FROM pg_tables WHERE schemaname = 'public'`;
  expect(tables.length).toBeGreaterThanOrEqual(13);
  expect(tables.filter((t) => !t.rowsecurity || t.exposed)).toEqual([]);
});

it("enrolls a verified user, queues a real Redis job, sends once and records the unsubscribe", async () => {
  const ownerId = randomUUID();
  const userId = randomUUID();
  const email = userId + "@example.test";
  getUser.mockImplementation(async (token) => ({
    data: {
      user: {
        id: token === "owner" ? ownerId : userId,
        email,
        confirmed_at: "2025-01-01",
        email_confirmed_at: token === "phone" ? null : "2025-01-01",
      },
    },
    error: null,
  }));
  const business = await prisma.business.create({
    data: {
      ownerId,
      name: "Test",
      isPublic: true,
      verificationStatus: "VERIFIED",
    },
  });
  const businessId = business.id;
  const enroll = "/api/portal/enrollments/" + businessId;
  const queue = getCampaignQueue();
  try {
    await request(app)
      .post(enroll)
      .set("Authorization", "Bearer phone")
      .send({ emailOptIn: true })
      .expect(403);
    expect(await prisma.customer.count({ where: { businessId } })).toBe(0);
    await request(app)
      .post(enroll)
      .set("Authorization", "Bearer customer")
      .send({ emailOptIn: true })
      .expect(201);
    const duplicate = await prisma.customer.createMany({
      data: [
        {
          ownerId,
          businessId,
          firstName: "Duplicate",
          email: " " + email.toUpperCase() + " ",
        },
      ],
      skipDuplicates: true,
    });
    expect(duplicate.count).toBe(0);
    const campaign = await prisma.campaign.create({
      data: {
        ownerId,
        businessId,
        title: "Test",
        message: "Hello",
        channel: "EMAIL",
      },
    });
    await request(app)
      .post(
        "/api/businesses/" +
          businessId +
          "/campaigns/" +
          campaign.id +
          "/queue",
      )
      .set("Authorization", "Bearer owner")
      .expect(200);
    const jobs = await queue.getWaiting();
    const job = jobs.find((j) => j.data.campaignId === campaign.id);
    expect(job).toBeDefined();
    const sender = vi.fn(async (_input: { recipient: string; unsubscribeLink?: string }) => {
      // Once delivery has started, the API must never promise cancellation.
      await request(app)
        .post(`/api/businesses/${businessId}/campaigns/${campaign.id}/cancel`)
        .set("Authorization", "Bearer owner")
        .expect(409);
      return { success: true, providerMessageId: randomUUID() };
    });
    const result = await processCampaignJob(job!.data, {
      messageSender: sender,
    });
    expect(result).toMatchObject({ processed: true, sentCount: 1 });
    await processCampaignJob(job!.data, { messageSender: sender });
    await job!.remove();
    expect(sender).toHaveBeenCalledTimes(1);
    expect(sender.mock.calls[0][0].recipient).toBe(email);
    const { pathname } = new URL(sender.mock.calls[0][0].unsubscribeLink!);
    await request(app).post(pathname).expect(200);
    const customer = await prisma.customer.findFirstOrThrow({
      where: { businessId },
    });
    expect(customer.emailOptIn).toBe(false);
    expect(
      await prisma.consentEvent.findMany({
        where: { businessId },
        orderBy: { createdAt: "asc" },
      }),
    ).toMatchObject([
      { origin: "portal", emailOptIn: true },
      { origin: "unsubscribe", emailOptIn: false },
    ]);
    const saved = await prisma.campaign.findUniqueOrThrow({
      where: { id: campaign.id },
    });
    expect(saved.attemptHistory).toMatchObject([
      { event: "queued" },
      { event: "started" },
      { event: "sent" },
    ]);
    expect((await runAdminCommand(["operations"])).output).toContain(
      "Sending: 0",
    );
    expect(
      (await runAdminCommand(["consent", businessId, customer.id])).output,
    ).toContain("Opted out  unsubscribe");
  } finally {
    await closeCampaignQueue();
    await prisma.business.delete({ where: { id: businessId } });
    await prisma.emailReservation.deleteMany({ where: { ownerId } });
    await prisma.consentEvent.deleteMany({ where: { businessId } });
  }
});
