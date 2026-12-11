import { z } from "zod";

const sendAtSchema = z
    .string()
    .refine((value) => value === "" || !Number.isNaN(Date.parse(value)), {
        message: "Scheduled send time must be a valid date",
    })
    .optional();

const targetTagsSchema = z
    .array(z.string().trim().min(1).max(32))
    .max(20, "Keep up to 20 target tags")
    .optional();

export const createCampaignSchema = z.object({
    title: z.string().trim().min(1, "Campaign title is required").max(200, "Keep campaign title under 200 characters"),
    message: z.string().trim().min(1, "Message is required").max(10000, "Keep campaign message under 10,000 characters"),
    channel: z.enum(["EMAIL", "SMS"]),
    sendAt: sendAtSchema,
    targetAudience: z.enum(["ALL", "EMAIL_OPTED_IN", "SMS_OPTED_IN"]).optional(),
    targetTags: targetTagsSchema,
});

export const updateCampaignSchema = createCampaignSchema;

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;
export type UpdateCampaignInput = z.infer<typeof updateCampaignSchema>;
