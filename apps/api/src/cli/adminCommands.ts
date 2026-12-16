import os from "node:os";
import { prisma } from "@direconnect/db";

export interface AdminCommandResult {
  exitCode: number;
  output: string;
}

const VALID_STATUSES = new Set(["PENDING", "VERIFIED", "REJECTED"]);

function getFlagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1 || index + 1 >= args.length) return undefined;
  return args[index + 1];
}

function defaultActor(): string {
  return process.env.DIRECONNECT_ADMIN_ACTOR?.trim() || os.userInfo().username || "operator";
}

export function formatHelp(): string {
  return [
    "DireConnect Official Backend Verification Terminal",
    "",
    "Usage: npm run admin -- <command> [args]",
    "",
    "Commands:",
    "  businesses pending                                   List businesses awaiting verification",
    "  businesses list [--status PENDING|VERIFIED|REJECTED] List businesses (optionally filtered)",
    "  businesses verify <businessId> [--by <operator>]     Verify a business for public directory",
    "  businesses reject <businessId> --reason \"...\" [--by <operator>]",
    "                                                       Reject a business registration",
    "  owners inspect <ownerId>                             Inspect an owner account & its businesses",
    "  audit [--limit <n>]                                  Show recent admin verification audit log",
    "  consent <businessId> <customerId>                    Show the latest 100 email consent changes",
    "  operations                                           Show delivery and enrollment activity",
    "  help                                                 Show this help message",
  ].join("\n");
}

export async function runAdminCommand(
  argv: string[],
  db: typeof prisma = prisma,
): Promise<AdminCommandResult> {
  const [group, subcommand, ...rest] = argv;

  if (!group || group === "help" || group === "--help" || group === "-h") {
    return { exitCode: 0, output: formatHelp() };
  }

  if (group === "consent") {
    const customerId = rest[0];
    if (!subcommand || !customerId) {
      return { exitCode: 1, output: "Usage: consent <businessId> <customerId>" };
    }
    const events = await db.consentEvent.findMany({
      where: { businessId: subcommand, customerId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return {
      exitCode: 0,
      output: events.map(e =>
        `${e.createdAt.toISOString()}  ${e.emailOptIn ? "Opted in" : "Opted out"}  ${e.origin}`
      ).join("\n") || "No recorded consent events.",
    };
  }

  if (group === "operations") {
    const hour = new Date(Date.now() - 3600000);
    const [unpublished, sending, failures, enrollments, complaints] = await Promise.all([
      db.campaign.count({ where: { status: "QUEUED", claimedAt: null, enqueuedAt: null,
        attemptId: { not: null }, updatedAt: { lt: new Date(Date.now() - 60000) } } }),
      db.campaign.count({ where: { status: "QUEUED", claimedAt: { not: null } } }),
      db.messageLog.count({ where: { status: "FAILED", updatedAt: { gte: hour } } }),
      db.customer.count({ where: { createdAt: { gte: hour } } }),
      db.emailSuppression.count({ where: { createdAt: { gte: hour } } }),
    ]);
    return { exitCode: 0, output: [
      `Awaiting queue acknowledgement over one minute: ${unpublished}`,
      `Sending: ${sending}`,
      `Last hour: ${failures} failed or skipped deliveries, ${enrollments} new customers, ${complaints} new suppressions`,
    ].join("\n") };
  }

  if (group === "businesses") {
    if (subcommand === "pending" || subcommand === "list") {
      const statusFlag =
        subcommand === "pending"
          ? "PENDING"
          : getFlagValue(rest, "--status")?.toUpperCase();

      if (statusFlag && !VALID_STATUSES.has(statusFlag)) {
        return {
          exitCode: 1,
          output: `Invalid --status "${statusFlag}". Use PENDING, VERIFIED, or REJECTED.`,
        };
      }

      const businesses = await db.business.findMany({
        where: statusFlag ? { verificationStatus: statusFlag as "PENDING" | "VERIFIED" | "REJECTED" } : {},
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          ownerId: true,
          name: true,
          category: true,
          location: true,
          isPublic: true,
          verificationStatus: true,
          verifiedAt: true,
          rejectionReason: true,
          createdAt: true,
        },
      });

      if (businesses.length === 0) {
        return {
          exitCode: 0,
          output: statusFlag
            ? `No businesses with status ${statusFlag}.`
            : "No businesses found.",
        };
      }

      const lines = [
        `Found ${businesses.length} business(es)${statusFlag ? ` [${statusFlag}]` : ""}:`,
        ...businesses.map((b) => {
          const meta = [b.category, b.location].filter(Boolean).join(" · ");
          const reason = b.rejectionReason ? ` | reason: ${b.rejectionReason}` : "";
          return `- [${b.verificationStatus}] ${b.name} (${b.id}) | owner: ${b.ownerId} | public: ${b.isPublic}${meta ? ` | ${meta}` : ""}${reason}`;
        }),
      ];
      return { exitCode: 0, output: lines.join("\n") };
    }

    if (subcommand === "verify") {
      const businessId = rest[0];
      if (!businessId || businessId.startsWith("--")) {
        return { exitCode: 1, output: "Usage: businesses verify <businessId> [--by <operator>]" };
      }

      const actor = getFlagValue(rest, "--by")?.trim() || defaultActor();
      const existing = await db.business.findUnique({
        where: { id: businessId },
        select: { id: true, name: true, ownerId: true, verificationStatus: true },
      });

      if (!existing) {
        return { exitCode: 1, output: `Business not found: ${businessId}` };
      }

      const now = new Date();
      await db.business.update({
        where: { id: businessId },
        data: {
          verificationStatus: "VERIFIED",
          verifiedAt: now,
          verifiedBy: actor,
          rejectionReason: null,
        },
      });

      await db.adminAuditLog.create({
        data: {
          actor,
          action: "VERIFY_BUSINESS",
          targetType: "Business",
          targetId: businessId,
          details: `Verified "${existing.name}" (previous status: ${existing.verificationStatus})`,
        },
      });

      return {
        exitCode: 0,
        output: `Verified business "${existing.name}" (${businessId}) by ${actor}.`,
      };
    }

    if (subcommand === "reject") {
      const businessId = rest[0];
      const reason = getFlagValue(rest, "--reason")?.trim();
      if (!businessId || businessId.startsWith("--") || !reason) {
        return {
          exitCode: 1,
          output: 'Usage: businesses reject <businessId> --reason "<reason>" [--by <operator>]',
        };
      }

      const actor = getFlagValue(rest, "--by")?.trim() || defaultActor();
      const existing = await db.business.findUnique({
        where: { id: businessId },
        select: { id: true, name: true, verificationStatus: true },
      });

      if (!existing) {
        return { exitCode: 1, output: `Business not found: ${businessId}` };
      }

      await db.business.update({
        where: { id: businessId },
        data: {
          verificationStatus: "REJECTED",
          verifiedAt: null,
          verifiedBy: actor,
          rejectionReason: reason,
        },
      });

      await db.adminAuditLog.create({
        data: {
          actor,
          action: "REJECT_BUSINESS",
          targetType: "Business",
          targetId: businessId,
          details: `Rejected "${existing.name}": ${reason}`,
        },
      });

      return {
        exitCode: 0,
        output: `Rejected business "${existing.name}" (${businessId}) by ${actor}. Reason: ${reason}`,
      };
    }
  }

  if (group === "owners" && subcommand === "inspect") {
    const ownerId = rest[0];
    if (!ownerId) {
      return { exitCode: 1, output: "Usage: owners inspect <ownerId>" };
    }

    const businesses = await db.business.findMany({
      where: { ownerId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        verificationStatus: true,
        isPublic: true,
        createdAt: true,
        _count: {
          select: {
            customers: true,
            campaigns: true,
            rewards: true,
          },
        },
      },
    });

    if (businesses.length === 0) {
      return { exitCode: 0, output: `No businesses found for owner ${ownerId}.` };
    }

    const lines = [
      `Owner ${ownerId} owns ${businesses.length} business(es):`,
      ...businesses.map(
        (b) =>
          `- [${b.verificationStatus}] ${b.name} (${b.id}) | public: ${b.isPublic} | customers: ${b._count.customers}, campaigns: ${b._count.campaigns}, rewards: ${b._count.rewards}`,
      ),
    ];
    return { exitCode: 0, output: lines.join("\n") };
  }

  if (group === "audit") {
    const rawLimit = getFlagValue([subcommand, ...rest].filter(Boolean) as string[], "--limit");
    const limit = rawLimit ? Math.min(100, Math.max(1, Number(rawLimit) || 20)) : 20;

    const logs = await db.adminAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    if (logs.length === 0) {
      return { exitCode: 0, output: "No admin audit log entries yet." };
    }

    const lines = [
      `Latest ${logs.length} admin audit event(s):`,
      ...logs.map(
        (l) =>
          `- ${l.createdAt.toISOString()} | ${l.actor} | ${l.action} | ${l.targetType}:${l.targetId}${l.details ? ` | ${l.details}` : ""}`,
      ),
    ];
    return { exitCode: 0, output: lines.join("\n") };
  }

  return {
    exitCode: 1,
    output: `Unknown command: ${argv.join(" ")}\n\n${formatHelp()}`,
  };
}
