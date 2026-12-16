"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/apiClient";
import { paginate } from "@/lib/customers";
import { useBusinesses } from "@/components/shell/businesses-provider";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { Panel } from "@/components/ui/panel";
import { FormError } from "@/components/ui/state";

interface ActivityRecord {
  id: string;
  customerId: string;
  points: number;
  type: "EARN" | "REDEEM" | "ADJUST";
  reason: string;
  createdAt: string;
  customer: {
    id: string;
    firstName: string;
    lastName: string | null;
    email: string | null;
  };
}

interface CustomerOption {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
}

export default function AllLoyaltyActivitiesPage() {
  const params = useParams<{ businessId: string }>();
  const searchParams = useSearchParams();
  const businessId = typeof params?.businessId === "string" ? params.businessId : "";
  const initialCustomerId = searchParams.get("customerId") ?? "";
  const { businesses } = useBusinesses();
  const businessName = businesses.find((b) => b.id === businessId)?.name ?? "Business";

  const [activities, setActivities] = useState<ActivityRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [typeFilter, setTypeFilter] = useState<"" | "EARN" | "REDEEM" | "ADJUST">("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!businessId) return;
    setError(null);
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (customerId) qs.set("customerId", customerId);
      if (typeFilter) qs.set("type", typeFilter);
      const query = qs.toString();

      const [actData, custData] = await Promise.all([
        apiFetch<{ activities: ActivityRecord[] }>(
          `/api/businesses/${businessId}/activities${query ? `?${query}` : ""}`,
        ),
        apiFetch<CustomerOption[]>(`/api/businesses/${businessId}/customers`),
      ]);
      setActivities(actData.activities);
      setCustomers(custData);
      setPage(1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load activities.");
    } finally {
      setLoading(false);
    }
  }, [businessId, customerId, typeFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const visible = paginate(activities, page, pageSize);

  return (
    <PageContainer>
      <PageHeader
        title="All Points Activity"
        description="Complete points ledger across customers, filterable by customer and transaction type."
        breadcrumbs={[
          { label: "Businesses", href: "/businesses" },
          { label: businessName, href: `/businesses/${businessId}/dashboard` },
          { label: "Loyalty", href: `/businesses/${businessId}/loyalty` },
          { label: "All activities" },
        ]}
        actions={
          <Link
            href={`/businesses/${businessId}/loyalty`}
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            ← Back to Loyalty
          </Link>
        }
      />

      {error ? (
        <div className="mb-6">
          <FormError message={error} />
        </div>
      ) : null}

      <Panel id="all-activities-panel" title={`Activity (${activities.length})`} icon="clock">
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by customer"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            className="flex-1 min-w-[200px] rounded-control border border-line-strong bg-canvas px-3 py-1.5 text-sm text-ink"
          >
            <option value="">All customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {[c.firstName, c.lastName].filter(Boolean).join(" ")}
                {c.email ? ` (${c.email})` : ""}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by transaction type"
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as "" | "EARN" | "REDEEM" | "ADJUST")
            }
            className="rounded-control border border-line-strong bg-canvas px-3 py-1.5 text-sm text-ink"
          >
            <option value="">All types</option>
            <option value="EARN">Earn</option>
            <option value="REDEEM">Redeem</option>
            <option value="ADJUST">Adjust</option>
          </select>

          <select
            aria-label="Activities per page"
            value={String(pageSize)}
            onChange={(e) => {
              setPageSize(Number(e.target.value) || 10);
              setPage(1);
            }}
            className="rounded-control border border-line-strong bg-canvas px-3 py-1.5 text-sm text-ink"
          >
            <option value="10">10 per page</option>
            <option value="25">25 per page</option>
            <option value="50">50 per page</option>
          </select>
        </div>

        {loading ? (
          <div className="mt-4 h-36 animate-pulse rounded-control bg-sunken" />
        ) : visible.items.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No point transactions match your filter.</p>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-line">
              {visible.items.map((tx) => (
                <li
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{tx.reason}</span>
                      <Badge
                        tone={
                          tx.type === "EARN"
                            ? "success"
                            : tx.type === "REDEEM"
                              ? "accent"
                              : "neutral"
                        }
                      >
                        {tx.type.toLowerCase()}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      {[tx.customer.firstName, tx.customer.lastName]
                        .filter(Boolean)
                        .join(" ")}
                      {tx.customer.email ? ` (${tx.customer.email})` : ""} ·{" "}
                      {new Date(tx.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-sm font-semibold ${
                      tx.points >= 0 ? "text-success" : "text-danger"
                    }`}
                  >
                    {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                  </span>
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
      </Panel>
    </PageContainer>
  );
}
