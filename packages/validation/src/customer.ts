import { z } from "zod";

export const createCustomerSchema = z.object({
    firstName: z.string().trim().min(1, "First name is required").max(100, "Keep first name under 100 characters"),
    lastName: z.string().trim().max(100, "Keep last name under 100 characters").optional(),
    email: z.string().trim().email().max(254).optional().or(z.literal("")),
    phone: z.string().trim().max(40, "Keep phone number under 40 characters").optional(),
    notes: z.string().max(2000, "Keep notes under 2,000 characters").optional(),
    emailOptIn: z.boolean().optional(),
    smsOptIn: z.boolean().optional(),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
