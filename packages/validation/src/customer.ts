import { z } from "zod";

const tagsSchema = z
    .array(z.string().trim().min(1).max(32, "Keep each tag under 32 characters"))
    .max(20, "Keep up to 20 tags")
    .transform((tags) => {
        const seen = new Set<string>();
        const unique: string[] = [];
        for (const tag of tags) {
            const key = tag.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                unique.push(tag);
            }
        }
        return unique;
    })
    .optional();

export const createCustomerSchema = z.object({
    firstName: z.string().trim().min(1, "First name is required").max(100, "Keep first name under 100 characters"),
    lastName: z.string().trim().max(100, "Keep last name under 100 characters").optional(),
    email: z.string().trim().email().max(254).optional().or(z.literal("")),
    phone: z.string().trim().max(40, "Keep phone number under 40 characters").optional(),
    notes: z.string().max(2000, "Keep notes under 2,000 characters").optional(),
    tags: tagsSchema,
    emailOptIn: z.boolean().optional(),
    smsOptIn: z.boolean().optional(),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
