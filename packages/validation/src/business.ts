import { z } from "zod";

const websiteSchema = z
    .string()
    .trim()
    .transform((website) => {
        if (!website || /^[a-z][a-z\d+.-]*:\/\//i.test(website)) {
            return website;
        }

        return `https://${website}`;
    })
    .pipe(
        z.union([
            z.literal(""),
            z.string().url().refine((website) => {
                const protocol = new URL(website).protocol;
                return protocol === "http:" || protocol === "https:";
            }, "Website must use HTTP or HTTPS"),
        ]),
    )
    .optional();

export const createBusinessSchema = z.object({
    name: z.string().trim().min(1, "Business name is required").max(120, "Keep business name under 120 characters"),
    description: z.string().trim().max(1000, "Keep description under 1,000 characters").optional(),
    category: z.string().trim().max(60, "Keep category under 60 characters").optional().or(z.literal("")),
    location: z.string().trim().max(120, "Keep location under 120 characters").optional().or(z.literal("")),
    isPublic: z.boolean().optional(),
    email: z.string().trim().email().max(254).optional().or(z.literal("")),
    phone: z.string().trim().max(40, "Keep phone number under 40 characters").optional(),
    website: websiteSchema,
});

export const updateBusinessSchema = createBusinessSchema;

export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;
export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;
