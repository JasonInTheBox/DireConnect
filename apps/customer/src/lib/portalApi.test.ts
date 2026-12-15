import { describe, expect, it } from "vitest";
import { computeRewardProgress, formatPoints } from "./portalApi";

describe("customer portal helpers", () => {
  it("computes reward progress accurately", () => {
    expect(computeRewardProgress(0, 100)).toEqual({
      percent: 0,
      remaining: 100,
      unlocked: false,
    });

    expect(computeRewardProgress(75, 100)).toEqual({
      percent: 75,
      remaining: 25,
      unlocked: false,
    });

    expect(computeRewardProgress(150, 100)).toEqual({
      percent: 100,
      remaining: 0,
      unlocked: true,
    });

    expect(computeRewardProgress(-20, 100)).toEqual({
      percent: 0,
      remaining: 100,
      unlocked: false,
    });
  });

  it("formats points with locale separators", () => {
    expect(formatPoints(0)).toBe("0");
    expect(formatPoints(1250)).toBe("1,250");
  });
});
