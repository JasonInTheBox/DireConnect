import { emailConsentOf } from "./customers";
import type { Customer } from "./types";

export type CustomerFormValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  notes: string;
  tags?: string;
  emailOptIn: boolean;
};

export function parseTagsInput(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tags.push(trimmed);
    }
  }
  return tags;
}

export function customerFormValues(customer?: Customer | null): CustomerFormValues {
  return {
    firstName: customer?.firstName ?? "",
    lastName: customer?.lastName ?? "",
    email: customer?.email ?? "",
    phone: customer?.phone ?? "",
    notes: customer?.notes ?? "",
    tags: (customer?.tags ?? []).join(", "),
    emailOptIn: customer ? emailConsentOf(customer) === "opted-in" : false,
  };
}

export function validateCustomerForm(values: CustomerFormValues): Record<string, string> {
  return values.firstName.trim() ? {} : { firstName: "Enter a first name." };
}

/**
 * The API replaces every field on PUT, so SMS consent (which this form does not show while
 * SMS is paused) is passed through from the existing customer instead of being reset.
 */
export function customerPayload(
  values: CustomerFormValues,
  existing?: Pick<Customer, "smsOptIn"> | null,
) {
  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    email: values.email.trim(),
    phone: values.phone.trim(),
    notes: values.notes.trim(),
    ...(values.tags !== undefined ? { tags: parseTagsInput(values.tags) } : {}),
    emailOptIn: values.emailOptIn,
    smsOptIn: existing?.smsOptIn ?? false,
  };
}

/** Ticking consent on someone who is not currently opted in re-subscribes them. */
export function needsReconsentWarning(customer?: Customer | null): boolean {
  return Boolean(customer && emailConsentOf(customer) !== "opted-in");
}
