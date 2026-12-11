import { EmailPreview } from "@/components/campaigns/email-preview";
import { TextAreaField } from "@/components/ui/field";
import { CAMPAIGN_STARTER_TEMPLATES } from "@/lib/campaignTemplates";

export function StepMessage({
  title,
  message,
  error,
  businessName,
  onChange,
}: {
  title: string;
  message: string;
  error: string | undefined;
  businessName: string;
  onChange: (value: string) => void;
}) {
  function appendToken(token: string) {
    onChange(message ? `${message}${message.endsWith(" ") || message.endsWith("\n") ? "" : " "}${token}` : token);
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted">Starter templates</p>
          <div className="flex flex-wrap gap-1.5">
            {CAMPAIGN_STARTER_TEMPLATES.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => onChange(template.message)}
                className="rounded-control border border-line-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-sunken"
              >
                {template.label}
              </button>
            ))}
          </div>
        </div>

        <TextAreaField
          label="Message"
          required
          rows={10}
          className="min-h-48"
          hint={`${message.length} characters. Line breaks are kept. Use {{firstName}} or {{businessName}} to personalize.`}
          value={message}
          onChange={(event) => onChange(event.target.value)}
          error={error}
        />

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span>Insert token:</span>
          <button
            type="button"
            onClick={() => appendToken("{{firstName}}")}
            className="rounded-control border border-line bg-sunken px-2 py-0.5 font-mono text-[11px] text-ink hover:border-line-strong"
          >
            {"{{firstName}}"}
          </button>
          <button
            type="button"
            onClick={() => appendToken("{{businessName}}")}
            className="rounded-control border border-line bg-sunken px-2 py-0.5 font-mono text-[11px] text-ink hover:border-line-strong"
          >
            {"{{businessName}}"}
          </button>
        </div>
      </div>

      <EmailPreview businessName={businessName} subject={title} message={message} />
    </div>
  );
}
