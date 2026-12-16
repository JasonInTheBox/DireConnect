import { describe, expect, it } from "vitest";
import {
  createPointTransactionSchema,
  createRewardSchema,
  updatePortalSubscriptionSchema,
  updateRewardSchema,
} from "./loyalty.js";

describe("loyalty validation schemas", () => {
  it("validates portal subscription updates", () => {
    expect(updatePortalSubscriptionSchema.safeParse({ emailOptIn: false }).success).toBe(true);
    expect(updatePortalSubscriptionSchema.safeParse({ emailOptIn: true }).success).toBe(true);
    expect(updatePortalSubscriptionSchema.safeParse({ emailOptIn: "yes" }).success).toBe(false);
  });

  it("validates reward creation and updates including optional details", () => {
    const created = createRewardSchema.safeParse({
      title: "Free Espresso",
      description: "Any single espresso drink",
      exclusions: "Excludes seasonal specials",
      terms: "In-store only, one per visit",
      expiresAt: "2027-12-31",
      maxRedemptionsPerCustomer: 2,
      pointsRequired: 100,
    });
    expect(created.success).toBe(true);
    if (created.success) {
      expect(created.data.isActive).toBe(true);
      expect(created.data.exclusions).toBe("Excludes seasonal specials");
      expect(created.data.maxRedemptionsPerCustomer).toBe(2);
    }

    expect(
      createRewardSchema.safeParse({ title: "Free Espresso", pointsRequired: 0 }).success,
    ).toBe(false);
    expect(
      createRewardSchema.safeParse({
        title: "Free Espresso",
        pointsRequired: 50,
        maxRedemptionsPerCustomer: 0,
      }).success,
    ).toBe(false);
    expect(
      createRewardSchema.safeParse({
        title: "Free Espresso",
        pointsRequired: 50,
        expiresAt: "not-a-date",
      }).success,
    ).toBe(false);

    expect(updateRewardSchema.safeParse({}).success).toBe(false);
    expect(updateRewardSchema.safeParse({ isActive: false }).success).toBe(true);
  });

  it("enforces signed point rules per transaction type", () => {
    expect(
      createPointTransactionSchema.safeParse({
        points: 25,
        type: "EARN",
        reason: "Coffee purchase",
      }).success,
    ).toBe(true);

    expect(
      createPointTransactionSchema.safeParse({
        points: -10,
        type: "EARN",
        reason: "Invalid negative earn",
      }).success,
    ).toBe(false);

    expect(
      createPointTransactionSchema.safeParse({
        points: -100,
        type: "REDEEM",
        reason: "Redeemed Free Espresso",
      }).success,
    ).toBe(true);

    expect(
      createPointTransactionSchema.safeParse({
        points: 100,
        type: "REDEEM",
        reason: "Invalid positive redeem",
      }).success,
    ).toBe(false);

    expect(
      createPointTransactionSchema.safeParse({
        points: 0,
        type: "ADJUST",
        reason: "Zero adjustment",
      }).success,
    ).toBe(false);
  });
});
