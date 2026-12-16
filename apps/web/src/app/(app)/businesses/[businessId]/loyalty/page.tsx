"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { apiFetch, ApiError } from "@/lib/apiClient";
import { useBusinesses } from "@/components/shell/businesses-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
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

interface CustomerOption {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
}

interface PointTransactionRecord {
  id: string;
  points: number;
  type: "EARN" | "REDEEM" | "ADJUST";
  reason: string;
  createdAt: string;
}

interface BusinessNotificationRecord {
  id: string;
  type: "CUSTOMER_ENROLLED" | "REWARD_CLAIMED";
  message: string;
  readAt: string | null;
  createdAt: string;
}

interface RedemptionRecord {
  id: string;
  claimCode: string;
  pointsCost: number;
  status: "PENDING" | "FULFILLED" | "CANCELLED";
  fulfilledAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  customer: {
    id: string;
    firstName: string;
    lastName: string | null;
    email: string | null;
  };
  reward: {
    id: string;
    title: string;
  };
}

export default function BusinessLoyaltyPage() {
  const params = useParams<{ businessId: string }>();
  const businessId = typeof params?.businessId === "string" ? params.businessId : "";
  const { businesses } = useBusinesses();
  const toast = useToast();
  const currentBusiness = businesses.find((b) => b.id === businessId) ?? null;

  const [rewards, setRewards] = useState<RewardRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [notifications, setNotifications] = useState<BusinessNotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [redemptions, setRedemptions] = useState<RedemptionRecord[]>([]);
  const [claimCodeInput, setClaimCodeInput] = useState("");
  const [busyRedemptionId, setBusyRedemptionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reward form & delete confirm state
  const [rewardTitle, setRewardTitle] = useState("");
  const [rewardDescription, setRewardDescription] = useState("");
  const [rewardExclusions, setRewardExclusions] = useState("");
  const [rewardTerms, setRewardTerms] = useState("");
  const [rewardExpiresAt, setRewardExpiresAt] = useState("");
  const [rewardMaxClaims, setRewardMaxClaims] = useState("");
  const [rewardPoints, setRewardPoints] = useState("100");
  const [savingReward, setSavingReward] = useState(false);
  const [selectedReward, setSelectedReward] = useState<RewardRecord | null>(null);
  const [rewardToDelete, setRewardToDelete] = useState<RewardRecord | null>(null);

  // Customer points state
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerBalance, setCustomerBalance] = useState<number | null>(null);
  const [customerTransactions, setCustomerTransactions] = useState<PointTransactionRecord[]>([]);
  const [txType, setTxType] = useState<"EARN" | "REDEEM" | "ADJUST">("EARN");
  const [txPoints, setTxPoints] = useState("25");
  const [txReason, setTxReason] = useState("");
  const [savingTx, setSavingTx] = useState(false);

  // Counter QR poster state
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const customerPortalBase = (
    process.env.NEXT_PUBLIC_CUSTOMER_PORTAL_URL ||
    (typeof window !== "undefined"
      ? `${window.location.origin}/customer`
      : "http://localhost:3000/customer")
  ).replace(/\/+$/, "");
  const enrollUrl = businessId ? `${customerPortalBase}/explore/${businessId}` : "";

  const loadAll = useCallback(async () => {
    if (!businessId) return;
    setError(null);
    try {
      const [rewardsData, customersData, notifData, redemptionData] = await Promise.all([
        apiFetch<RewardRecord[]>(`/api/businesses/${businessId}/rewards`),
        apiFetch<CustomerOption[]>(`/api/businesses/${businessId}/customers`),
        apiFetch<{
          notifications: BusinessNotificationRecord[];
          unreadCount: number;
        }>(`/api/businesses/${businessId}/notifications`),
        apiFetch<{ redemptions: RedemptionRecord[] }>(
          `/api/businesses/${businessId}/redemptions`,
        ),
      ]);
      setRewards(rewardsData);
      setCustomers(customersData);
      setNotifications(notifData.notifications);
      setUnreadCount(notifData.unreadCount);
      setRedemptions(redemptionData.redemptions);
      if (!selectedCustomerId && customersData.length > 0) {
        setSelectedCustomerId(customersData[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load loyalty data.");
    } finally {
      setLoading(false);
    }
  }, [businessId, selectedCustomerId]);

  const loadCustomerPoints = useCallback(
    async (customerId: string, animate = false) => {
      if (!businessId || !customerId) return;
      try {
        const data = await apiFetch<{
          pointsBalance: number;
          transactions: PointTransactionRecord[];
        }>(`/api/businesses/${businessId}/customers/${customerId}/points`);

        const applyState = () => {
          setCustomerBalance(data.pointsBalance);
          setCustomerTransactions(data.transactions);
        };

        const reduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const startViewTransition =
          typeof document !== "undefined"
            ? (
                document as Document & {
                  startViewTransition?: (cb: () => void) => unknown;
                }
              ).startViewTransition
            : undefined;

        if (animate && !reduced && startViewTransition) {
          startViewTransition.call(document, () => {
            flushSync(applyState);
          });
        } else {
          applyState();
        }
      } catch (err) {
        setError(
          err instanceof ApiError ? err.message : "Could not load customer points.",
        );
      }
    },
    [businessId],
  );

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (selectedCustomerId) {
      loadCustomerPoints(selectedCustomerId, customerBalance !== null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCustomerId, loadCustomerPoints]);

  useEffect(() => {
    if (!enrollUrl) return;
    let active = true;
    QRCode.toDataURL(enrollUrl, {
      width: 240,
      margin: 2,
      color: { dark: "#1f2a44", light: "#fffdf8" },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [enrollUrl]);

  const filteredCustomers = customers.filter((c) => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return true;
    const fullName = `${c.firstName} ${c.lastName ?? ""}`.toLowerCase();
    return fullName.includes(q) || (c.email ?? "").toLowerCase().includes(q);
  });

  useEffect(() => {
    if (
      filteredCustomers.length > 0 &&
      !filteredCustomers.some((c) => c.id === selectedCustomerId)
    ) {
      setSelectedCustomerId(filteredCustomers[0].id);
    }
  }, [filteredCustomers, selectedCustomerId]);

  async function handleCreateReward(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavingReward(true);

    try {
      const parsedMaxClaims = rewardMaxClaims.trim()
        ? Number(rewardMaxClaims.trim())
        : null;
      const created = await apiFetch<RewardRecord>(
        `/api/businesses/${businessId}/rewards`,
        {
          method: "POST",
          body: {
            title: rewardTitle.trim(),
            description: rewardDescription.trim(),
            exclusions: rewardExclusions.trim(),
            terms: rewardTerms.trim(),
            expiresAt: rewardExpiresAt.trim() || null,
            maxRedemptionsPerCustomer: parsedMaxClaims,
            pointsRequired: Number(rewardPoints),
            isActive: true,
          },
        },
      );
      setRewards((prev) =>
        [...prev, created].sort((a, b) => a.pointsRequired - b.pointsRequired),
      );
      setRewardTitle("");
      setRewardDescription("");
      setRewardExclusions("");
      setRewardTerms("");
      setRewardExpiresAt("");
      setRewardMaxClaims("");
      setRewardPoints("100");
      toast.success(`Added reward “${created.title}”`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create reward.");
    } finally {
      setSavingReward(false);
    }
  }

  async function handleToggleReward(reward: RewardRecord) {
    setError(null);
    try {
      const updated = await apiFetch<RewardRecord>(
        `/api/businesses/${businessId}/rewards/${reward.id}`,
        {
          method: "PATCH",
          body: { isActive: !reward.isActive },
        },
      );
      setRewards((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setSelectedReward((curr) => (curr?.id === updated.id ? updated : curr));
      toast.success(
        updated.isActive
          ? `Activated “${updated.title}”`
          : `Paused “${updated.title}”`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update reward.");
    }
  }

  async function handleConfirmDeleteReward() {
    if (!rewardToDelete) return;
    await apiFetch(`/api/businesses/${businessId}/rewards/${rewardToDelete.id}`, {
      method: "DELETE",
    });
    setRewards((prev) => prev.filter((r) => r.id !== rewardToDelete.id));
    setSelectedReward((curr) => (curr?.id === rewardToDelete.id ? null : curr));
    toast.success(`Deleted reward “${rewardToDelete.title}”`);
  }

  async function handleRecordPoints(e: FormEvent) {
    e.preventDefault();
    if (!selectedCustomerId) return;
    setError(null);
    setSavingTx(true);

    const parsed = Number(txPoints);
    const signedPoints =
      txType === "REDEEM" ? -Math.abs(parsed) : txType === "EARN" ? Math.abs(parsed) : parsed;

    try {
      const result = await apiFetch<{
        transaction: PointTransactionRecord;
        pointsBalance: number;
      }>(`/api/businesses/${businessId}/customers/${selectedCustomerId}/points`, {
        method: "POST",
        body: {
          points: signedPoints,
          type: txType,
          reason: txReason.trim(),
        },
      });
      setCustomerBalance(result.pointsBalance);
      setCustomerTransactions((prev) => [result.transaction, ...prev]);
      setTxReason("");
      toast.success(
        `Recorded ${signedPoints > 0 ? `+${signedPoints}` : signedPoints} pts`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not record points.");
    } finally {
      setSavingTx(false);
    }
  }

  async function handleQuickAward(points: number) {
    if (!selectedCustomerId) return;
    setError(null);
    setSavingTx(true);

    try {
      const result = await apiFetch<{
        transaction: PointTransactionRecord;
        pointsBalance: number;
      }>(`/api/businesses/${businessId}/customers/${selectedCustomerId}/points`, {
        method: "POST",
        body: {
          points,
          type: "EARN",
          reason: txReason.trim() || "In-store visit",
        },
      });
      setCustomerBalance(result.pointsBalance);
      setCustomerTransactions((prev) => [result.transaction, ...prev]);
      toast.success(`Awarded +${points} pts (balance: ${result.pointsBalance})`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not award points.");
    } finally {
      setSavingTx(false);
    }
  }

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

  async function handleFulfillCode(e: FormEvent) {
    e.preventDefault();
    const code = claimCodeInput.trim().toUpperCase();
    if (!code) return;
    setError(null);
    setBusyRedemptionId("code-input");

    try {
      const res = await apiFetch<{ redemption: { id: string; claimCode: string } }>(
        `/api/businesses/${businessId}/redemptions/fulfill-code`,
        { method: "POST", body: { claimCode: code } },
      );
      setRedemptions((prev) =>
        prev.map((r) =>
          r.id === res.redemption.id
            ? { ...r, status: "FULFILLED", fulfilledAt: new Date().toISOString() }
            : r,
        ),
      );
      setClaimCodeInput("");
      toast.success(`Fulfilled ${res.redemption.claimCode} and deducted points`);
      if (selectedCustomerId) {
        loadCustomerPoints(selectedCustomerId);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not fulfill claim code.");
    } finally {
      setBusyRedemptionId(null);
    }
  }

  async function handleFulfillRedemption(redemption: RedemptionRecord) {
    setError(null);
    setBusyRedemptionId(redemption.id);

    try {
      await apiFetch(`/api/businesses/${businessId}/redemptions/${redemption.id}/fulfill`, {
        method: "POST",
      });
      setRedemptions((prev) =>
        prev.map((r) =>
          r.id === redemption.id
            ? { ...r, status: "FULFILLED", fulfilledAt: new Date().toISOString() }
            : r,
        ),
      );
      toast.success(`Fulfilled ${redemption.claimCode} (${redemption.reward.title})`);
      if (selectedCustomerId === redemption.customer.id) {
        loadCustomerPoints(selectedCustomerId);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not fulfill redemption.");
    } finally {
      setBusyRedemptionId(null);
    }
  }

  async function handleCancelRedemption(redemption: RedemptionRecord) {
    setError(null);
    setBusyRedemptionId(redemption.id);

    try {
      await apiFetch(`/api/businesses/${businessId}/redemptions/${redemption.id}/cancel`, {
        method: "POST",
      });
      setRedemptions((prev) =>
        prev.map((r) =>
          r.id === redemption.id
            ? { ...r, status: "CANCELLED", cancelledAt: new Date().toISOString() }
            : r,
        ),
      );
      toast.success(`Cancelled claim ${redemption.claimCode}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not cancel redemption.");
    } finally {
      setBusyRedemptionId(null);
    }
  }

  async function handleCopyEnrollUrl() {
    if (!enrollUrl) return;
    try {
      await navigator.clipboard.writeText(enrollUrl);
      setCopiedLink(true);
      toast.success("Copied enrollment link");
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setError("Could not copy link to clipboard.");
    }
  }

  const pendingRedemptions = redemptions.filter((r) => r.status === "PENDING");

  const verificationBadge = currentBusiness ? (
    currentBusiness.verificationStatus === "VERIFIED" ? (
      <Badge tone="success" icon="check">
        Verified in Explore
      </Badge>
    ) : currentBusiness.verificationStatus === "REJECTED" ? (
      <Badge tone="danger" icon="alert">
        Verification needed
      </Badge>
    ) : (
      <Badge tone="warning" icon="clock">
        Pending verification
      </Badge>
    )
  ) : null;

  return (
    <PageContainer>
      <div className="print:hidden">
        <PageHeader
          title="Loyalty & Rewards"
          description="Manage point rewards, verify in-store claim codes, award points at the counter, and review new signups."
          breadcrumbs={[
            { label: "Businesses", href: "/businesses" },
            {
              label: currentBusiness?.name ?? "Business",
              href: `/businesses/${businessId}/dashboard`,
            },
            { label: "Loyalty" },
          ]}
          actions={verificationBadge}
        />

        {currentBusiness && currentBusiness.verificationStatus !== "VERIFIED" && (
          <div
            className={`mb-6 rounded-control border px-4 py-3 text-sm ${
              currentBusiness.verificationStatus === "REJECTED"
                ? "border-danger/30 bg-danger-soft text-danger"
                : "border-warning/40 bg-warning-soft text-warning"
            }`}
          >
            {currentBusiness.verificationStatus === "REJECTED" ? (
              <span>
                <strong>Verification needs attention</strong>
                {currentBusiness.rejectionReason
                  ? ` — ${currentBusiness.rejectionReason}`
                  : " — this business is hidden from the public Explore directory."}
              </span>
            ) : (
              <span>
                <strong>Pending verification</strong> — your business will appear in the
                public Explore directory once verified by a DireConnect administrator.
              </span>
            )}
          </div>
        )}

        {error ? (
          <div className="mb-6">
            <FormError message={error} />
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-container border border-line bg-surface print:hidden" />
      ) : (
        <div className="space-y-6">
          {/* In-Store Reward Claims */}
          <Panel
            id="loyalty-claims"
            title="In-Store Reward Claims"
            icon="check"
            className="print:hidden"
          >
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted">
                Enter a customer&apos;s claim code or confirm a pending claim below to
                automatically deduct points.
              </p>
              <form onSubmit={handleFulfillCode} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={6}
                  value={claimCodeInput}
                  onChange={(e) => setClaimCodeInput(e.target.value)}
                  placeholder="e.g. K7M9P2"
                  aria-label="6-character claim code"
                  className="h-9 w-36 rounded-control border border-line-strong bg-canvas px-3 font-mono text-xs uppercase tracking-wider text-ink"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={busyRedemptionId === "code-input"}
                >
                  Fulfill code
                </Button>
              </form>
            </div>

            {pendingRedemptions.length === 0 ? (
              <p className="mt-4 text-sm text-muted">
                No pending customer reward claims right now.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-line">
                {pendingRedemptions.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">
                        <span className="font-mono font-semibold text-pop">
                          {item.claimCode}
                        </span>{" "}
                        · {item.reward.title}{" "}
                        <span className="font-mono text-xs text-muted">
                          ({item.pointsCost} pts)
                        </span>
                      </p>
                      <p className="text-xs text-muted">
                        {[item.customer.firstName, item.customer.lastName]
                          .filter(Boolean)
                          .join(" ")}
                        {item.customer.email ? ` (${item.customer.email})` : ""} · Claimed{" "}
                        {new Date(item.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        loading={busyRedemptionId === item.id}
                        onClick={() => handleFulfillRedemption(item)}
                      >
                        Confirm &amp; deduct
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busyRedemptionId === item.id}
                        onClick={() => handleCancelRedemption(item)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {/* Enrollment & Claim Notifications */}
          <Panel
            id="loyalty-notifications"
            title="Recent Activity & Signups"
            icon="alert"
            className="print:hidden"
          >
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {unreadCount > 0 ? (
                  <Badge tone="accent">{unreadCount} unread</Badge>
                ) : (
                  <span className="text-xs text-muted">All caught up</span>
                )}
              </div>
              {unreadCount > 0 && (
                <Button variant="secondary" size="sm" onClick={handleMarkAllRead}>
                  Mark all read
                </Button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No customer notifications yet. New enrollments and reward claims will
                appear here.
              </p>
            ) : (
              <>
                <ul className="mt-3 divide-y divide-line">
                  {notifications.slice(0, 5).map((n) => (
                    <li
                      key={n.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <div className="flex items-center gap-2">
                        {!n.readAt && (
                          <span
                            className="h-2 w-2 shrink-0 rounded-full bg-pop"
                            aria-label="Unread"
                          />
                        )}
                        <span className={n.readAt ? "text-muted" : "font-medium text-ink"}>
                          {n.message}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs text-muted">
                        {new Date(n.createdAt).toLocaleDateString()}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                  <span className="text-xs text-muted">
                    Showing latest {Math.min(5, notifications.length)} of{" "}
                    {notifications.length}
                  </span>
                  <Link
                    href={`/businesses/${businessId}/loyalty/notifications`}
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    See all activities →
                  </Link>
                </div>
              </>
            )}
          </Panel>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-stretch print:hidden">
            {/* Point Rewards Catalog */}
            <Panel
              id="loyalty-rewards"
              title="Point Rewards Catalog"
              icon="star"
              className="flex flex-col"
            >
              <div className="mt-4 flex flex-1 flex-col gap-4">
                <form
                  onSubmit={handleCreateReward}
                  className="space-y-3 rounded-control border border-line bg-canvas/60 p-4"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="rewardTitle"
                        className="block text-xs font-medium text-ink"
                      >
                        Reward title
                      </label>
                      <input
                        id="rewardTitle"
                        required
                        value={rewardTitle}
                        onChange={(e) => setRewardTitle(e.target.value)}
                        placeholder="Free Espresso"
                        className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="rewardPoints"
                        className="block text-xs font-medium text-ink"
                      >
                        Points
                      </label>
                      <input
                        id="rewardPoints"
                        type="number"
                        min={1}
                        required
                        value={rewardPoints}
                        onChange={(e) => setRewardPoints(e.target.value)}
                        className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 font-mono text-sm text-ink"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="rewardDescription"
                      className="block text-xs font-medium text-ink"
                    >
                      Description (optional)
                    </label>
                    <input
                      id="rewardDescription"
                      value={rewardDescription}
                      onChange={(e) => setRewardDescription(e.target.value)}
                      placeholder="Valid on any single espresso drink"
                      className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="rewardExclusions"
                      className="block text-xs font-medium text-ink"
                    >
                      Exclusions (optional)
                    </label>
                    <input
                      id="rewardExclusions"
                      value={rewardExclusions}
                      onChange={(e) => setRewardExclusions(e.target.value)}
                      placeholder="Excludes seasonal specials and gift cards"
                      className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="rewardExpiresAt"
                        className="block text-xs font-medium text-ink"
                      >
                        End date (optional)
                      </label>
                      <input
                        id="rewardExpiresAt"
                        type="date"
                        value={rewardExpiresAt}
                        onChange={(e) => setRewardExpiresAt(e.target.value)}
                        className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="rewardMaxClaims"
                        className="block text-xs font-medium text-ink"
                      >
                        Max claims / customer
                      </label>
                      <input
                        id="rewardMaxClaims"
                        type="number"
                        min={1}
                        value={rewardMaxClaims}
                        onChange={(e) => setRewardMaxClaims(e.target.value)}
                        placeholder="Unlimited"
                        className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 font-mono text-sm text-ink"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="rewardTerms"
                      className="block text-xs font-medium text-ink"
                    >
                      Usage terms (optional)
                    </label>
                    <input
                      id="rewardTerms"
                      value={rewardTerms}
                      onChange={(e) => setRewardTerms(e.target.value)}
                      placeholder="In-store only, limit one per visit"
                      className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink"
                    />
                  </div>
                  <Button type="submit" variant="primary" size="sm" loading={savingReward}>
                    Add reward
                  </Button>
                </form>

                {/* Fixed-height 3-row preview so adding rewards never stretches the panel */}
                <div className="h-[132px] overflow-hidden">
                  {rewards.length === 0 ? (
                    <div className="flex h-full items-center justify-center rounded-control border border-dashed border-line text-xs text-muted">
                      No rewards configured yet.
                    </div>
                  ) : (
                    <ul className="divide-y divide-line">
                      {rewards.slice(0, 3).map((reward) => {
                        const expired = Boolean(
                          reward.expiresAt && new Date(reward.expiresAt) <= new Date(),
                        );
                        return (
                          <li key={reward.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedReward(reward)}
                              className="flex h-11 w-full items-center justify-between gap-3 rounded-control px-2 text-left text-xs transition hover:bg-sunken cursor-pointer"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className={`h-2 w-2 shrink-0 rounded-full ${
                                    expired
                                      ? "bg-danger"
                                      : reward.isActive
                                        ? "bg-success"
                                        : "bg-muted"
                                  }`}
                                />
                                <span className="truncate font-medium text-ink">
                                  {reward.title}
                                </span>
                              </div>
                              <span className="shrink-0 font-mono font-semibold text-pop">
                                {reward.pointsRequired} pts
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div className="mt-auto flex items-center justify-between border-t border-line pt-3">
                  <span className="text-xs text-muted">
                    Showing {Math.min(3, rewards.length)} of {rewards.length}{" "}
                    {rewards.length === 1 ? "reward" : "rewards"}
                  </span>
                  <Link
                    href={`/businesses/${businessId}/loyalty/rewards`}
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    See all rewards →
                  </Link>
                </div>
              </div>
            </Panel>

            {/* Customer Points Ledger */}
            <Panel
              id="loyalty-points"
              title="Award or Adjust Points"
              icon="users"
              className="flex flex-col"
            >
              {customers.length === 0 ? (
                <div className="mt-4 flex flex-1 items-center justify-center rounded-control border border-dashed border-line p-6 text-sm text-muted">
                  Add or enroll customers before recording points.
                </div>
              ) : (
                <div className="mt-4 flex flex-1 flex-col gap-4">
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="customerSearch"
                        className="block text-xs font-medium text-ink"
                      >
                        Find customer
                      </label>
                      <input
                        id="customerSearch"
                        type="search"
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        placeholder="Search by name or email..."
                        className="mt-1 block w-full rounded-control border border-line-strong bg-canvas px-3 py-1.5 text-sm text-ink"
                      />
                    </div>

                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div className="flex-1 min-w-[200px]">
                        <label
                          htmlFor="customerSelect"
                          className="block text-xs font-medium text-ink"
                        >
                          Customer ({filteredCustomers.length})
                        </label>
                        <select
                          id="customerSelect"
                          value={selectedCustomerId}
                          onChange={(e) => setSelectedCustomerId(e.target.value)}
                          className="mt-1 block w-full rounded-control border border-line-strong bg-canvas px-3 py-2 text-sm text-ink"
                        >
                          {filteredCustomers.length === 0 ? (
                            <option value="">No matching customers</option>
                          ) : (
                            filteredCustomers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {[c.firstName, c.lastName].filter(Boolean).join(" ")}
                                {c.email ? ` (${c.email})` : ""}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                      <div
                        style={{ viewTransitionName: "loyalty-customer-panel" }}
                        className="rounded-control bg-reward px-4 py-2 text-right text-pop-ink"
                      >
                        <span className="block text-[10px] uppercase tracking-wider opacity-85">
                          Balance
                        </span>
                        <span className="font-mono text-xl font-semibold">
                          {customerBalance ?? 0} pts
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-muted">Quick award:</span>
                      {[10, 25, 50, 100].map((pts) => (
                        <Button
                          key={pts}
                          variant="secondary"
                          size="sm"
                          disabled={savingTx || !selectedCustomerId}
                          onClick={() => handleQuickAward(pts)}
                        >
                          +{pts} pts
                        </Button>
                      ))}
                    </div>
                  </div>

                  <form
                    onSubmit={handleRecordPoints}
                    className="space-y-3 rounded-control border border-line bg-canvas/60 p-4"
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="txType"
                          className="block text-xs font-medium text-ink"
                        >
                          Action
                        </label>
                        <select
                          id="txType"
                          value={txType}
                          onChange={(e) =>
                            setTxType(e.target.value as "EARN" | "REDEEM" | "ADJUST")
                          }
                          className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink"
                        >
                          <option value="EARN">Award points (+)</option>
                          <option value="REDEEM">Redeem reward (-)</option>
                          <option value="ADJUST">Manual adjustment</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="txPoints"
                          className="block text-xs font-medium text-ink"
                        >
                          Points
                        </label>
                        <input
                          id="txPoints"
                          type="number"
                          required
                          value={txPoints}
                          onChange={(e) => setTxPoints(e.target.value)}
                          className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 font-mono text-sm text-ink"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="txReason"
                        className="block text-xs font-medium text-ink"
                      >
                        Reason
                      </label>
                      <input
                        id="txReason"
                        required
                        value={txReason}
                        onChange={(e) => setTxReason(e.target.value)}
                        placeholder="In-store purchase, redeemed Free Espresso, etc."
                        className="mt-1 block w-full rounded-control border border-line-strong bg-surface px-3 py-1.5 text-sm text-ink"
                      />
                    </div>

                    <Button type="submit" variant="primary" size="sm" loading={savingTx}>
                      Record points
                    </Button>
                  </form>

                  {/* Fixed-height 3-row preview matching Point Rewards Catalog */}
                  <div className="h-[132px] overflow-hidden">
                    {customerTransactions.length === 0 ? (
                      <div className="flex h-full items-center justify-center rounded-control border border-dashed border-line text-xs text-muted">
                        No points activity for this customer yet.
                      </div>
                    ) : (
                      <ul className="divide-y divide-line">
                        {customerTransactions.slice(0, 3).map((tx) => (
                          <li
                            key={tx.id}
                            className="flex h-11 items-center justify-between gap-3 px-2 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="truncate font-medium text-ink">
                                {tx.reason}
                              </span>
                              <span className="shrink-0 text-muted">
                                {new Date(tx.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                            <span
                              className={`shrink-0 font-mono font-semibold ${
                                tx.points >= 0 ? "text-success" : "text-danger"
                              }`}
                            >
                              {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-line pt-3">
                    <span className="text-xs text-muted">
                      Showing latest {Math.min(3, customerTransactions.length)} of{" "}
                      {customerTransactions.length}
                    </span>
                    <Link
                      href={`/businesses/${businessId}/loyalty/activities${
                        selectedCustomerId
                          ? `?customerId=${encodeURIComponent(selectedCustomerId)}`
                          : ""
                      }`}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      See all activities →
                    </Link>
                  </div>
                </div>
              )}
            </Panel>
          </div>

          {/* Counter Sign-Up QR Poster (prints cleanly on its own!) */}
          <section className="rounded-container border border-line bg-surface p-5 sm:p-6 shadow-card print:border-none print:shadow-none print:p-0">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between print:flex-col print:items-center print:text-center">
              <div className="space-y-2 max-w-lg print:hidden">
                <p className="text-xs font-semibold uppercase tracking-wider text-pop">
                  Counter Sign-Up Poster
                </p>
                <h2 className="display text-xl text-ink">
                  Let walk-in customers enroll in 10 seconds
                </h2>
                <p className="text-sm text-muted">
                  Print or display this QR code at your counter. Scanning opens your
                  DireConnect storefront where customers can enroll and track their
                  loyalty points.
                </p>
                <p className="break-all rounded-control bg-sunken px-3 py-1.5 font-mono text-xs text-ink">
                  {enrollUrl}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button variant="primary" size="sm" onClick={handleCopyEnrollUrl}>
                    {copiedLink ? "Copied!" : "Copy enrollment link"}
                  </Button>
                  {qrDataUrl && (
                    <a
                      href={qrDataUrl}
                      download={`${(currentBusiness?.name || "business").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-loyalty-qr.png`}
                      className="inline-flex h-9 items-center rounded-control border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-sunken"
                    >
                      Download QR PNG
                    </a>
                  )}
                  <Button variant="secondary" size="sm" onClick={() => window.print()}>
                    Print poster
                  </Button>
                </div>
              </div>

              {qrDataUrl && (
                <div className="shrink-0 rounded-container border-2 border-dashed border-pop/40 bg-canvas p-5 text-center print:mx-auto print:my-12 print:p-10 print:border-pop">
                  <p className="hidden print:block text-xs font-semibold uppercase tracking-widest text-pop mb-2">
                    DireConnect Loyalty
                  </p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt={`QR code to enroll in ${currentBusiness?.name ?? "this business"}`}
                    className="mx-auto h-44 w-44 rounded-control print:h-64 print:w-64"
                  />
                  <p className="mt-3 font-display text-base font-semibold text-ink print:text-2xl">
                    {currentBusiness?.name ?? "DireConnect"}
                  </p>
                  <p className="text-xs text-muted print:text-sm print:mt-1">
                    Scan to join &amp; earn loyalty rewards
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <Dialog
        open={Boolean(selectedReward)}
        onClose={() => setSelectedReward(null)}
        title={selectedReward?.title ?? "Reward details"}
        description={
          selectedReward
            ? `${selectedReward.pointsRequired} points required`
            : undefined
        }
      >
        {selectedReward ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="accent">{selectedReward.pointsRequired} pts</Badge>
              {selectedReward.expiresAt &&
              new Date(selectedReward.expiresAt) <= new Date() ? (
                <Badge tone="danger">Expired</Badge>
              ) : selectedReward.isActive ? (
                <Badge tone="success">Active</Badge>
              ) : (
                <Badge tone="neutral">Paused</Badge>
              )}
            </div>

            <dl className="space-y-2.5 text-sm">
              {selectedReward.description ? (
                <div>
                  <dt className="text-xs font-medium text-muted">Description</dt>
                  <dd className="mt-0.5 text-ink">{selectedReward.description}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs font-medium text-muted">End date</dt>
                <dd className="mt-0.5 text-ink">
                  {selectedReward.expiresAt
                    ? new Date(selectedReward.expiresAt).toLocaleDateString()
                    : "No expiration date"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-muted">Max claims per customer</dt>
                <dd className="mt-0.5 text-ink">
                  {selectedReward.maxRedemptionsPerCustomer
                    ? `${selectedReward.maxRedemptionsPerCustomer} per customer`
                    : "Unlimited"}
                </dd>
              </div>
              {selectedReward.exclusions ? (
                <div>
                  <dt className="text-xs font-medium text-muted">Exclusions</dt>
                  <dd className="mt-0.5 text-ink">{selectedReward.exclusions}</dd>
                </div>
              ) : null}
              {selectedReward.terms ? (
                <div>
                  <dt className="text-xs font-medium text-muted">Usage terms</dt>
                  <dd className="mt-0.5 text-ink">{selectedReward.terms}</dd>
                </div>
              ) : null}
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleToggleReward(selectedReward)}
                >
                  {selectedReward.isActive ? "Pause reward" : "Activate reward"}
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    const target = selectedReward;
                    setSelectedReward(null);
                    setRewardToDelete(target);
                  }}
                >
                  Delete
                </Button>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setSelectedReward(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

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
        onConfirm={handleConfirmDeleteReward}
      />
    </PageContainer>
  );
}
