import { z } from "zod";

export const updatePortalSubscriptionSchema = z.object({
  emailOptIn: z.boolean(),
});

const optionalIsoDateSchema = z
  .union([z.string().datetime({ offset: true }), z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal("")])
  .nullable()
  .optional();

export const createRewardSchema = z.object({
  title: z.string().trim().min(1, "Reward title is required").max(120),
  description: z.string().trim().max(500).optional().or(z.literal("")),
  exclusions: z.string().trim().max(500).optional().or(z.literal("")),
  terms: z.string().trim().max(500).optional().or(z.literal("")),
  expiresAt: optionalIsoDateSchema,
  maxRedemptionsPerCustomer: z
    .number()
    .int("Max claims per customer must be a whole number")
    .min(1, "Max claims per customer must be at least 1")
    .max(1_000, "Max claims per customer cannot exceed 1,000")
    .nullable()
    .optional(),
  pointsRequired: z
    .number()
    .int("Points required must be a whole number")
    .min(1, "Points required must be at least 1")
    .max(1_000_000, "Points required cannot exceed 1,000,000"),
  isActive: z.boolean().optional().default(true),
});

export const updateRewardSchema = z
  .object({
    title: z.string().trim().min(1, "Reward title is required").max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    exclusions: z.string().trim().max(500).nullable().optional(),
    terms: z.string().trim().max(500).nullable().optional(),
    expiresAt: optionalIsoDateSchema,
    maxRedemptionsPerCustomer: z
      .number()
      .int("Max claims per customer must be a whole number")
      .min(1, "Max claims per customer must be at least 1")
      .max(1_000, "Max claims per customer cannot exceed 1,000")
      .nullable()
      .optional(),
    pointsRequired: z
      .number()
      .int("Points required must be a whole number")
      .min(1, "Points required must be at least 1")
      .max(1_000_000, "Points required cannot exceed 1,000,000")
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const pointTransactionTypeSchema = z.enum(["EARN", "REDEEM", "ADJUST"]);

export const createPointTransactionSchema = z
  .object({
    points: z
      .number()
      .int("Points must be a whole number")
      .min(-100_000, "Points delta is too small")
      .max(100_000, "Points delta is too large"),
    type: pointTransactionTypeSchema,
    reason: z.string().trim().min(1, "Reason is required").max(240),
  })
  .superRefine((data, ctx) => {
    if (data.type === "EARN" && data.points <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["points"],
        message: "EARN transactions must have a positive points value",
      });
    }
    if (data.type === "REDEEM" && data.points >= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["points"],
        message: "REDEEM transactions must have a negative points value",
      });
    }
    if (data.type === "ADJUST" && data.points === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["points"],
        message: "ADJUST transactions cannot be zero",
      });
    }
  });

export type UpdatePortalSubscriptionInput = z.infer<typeof updatePortalSubscriptionSchema>;
export type CreateRewardInput = z.infer<typeof createRewardSchema>;
export type UpdateRewardInput = z.infer<typeof updateRewardSchema>;
export type CreatePointTransactionInput = z.infer<typeof createPointTransactionSchema>;
