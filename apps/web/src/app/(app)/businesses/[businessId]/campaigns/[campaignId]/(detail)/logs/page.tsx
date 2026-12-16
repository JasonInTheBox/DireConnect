"use client";

import { useParams } from "next/navigation";
import { useId, useState } from "react";
import { useCampaign } from "@/components/campaigns/detail/campaign-context";
import { RefreshBar } from "@/components/campaigns/detail/refresh-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { Pagination } from "@/components/ui/pagination";
import { Panel } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/state";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { logStatusMeta, sendLimitNotes } from "@/lib/campaignDetail";
import { paginate } from "@/lib/customers";
import { pluralize } from "@/lib/format";
import { formatDateTime } from "@/lib/schedule";
import type { MessageLog } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { AUTO_REFRESH_MS, shouldAutoRefresh, useAutoRefresh } from "@/lib/useAutoRefresh";
import { useManualRefresh, useReloadFailed } from "@/lib/useRefreshState";

type LogStatusFilter = "all" | MessageLog["status"];

const eventLabels = {
  queued: "Queued", retry: "Retry queued", cancelled: "Cancelled",
  started: "Sending started", failed: "Delivery failed", sent: "Sending completed",
  enqueue_failed: "Queue unavailable",
};

const LOG_FILTER_OPTIONS: Array<{ value: LogStatusFilter; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "SENT", label: "Sent" },
  { value: "FAILED", label: "Failed" },
  { value: "PENDING", label: "Pending" },
];

const LOGS_PAGE_SIZE = 25;

function LogStatus({ status }: { status: MessageLog["status"] }) {
  const meta = logStatusMeta(status);
  return (
    <Badge tone={meta.tone} icon={meta.icon}>
      {meta.label}
    </Badge>
  );
}

function sentAtLabel(log: MessageLog): string {
  return log.sentAt ? formatDateTime(log.sentAt) : "Not sent";
}

export default function CampaignDeliveryLogPage() {
  const { businessId, campaignId } = useParams<{ businessId: string; campaignId: string }>();
  const searchId = useId();
  const { campaign, refetch: refetchCampaign, refreshing: campaignRefreshing } = useCampaign();
  const { data, error, loading, slow, refetch } = useApi<MessageLog[]>(
    `/api/businesses/${businessId}/campaigns/${campaignId}/logs`,
  );
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<LogStatusFilter>("all");
  const [page, setPage] = useState(1);
  const busy = loading || campaignRefreshing;
  const { manual, start } = useManualRefresh(busy);
  const reloadFailed = useReloadFailed(error !== null, loading);

  function refresh() {
    refetch();
    refetchCampaign();
  }

  // Only a click is announced; background reloads stay silent.
  function refreshByUser() {
    // Ignored while a refresh the user started is still running.
    if (start()) {
      refresh();
    }
  }

  // Hooks run before any early return. A tick is skipped while a reload is still running, so
  // slow responses never stack or cancel each other. When the campaign leaves the queue, read this
  // tab's data once more so the numbers match the new status.
  useAutoRefresh(
    shouldAutoRefresh({ status: campaign.status, visible: true }),
    () => {
      if (!busy) {
        refresh();
      }
    },
    AUTO_REFRESH_MS,
    refetch,
  );

  if (data === null && error === null) {
    return <ListSkeleton rows={3} slow={slow} />;
  }
  if (data === null && error) {
    return <ErrorState title="Couldn’t load the delivery log" message={error.message} onRetry={refetch} />;
  }
  if (!data) {
    return null;
  }

  const failed = data.filter((log) => log.status === "FAILED").length;
  const trimmedQuery = query.trim().toLowerCase();
  const filtered = data.filter((log) => {
    if (statusFilter !== "all" && log.status !== statusFilter) {
      return false;
    }
    if (!trimmedQuery) {
      return true;
    }
    return (
      log.recipient.toLowerCase().includes(trimmedQuery) ||
      (log.errorMessage ?? "").toLowerCase().includes(trimmedQuery)
    );
  });
  const visible = paginate(filtered, page, LOGS_PAGE_SIZE);
  const hasFilters = trimmedQuery.length > 0 || statusFilter !== "all";

  function clearFilters() {
    setQuery("");
    setStatusFilter("all");
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <RefreshBar refreshing={manual} failed={reloadFailed} earlier="list" onRefresh={refreshByUser} />

      {campaign.attemptHistory?.length ? (
        <Panel id="attempt-history-heading" title="Campaign history">
          <ol className="mt-2 max-h-64 divide-y divide-line overflow-auto text-sm">
            {[...campaign.attemptHistory].reverse().map(({ event, at, recipientCount }, i) => (
              <li className="flex flex-wrap justify-between gap-2 py-2" key={i}>
                <span>{eventLabels[event]}{recipientCount !== undefined && ` · ${pluralize(recipientCount, "recipient")}`}</span>
                <time className="text-muted" dateTime={at}>{formatDateTime(at)}</time>
              </li>
            ))}
          </ol>
        </Panel>
      ) : null}

      <Panel id="log-limits-heading" title="Why a message can fail">
        <p className="mt-2 text-sm text-muted">
          Each failed message below explains what went wrong. Daily sending limits are a common
          reason:
        </p>
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-muted">
          {sendLimitNotes().map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </Panel>

      {data.length === 0 ? (
        <EmptyState
          icon="send"
          title="No messages yet"
          description="Messages appear here once the campaign starts sending."
        />
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <label htmlFor={searchId} className="sr-only">
                  Search delivery log
                </label>
                <Icon
                  name="search"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                />
                <input
                  id={searchId}
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by recipient or error message"
                  className="block h-10 w-full rounded-control border border-line-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted"
                />
              </div>
              <div className="sm:w-48">
                <Select
                  label="Filter by status"
                  hideLabel
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value as LogStatusFilter);
                    setPage(1);
                  }}
                  options={LOG_FILTER_OPTIONS}
                />
              </div>
            </div>
            <p aria-live="polite" className="text-sm text-muted">
              {hasFilters
                ? `Showing ${filtered.length} of ${pluralize(data.length, "message")}`
                : `${pluralize(data.length, "message")}${failed > 0 ? `, ${failed} failed` : ""}`}
            </p>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon="search"
              title="No messages match your filters"
              description="Try a different recipient, error term, or status filter."
              action={<Button onClick={clearFilters}>Clear filters</Button>}
            />
          ) : (
            <>
              <div className="hidden lg:block">
                <Table caption="Delivery log" fixed>
                  <THead>
                    <tr>
                      <Th className="w-[30%]">Recipient</Th>
                      <Th className="w-32">Status</Th>
                      <Th className="w-48">Sent</Th>
                      <Th>Details</Th>
                    </tr>
                  </THead>
                  <TBody>
                    {visible.items.map((log) => (
                      <Tr key={log.id}>
                        <Td className="overflow-hidden">
                          <div className="truncate font-medium text-ink" title={log.recipient}>
                            {log.recipient}
                          </div>
                        </Td>
                        <Td>
                          <LogStatus status={log.status} />
                        </Td>
                        <Td className="text-muted">{sentAtLabel(log)}</Td>
                        <Td className="break-words text-muted">{log.errorMessage || "—"}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              </div>

              <ul className="space-y-2 lg:hidden" aria-label="Delivery log">
                {visible.items.map((log) => (
                  <li key={log.id} className="rounded-container border border-line bg-surface p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="min-w-0 break-words text-sm font-medium text-ink">{log.recipient}</p>
                      <LogStatus status={log.status} />
                    </div>
                    <p className="mt-1 text-[13px] text-muted">{sentAtLabel(log)}</p>
                    {log.errorMessage ? (
                      <p className="mt-1 break-words text-[13px] text-ink">{log.errorMessage}</p>
                    ) : null}
                  </li>
                ))}
              </ul>

              <Pagination
                page={visible.page}
                pageCount={visible.pageCount}
                from={visible.from}
                to={visible.to}
                total={visible.total}
                onPageChange={setPage}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
