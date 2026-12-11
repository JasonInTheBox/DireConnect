"use client";

import { useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/state";
import { useToast } from "@/components/ui/toast";
import { ApiError, apiFetch } from "@/lib/apiClient";
import { parseCustomersCsv, type CsvParseResult } from "@/lib/customerCsv";
import { pluralize } from "@/lib/format";

export function CsvImportDialog({
  open,
  businessId,
  onClose,
  onImported,
}: {
  open: boolean;
  businessId: string;
  onClose: () => void;
  onImported: () => void;
}) {
  const toast = useToast();
  const [parsed, setParsed] = useState<CsvParseResult | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetAndClose() {
    if (importing) {
      return;
    }
    setParsed(null);
    setFileName(null);
    setError(null);
    onClose();
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = event.target.files?.[0];
    if (!file) {
      setParsed(null);
      setFileName(null);
      return;
    }
    setFileName(file.name);
    const text = await file.text();
    const result = parseCustomersCsv(text);
    setParsed(result);
  }

  async function handleImport() {
    if (!parsed || parsed.rows.length === 0 || importing) {
      return;
    }
    if (parsed.rows.length > 500) {
      setError("Import up to 500 customers at a time.");
      return;
    }

    setImporting(true);
    setError(null);
    try {
      const response = await apiFetch<{ importedCount: number; skippedDuplicates?: number }>(
        `/api/businesses/${businessId}/customers/import`,
        {
          method: "POST",
          body: { customers: parsed.rows },
        },
      );
      const skipped = response.skippedDuplicates ?? 0;
      if (response.importedCount === 0 && skipped > 0) {
        toast.success(`Skipped ${pluralize(skipped, "duplicate email")} — no new customers added`);
      } else if (skipped > 0) {
        toast.success(
          `Imported ${pluralize(response.importedCount, "customer")} (${pluralize(skipped, "duplicate")} skipped)`,
        );
      } else {
        toast.success(`Imported ${pluralize(response.importedCount, "customer")}`);
      }
      setParsed(null);
      setFileName(null);
      onImported();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not import customers. Try again.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={resetAndClose}
      title="Import customers from CSV"
      description="Upload a CSV with a firstName column. Optional columns: lastName, email, phone, emailOptIn, smsOptIn, notes."
      dismissible={!importing}
    >
      <div className="space-y-4">
        <p className="rounded-control border border-line bg-sunken px-3 py-2 text-xs text-muted">
          Consent is never assumed: only rows with <code>emailOptIn</code> set to <code>true</code>{" "}
          or <code>yes</code> will be opted in to email campaigns.
        </p>

        <div>
          <label className="block text-[13px] font-medium text-ink">
            CSV file
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              disabled={importing}
              className="mt-1.5 block w-full text-sm text-ink file:mr-3 file:rounded-control file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-ink hover:file:bg-sunken"
            />
          </label>
          {fileName ? <p className="mt-1 text-xs text-muted">Selected: {fileName}</p> : null}
        </div>

        {parsed ? (
          <div className="space-y-2 rounded-control border border-line bg-surface p-3 text-sm">
            <p className="font-medium text-ink">
              Ready to import {pluralize(parsed.rows.length, "customer")}
              {parsed.errors.length > 0
                ? ` (${pluralize(parsed.errors.length, "row")} skipped)`
                : ""}
            </p>
            {parsed.errors.length > 0 ? (
              <ul className="max-h-32 list-disc space-y-1 overflow-y-auto pl-5 text-xs text-danger">
                {parsed.errors.slice(0, 10).map((issue) => (
                  <li key={`${issue.line}-${issue.message}`}>
                    Line {issue.line}: {issue.message}
                  </li>
                ))}
                {parsed.errors.length > 10 ? (
                  <li>And {parsed.errors.length - 10} more…</li>
                ) : null}
              </ul>
            ) : null}
          </div>
        ) : null}

        {error ? <FormError message={error} /> : null}

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={resetAndClose} disabled={importing}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleImport}
            loading={importing}
            disabled={!parsed || parsed.rows.length === 0}
          >
            {parsed && parsed.rows.length > 0
              ? `Import ${pluralize(parsed.rows.length, "customer")}`
              : "Import"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
