import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAdminCommand } from "./adminCommands.ts";

const mocks = {
  businessFindMany: vi.fn(),
  businessFindUnique: vi.fn(),
  businessUpdate: vi.fn(),
  auditLogCreate: vi.fn(),
  auditLogFindMany: vi.fn(),
};

const mockDb = {
  business: {
    findMany: mocks.businessFindMany,
    findUnique: mocks.businessFindUnique,
    update: mocks.businessUpdate,
  },
  adminAuditLog: {
    create: mocks.auditLogCreate,
    findMany: mocks.auditLogFindMany,
  },
} as any;

describe("official backend admin CLI commands", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("requires both keys for consent history", async () => {
    const findMany = vi.fn().mockResolvedValue([{ createdAt: new Date(), emailOptIn: false, origin: "unsubscribe" }]);
    const db = { ...mockDb, consentEvent: { findMany } };
    expect((await runAdminCommand(["consent", "b"], db)).exitCode).toBe(1);
    expect(findMany).not.toHaveBeenCalled();
    const result = await runAdminCommand(["consent", "b", "c"], db);
    expect(result.output).toContain("Opted out  unsubscribe");
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { businessId: "b", customerId: "c" } }));
  });

  it("lists pending businesses", async () => {
    mocks.businessFindMany.mockResolvedValue([
      {
        id: "b1",
        ownerId: "u1",
        name: "Corner Bakery",
        category: "Coffee & Bakery",
        location: "Seattle, WA",
        isPublic: true,
        verificationStatus: "PENDING",
        verifiedAt: null,
        rejectionReason: null,
        createdAt: new Date("2026-06-01T00:00:00.000Z"),
      },
    ]);

    const res = await runAdminCommand(["businesses", "pending"], mockDb);

    expect(res.exitCode).toBe(0);
    expect(res.output).toContain("[PENDING] Corner Bakery (b1)");
    expect(mocks.businessFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { verificationStatus: "PENDING" },
      }),
    );
  });

  it("verifies a business and records an audit log entry", async () => {
    mocks.businessFindUnique.mockResolvedValue({
      id: "b1",
      name: "Corner Bakery",
      ownerId: "u1",
      verificationStatus: "PENDING",
    });
    mocks.businessUpdate.mockResolvedValue({ id: "b1" });
    mocks.auditLogCreate.mockResolvedValue({ id: "log1" });

    const res = await runAdminCommand(
      ["businesses", "verify", "b1", "--by", "junjie"],
      mockDb,
    );

    expect(res.exitCode).toBe(0);
    expect(res.output).toContain('Verified business "Corner Bakery" (b1) by junjie.');
    expect(mocks.businessUpdate).toHaveBeenCalledWith({
      where: { id: "b1" },
      data: expect.objectContaining({
        verificationStatus: "VERIFIED",
        verifiedBy: "junjie",
        rejectionReason: null,
      }),
    });
    expect(mocks.auditLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actor: "junjie",
        action: "VERIFY_BUSINESS",
        targetId: "b1",
      }),
    });
  });

  it("requires --reason when rejecting a business and writes audit log", async () => {
    const missingReason = await runAdminCommand(["businesses", "reject", "b1"], mockDb);
    expect(missingReason.exitCode).toBe(1);
    expect(mocks.businessUpdate).not.toHaveBeenCalled();

    mocks.businessFindUnique.mockResolvedValue({
      id: "b1",
      name: "Spam Shop",
      verificationStatus: "PENDING",
    });
    mocks.businessUpdate.mockResolvedValue({ id: "b1" });
    mocks.auditLogCreate.mockResolvedValue({ id: "log2" });

    const res = await runAdminCommand(
      ["businesses", "reject", "b1", "--reason", "Unverified website", "--by", "junjie"],
      mockDb,
    );

    expect(res.exitCode).toBe(0);
    expect(mocks.businessUpdate).toHaveBeenCalledWith({
      where: { id: "b1" },
      data: expect.objectContaining({
        verificationStatus: "REJECTED",
        rejectionReason: "Unverified website",
      }),
    });
    expect(mocks.auditLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "REJECT_BUSINESS",
        targetId: "b1",
      }),
    });
  });

  it("inspects an owner account and lists audit logs", async () => {
    mocks.businessFindMany.mockResolvedValue([
      {
        id: "b1",
        name: "Corner Bakery",
        verificationStatus: "VERIFIED",
        isPublic: true,
        createdAt: new Date("2026-06-01T00:00:00.000Z"),
        _count: { customers: 12, campaigns: 2, rewards: 3 },
      },
    ]);

    const inspectRes = await runAdminCommand(["owners", "inspect", "u1"], mockDb);
    expect(inspectRes.exitCode).toBe(0);
    expect(inspectRes.output).toContain("customers: 12, campaigns: 2, rewards: 3");

    mocks.auditLogFindMany.mockResolvedValue([
      {
        id: "log1",
        actor: "junjie",
        action: "VERIFY_BUSINESS",
        targetType: "Business",
        targetId: "b1",
        details: 'Verified "Corner Bakery"',
        createdAt: new Date("2026-06-02T00:00:00.000Z"),
      },
    ]);

    const auditRes = await runAdminCommand(["audit", "--limit", "5"], mockDb);
    expect(auditRes.exitCode).toBe(0);
    expect(auditRes.output).toContain("VERIFY_BUSINESS");
  });
});
