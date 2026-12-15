import type { Business } from "./types";

export type BusinessFormValues = {
  name: string;
  description: string;
  category: string;
  location: string;
  isPublic: boolean;
  email: string;
  phone: string;
  website: string;
};

export function businessFormValues(business?: Business | null): BusinessFormValues {
  return {
    name: business?.name ?? "",
    description: business?.description ?? "",
    category: business?.category ?? "",
    location: business?.location ?? "",
    isPublic: business?.isPublic ?? true,
    email: business?.email ?? "",
    phone: business?.phone ?? "",
    website: business?.website ?? "",
  };
}

export function businessPayload(values: BusinessFormValues): BusinessFormValues {
  return {
    name: values.name.trim(),
    description: values.description.trim(),
    category: values.category.trim(),
    location: values.location.trim(),
    isPublic: values.isPublic,
    email: values.email.trim(),
    phone: values.phone.trim(),
    website: values.website.trim(),
  };
}
