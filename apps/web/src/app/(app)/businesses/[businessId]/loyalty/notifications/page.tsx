"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/apiClient";
import { paginate } from "@/lib/customers";
import { useBusinesses } from "@/components/shell/businesses-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { Panel } from "@/components/ui/panel";
import { FormError } from "@/components/ui/state";
import { useToast } from "@/components/ui/toast";

interface BusinessNotificationRecord {
  id: string;
  type: "CUSTOMER_ENROLLED" | "REWARD_CLAIMED";
  message: string;
  readAt: string | null;
  createdAt: string;
}

type NotificationFilter = "all" | "unread" | "CUSTOMER_ENROLLED" | "REWARD_CLAIMED";

const PAGE_SIZE_OPTIONS = [10, 25, 50];

export default function AllNotificationsPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = typeof params?.businessId === "string" ? params.businessId : "";
  const { businesses } = useBusinesses();
  const toast = useToast();
  const businessName = businesses.find((b) => b.id === businessId)?.name ?? "Business";

  const [notifications, setNotifications] = useState<BusinessNotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!businessId) return;
    setError(null);
    try {
      const data = await apiFetch<{
        notifications: BusinessNotificationRecord[];
        unreadCount: number;
      }>(`/api/businesses/${businessId}/notifications`);
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load activities.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  async function handleMarkAllRead() {
    setError(null);
    try {
      await apiFetch(`/api/businesses/${businessId}/notifications/read-all`, {
        method: "POST",
      });
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? now })));
      setUnreadCount(0);
      toast.success("Marked all notifications as read");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not mark notifications as read.",
      );
    }
  }

  const filtered = notifications.filter((n) => {
    if (filter === "unread") return !n.readAt;
    if (filter === "CUSTOMER_ENROLLED") return n.type === "CUSTOMER_ENROLLED";
    if (filter === "REWARD_CLAIMED") return n.type === "REWARD_CLAIMED";
    return true;
  });

  const visible = paginate(filtered, page, pageSize);

  return (
    <PageContainer>
      <PageHeader
        title="All Recent Activity & Signups"
        description="Complete feed of customer enrollments and reward claim notifications."
        breadcrumbs={[
          { label: "Businesses", href: "/businesses" },
          { label: businessName, href: `/businesses/${businessId}/dashboard` },
          { label: "Loyalty", href: `/businesses/${businessId}/loyalty` },
          { label: "All activity & signups" },
        ]}
        actions={
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <Button variant="secondary" size="sm" onClick={handleMarkAllRead}>
                Mark all read ({unreadCount})
              </Button>
            )}
            <Link
              href={`/businesses/${businessId}/loyalty`}
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              ← Back to Loyalty
            </Link>
          </div>
        }
      />

      {error ? (
        <div className="mb-6">
          <FormError message={error} />
        </div>
      ) : null}

      <Panel
        id="all-notifications-panel"
        title={`Activity & Signups (${filtered.length})`}
        icon="alert"
      >
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter notifications"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as NotificationFilter);
              setPage(1);
            }}
            className="rounded-control border border-line-strong bg-canvas px-3 py-1.5 text-sm text-ink"
          >
            <option value="all">All activity</option>
            <option value="unread">Unread only</option>
            <option value="CUSTOMER_ENROLLED">Customer signups</option>
            <option value="REWARD_CLAIMED">Reward claims</option>
          </select>
        </div>

        {loading ? (
          <div className="mt-4 h-36 animate-pulse rounded-control bg-sunken" />
        ) : visible.items.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No activity matches your filter.</p>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-line">
              {visible.items.map((n) => (
                <li
                  key={n.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {!n.readAt && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-pop"
                        aria-label="Unread"
                      />
                    )}
                    <Badge
                      tone={n.type === "REWARD_CLAIMED" ? "accent" : "success"}
                    >
                      {n.type === "REWARD_CLAIMED" ? "Reward claim" : "Signup"}
                    </Badge>
                    <span className={n.readAt ? "text-muted" : "font-medium text-ink"}>
                      {n.message}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs text-muted">
                    {new Date(n.createdAt).toLocaleString()}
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
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </>
        )}
      </Panel>
    </PageContainer>
  );
}
