"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/apiClient";
import { useBusinesses } from "@/components/shell/businesses-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { FormError } from "@/components/ui/state";
import { useToast } from "@/components/ui/toast";

interface RewardRecord {
  id: string;
  title: string;
  description: string | null;
  exclusions: string | null;
  terms: string | null;
  expiresAt: string | null;
  maxRedemptionsPerCustomer: number | null;
  pointsRequired: number;
  isActive: boolean;
}

export default function AllRewardsPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = typeof params?.businessId === "string" ? params.businessId : "";
  const { businesses } = useBusinesses();
  const toast = useToast();
  const businessName = businesses.find((b) => b.id === businessId)?.name ?? "Business";

  const [rewards, setRewards] = useState<RewardRecord[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused" | "expired">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rewardToDelete, setRewardToDelete] = useState<RewardRecord | null>(null);

  const loadRewards = useCallback(async () => {
    if (!businessId) return;
    setError(null);
    try {
      const data = await apiFetch<RewardRecord[]>(`/api/businesses/${businessId}/rewards`);
      setRewards(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load rewards.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    loadRewards();
  }, [loadRewards]);

  async function handleToggleReward(reward: RewardRecord) {
    setError(null);
    try {
      const updated = await apiFetch<RewardRecord>(
        `/api/businesses/${businessId}/rewards/${reward.id}`,
        { method: "PATCH", body: { isActive: !reward.isActive } },
      );
      setRewards((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      toast.success(
        updated.isActive ? `Activated “${updated.title}”` : `Paused “${updated.title}”`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update reward.");
    }
  }

  async function handleConfirmDelete() {
    if (!rewardToDelete) return;
    await apiFetch(`/api/businesses/${businessId}/rewards/${rewardToDelete.id}`, {
      method: "DELETE",
    });
    setRewards((prev) => prev.filter((r) => r.id !== rewardToDelete.id));
    toast.success(`Deleted reward “${rewardToDelete.title}”`);
  }

  const now = new Date();
  const filtered = rewards.filter((r) => {
    const expired = Boolean(r.expiresAt && new Date(r.expiresAt) <= now);
    if (statusFilter === "active" && (!r.isActive || expired)) return false;
    if (statusFilter === "paused" && r.isActive) return false;
    if (statusFilter === "expired" && !expired) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) ||
      (r.description ?? "").toLowerCase().includes(q) ||
      (r.exclusions ?? "").toLowerCase().includes(q) ||
      (r.terms ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <PageContainer>
      <PageHeader
        title="All Point Rewards"
        description="Full rewards catalog with exclusions, end dates, usage terms, and per-customer claim limits."
        breadcrumbs={[
          { label: "Businesses", href: "/businesses" },
          { label: businessName, href: `/businesses/${businessId}/dashboard` },
          { label: "Loyalty", href: `/businesses/${businessId}/loyalty` },
          { label: "All rewards" },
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

      <Panel id="all-rewards-panel" title={`Rewards (${filtered.length})`} icon="star">
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search rewards, exclusions, terms..."
            aria-label="Search rewards"
            className="flex-1 min-w-[220px] rounded-control border border-line-strong bg-canvas px-3 py-1.5 text-sm text-ink"
          />
          <select
            aria-label="Filter rewards by status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "active" | "paused" | "expired")
            }
            className="rounded-control border border-line-strong bg-canvas px-3 py-1.5 text-sm text-ink"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="expired">Expired</option>
          </select>
        </div>

        {loading ? (
          <div className="mt-4 h-36 animate-pulse rounded-control bg-sunken" />
        ) : filtered.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No rewards match your filter.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {filtered.map((reward) => {
              const expired = Boolean(reward.expiresAt && new Date(reward.expiresAt) <= now);
              return (
                <li
                  key={reward.id}
                  className="flex flex-wrap items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">{reward.title}</p>
                      <Badge tone="accent">{reward.pointsRequired} pts</Badge>
                      {expired ? (
                        <Badge tone="danger">Expired</Badge>
                      ) : reward.isActive ? (
                        <Badge tone="success">Active</Badge>
                      ) : (
                        <Badge tone="neutral">Paused</Badge>
                      )}
                    </div>
                    {reward.description && (
                      <p className="text-sm text-muted">{reward.description}</p>
                    )}
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted pt-0.5">
                      {reward.expiresAt && (
                        <span>
                          <strong>Ends:</strong>{" "}
                          {new Date(reward.expiresAt).toLocaleDateString()}
                        </span>
                      )}
                      {reward.maxRedemptionsPerCustomer && (
                        <span>
                          <strong>Limit:</strong> {reward.maxRedemptionsPerCustomer} per
                          customer
                        </span>
                      )}
                      {reward.exclusions && (
                        <span>
                          <strong>Exclusions:</strong> {reward.exclusions}
                        </span>
                      )}
                      {reward.terms && (
                        <span>
                          <strong>Terms:</strong> {reward.terms}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleToggleReward(reward)}
                    >
                      {reward.isActive ? "Pause" : "Activate"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setRewardToDelete(reward)}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(rewardToDelete)}
        onClose={() => setRewardToDelete(null)}
        title="Delete reward?"
        description={
          rewardToDelete
            ? `Remove “${rewardToDelete.title}” (${rewardToDelete.pointsRequired} pts) from your rewards catalog? Existing point balances are not affected.`
            : ""
        }
        confirmLabel="Delete reward"
        onConfirm={handleConfirmDelete}
      />
    </PageContainer>
  );
}
