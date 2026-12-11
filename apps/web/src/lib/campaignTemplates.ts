export type CampaignStarterTemplate = {
  id: string;
  label: string;
  message: string;
};

export const CAMPAIGN_STARTER_TEMPLATES: readonly CampaignStarterTemplate[] = [
  {
    id: "weekend-special",
    label: "Weekend special",
    message:
      "Hi {{firstName}},\n\nStop by {{businessName}} this weekend for our latest special—available while supplies last.\n\nReply to this email if you’d like us to set anything aside for you!",
  },
  {
    id: "holiday-hours",
    label: "Holiday hours",
    message:
      "Hi {{firstName}},\n\nA quick note about our upcoming holiday hours at {{businessName}}:\n\n• Friday: Open 8am–4pm\n• Saturday: Closed\n• Sunday: Back to regular hours\n\nHope to see you soon!",
  },
  {
    id: "new-arrival",
    label: "New arrival",
    message:
      "Hi {{firstName}},\n\nWe just added something new at {{businessName}} and wanted our regulars to be the first to know.\n\nCome try it out this week and let us know what you think!",
  },
];

/** Mirrors the worker's token replacement for realistic live previews. */
export function personalizePreview(
  text: string,
  vars: { firstName?: string; businessName: string },
): string {
  const firstName = vars.firstName?.trim() || "there";
  const businessName = vars.businessName.trim();
  return text
    .replace(/\{\{\s*firstName\s*\}\}/gi, firstName)
    .replace(/\{\{\s*businessName\s*\}\}/gi, businessName);
}
