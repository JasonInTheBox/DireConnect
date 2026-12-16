"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useId, useState } from "react";
import { CampaignTable } from "@/components/campaigns/campaign-table";
import { useBusinesses } from "@/components/shell/businesses-provider";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icons";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, RefreshErrorBanner } from "@/components/ui/state";
import { useToast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/apiClient";
import { paginate } from "@/lib/customers";
import { pluralize } from "@/lib/format";
import type { Campaign } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { useCampaignDeliveries } from "@/lib/useCampaignDeliveries";

type StatusFilter = "all" | Campaign["status"];

const STATUS_FILTER_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "All statuses" },
  { value: "DRAFT", label: "Draft" },
  { value: "QUEUED", label: "Queued / Scheduled" },
  { value: "SENT", label: "Sent" },
  { value: "FAILED", label: "Failed" },
];

const CAMPAIGN_PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

export default function CampaignsPage() {
  const { businessId } = useParams<{ businessId: string }>();
  // Keyed so the page, an open dialog and the page number reset when the business changes.
  return <CampaignsView key={businessId} businessId={businessId} />;
}

function CampaignsView({ businessId }: { businessId: string }) {
  const router = useRouter();
  const toast = useToast();
  const searchId = useId();
  const { businesses } = useBusinesses();
  const businessName = businesses.find((business) => business.id === businessId)?.name ?? "Business";
  const newHref = `/businesses/${businessId}/campaigns/new`;
  const { data, error, slow, refetch } = useApi<Campaign[]>(
    `/api/businesses/${businessId}/campaigns`,
  );

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [deleting, setDeleting] = useState<Campaign | null>(null);

  const campaigns = data ?? [];
  const trimmedQuery = query.trim().toLowerCase();
  const filtered = campaigns.filter((campaign) => {
    if (statusFilter !== "all" && campaign.status !== statusFilter) {
      return false;
    }
    if (!trimmedQuery) {
      return true;
    }
    return (
      campaign.title.toLowerCase().includes(trimmedQuery) ||
      campaign.message.toLowerCase().includes(trimmedQuery)
    );
  });
  const visible = paginate(filtered, page, pageSize);
  const deliveries = useCampaignDeliveries(businessId, visible.items);
  const hasFilters = trimmedQuery.length > 0 || statusFilter !== "all";
  const countLabel = hasFilters
    ? `Showing ${filtered.length} of ${pluralize(campaigns.length, "campaign")}`
    : pluralize(campaigns.length, "campaign");

  function clearFilters() {
    setQuery("");
    setStatusFilter("all");
    setPage(1);
  }

  return (
    <PageContainer>
      <PageHeader
        breadcrumbs={[
          { label: "Businesses", href: "/businesses" },
          { label: businessName, href: `/businesses/${businessId}/dashboard` },
          { label: "Campaigns" },
        ]}
        title="Campaigns"
        description="Write, schedule and review the emails you send to your customers."
        actions={
          <Link href={newHref} className={buttonClasses({ variant: "primary" })}>
            <Icon name="plus" />
            New campaign
          </Link>
        }
      />

      {data !== null && error ? (
        <RefreshErrorBanner
          message="Couldn’t refresh campaigns. Showing the earlier list."
          onRetry={refetch}
        />
      ) : null}

      {data === null && error === null ? (
        <ListSkeleton slow={slow} />
      ) : data === null && error ? (
        <ErrorState title="Couldn’t load campaigns" message={error.message} onRetry={refetch} />
      ) : campaigns.length === 0 ? (
        <EmptyState
          icon="send"
          title="No campaigns yet"
          description="Write your first email campaign and send it to customers who agreed to hear from you."
          action={
            <Link href={newHref} className={buttonClasses({ variant: "primary" })}>
              Create your first campaign
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-4 space-y-2">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <label htmlFor={searchId} className="sr-only">
                  Search campaigns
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
                  placeholder="Search by campaign name or message"
                  className="block h-10 w-full rounded-control border border-line-strong bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted"
                />
              </div>
              <div className="sm:w-56">
                <Select
                  label="Filter by status"
                  hideLabel
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value as StatusFilter);
                    setPage(1);
                  }}
                  options={STATUS_FILTER_OPTIONS}
                />
              </div>
            </div>
            <p aria-live="polite" className="text-[13px] text-muted">
              {countLabel}
            </p>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon="search"
              title="No campaigns match your filters"
              description="Try a different search term or status filter."
              action={<Button onClick={clearFilters}>Clear filters</Button>}
            />
          ) : (
            <>
              <CampaignTable
                businessId={businessId}
                campaigns={visible.items}
                deliveries={deliveries}
                onEdit={(campaign) =>
                  router.push(`/businesses/${businessId}/campaigns/${campaign.id}/edit`)
                }
                onDelete={setDeleting}
                onDuplicate={async (campaign) => {
                  try {
                    const copy = await apiFetch<Campaign>(
                      `/api/businesses/${businessId}/campaigns/${campaign.id}/duplicate`,
                      { method: "POST" },
                    );
                    toast.success("Campaign duplicated");
                    router.push(`/businesses/${businessId}/campaigns/${copy.id}/edit`);
                  } catch {
                    toast.error("Could not duplicate the campaign. Try again.");
                  }
                }}
              />
              <Pagination
                page={visible.page}
                pageCount={visible.pageCount}
                from={visible.from}
                to={visible.to}
                total={visible.total}
                onPageChange={setPage}
                pageSize={pageSize}
                pageSizeOptions={CAMPAIGN_PAGE_SIZE_OPTIONS}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            </>
          )}
        </>
      )}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete “${deleting?.title ?? "this campaign"}”?`}
        description="This removes the draft. This can’t be undone."
        confirmLabel="Delete campaign"
        onConfirm={async () => {
          if (!deleting) {
            return;
          }
          await apiFetch(`/api/businesses/${businessId}/campaigns/${deleting.id}`, {
            method: "DELETE",
          });
          refetch();
          toast.success("Campaign deleted");
        }}
      />
    </PageContainer>
  );
}
