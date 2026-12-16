export interface PortalBusiness {
  id: string;
  name: string;
  description: string | null;
  website: string | null;
}

export interface PortalEnrollmentSummary {
  customerId: string;
  businessId: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  emailOptIn: boolean;
  unsubscribedAt: string | null;
  enrolledAt: string;
  pointsBalance: number;
  activeRewardsCount: number;
  business: PortalBusiness;
}

export interface PortalReward {
  id: string;
  title: string;
  description: string | null;
  exclusions?: string | null;
  terms?: string | null;
  expiresAt?: string | null;
  maxRedemptionsPerCustomer?: number | null;
  pointsRequired: number;
}

export interface PortalPointTransaction {
  id: string;
  points: number;
  type: "EARN" | "REDEEM" | "ADJUST";
  reason: string;
  createdAt: string;
}

export interface PortalPendingRedemption {
  id: string;
  rewardId: string;
  rewardTitle: string;
  claimCode: string;
  pointsCost: number;
  createdAt: string;
}

export interface PortalEnrollmentDetail {
  enrollment: {
    customerId: string;
    businessId: string;
    firstName: string;
    lastName: string | null;
    email: string | null;
    emailOptIn: boolean;
    unsubscribedAt: string | null;
    enrolledAt: string;
  };
  business: PortalBusiness;
  pointsBalance: number;
  availablePoints: number;
  rewards: PortalReward[];
  pendingRedemptions: PortalPendingRedemption[];
  transactions: PortalPointTransaction[];
}

export interface SubscriptionUpdateResponse {
  customerId: string;
  businessId: string;
  emailOptIn: boolean;
  unsubscribedAt: string | null;
}

export interface DirectoryBusinessSummary {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  location: string | null;
  website: string | null;
  activeRewardsCount: number;
  featuredReward: { title: string; pointsRequired: number } | null;
}

export interface DirectoryListResponse {
  businesses: DirectoryBusinessSummary[];
  categories: string[];
}

export interface DirectoryBusinessDetail {
  business: {
    id: string;
    name: string;
    description: string | null;
    category: string | null;
    location: string | null;
    website: string | null;
  };
  rewards: PortalReward[];
}

export interface EnrollBusinessResponse {
  enrolled: boolean;
  alreadyEnrolled: boolean;
  customerId: string;
  businessId: string;
  emailOptIn: boolean;
  unsubscribedAt: string | null;
}

export class PortalApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PortalApiError";
    this.status = status;
  }
}

export function getApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/+$/, "");
}

async function portalFetch<T>(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof payload?.error === "string"
        ? payload.error
        : `Request failed with status ${res.status}`;
    throw new PortalApiError(message, res.status);
  }

  return payload as T;
}

export async function fetchEnrollments(token: string): Promise<PortalEnrollmentSummary[]> {
  const data = await portalFetch<{ enrollments: PortalEnrollmentSummary[] }>(
    "/api/portal/enrollments",
    token,
  );
  return data.enrollments;
}

export async function fetchEnrollmentDetail(
  token: string,
  businessId: string,
): Promise<PortalEnrollmentDetail> {
  return portalFetch<PortalEnrollmentDetail>(
    `/api/portal/enrollments/${encodeURIComponent(businessId)}`,
    token,
  );
}

export async function updateEnrollmentSubscription(
  token: string,
  businessId: string,
  emailOptIn: boolean,
): Promise<SubscriptionUpdateResponse> {
  return portalFetch<SubscriptionUpdateResponse>(
    `/api/portal/enrollments/${encodeURIComponent(businessId)}/subscription`,
    token,
    {
      method: "PATCH",
      body: JSON.stringify({ emailOptIn }),
    },
  );
}

export async function enrollInBusiness(
  token: string,
  businessId: string,
  options: { emailOptIn: boolean; firstName?: string; lastName?: string },
): Promise<EnrollBusinessResponse> {
  return portalFetch<EnrollBusinessResponse>(
    `/api/portal/enrollments/${encodeURIComponent(businessId)}`,
    token,
    {
      method: "POST",
      body: JSON.stringify(options),
    },
  );
}

export async function claimReward(
  token: string,
  businessId: string,
  rewardId: string,
): Promise<{ redemption: PortalPendingRedemption; availablePoints: number }> {
  return portalFetch<{ redemption: PortalPendingRedemption; availablePoints: number }>(
    `/api/portal/enrollments/${encodeURIComponent(businessId)}/rewards/${encodeURIComponent(rewardId)}/claim`,
    token,
    { method: "POST" },
  );
}

export async function cancelRewardClaim(
  token: string,
  businessId: string,
  redemptionId: string,
): Promise<void> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/portal/enrollments/${encodeURIComponent(businessId)}/redemptions/${encodeURIComponent(redemptionId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new PortalApiError(
      typeof payload?.error === "string" ? payload.error : `Request failed (${res.status})`,
      res.status,
    );
  }
}

async function publicFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${getApiBaseUrl()}${path}`);
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof payload?.error === "string"
        ? payload.error
        : `Request failed with status ${res.status}`;
    throw new PortalApiError(message, res.status);
  }
  return payload as T;
}

export async function fetchDirectoryBusinesses(params?: {
  q?: string;
  category?: string;
}): Promise<DirectoryListResponse> {
  const search = new URLSearchParams();
  if (params?.q?.trim()) search.set("q", params.q.trim());
  if (params?.category?.trim()) search.set("category", params.category.trim());
  const qs = search.toString();
  return publicFetch<DirectoryListResponse>(
    `/api/directory/businesses${qs ? `?${qs}` : ""}`,
  );
}

export async function fetchDirectoryBusinessDetail(
  businessId: string,
): Promise<DirectoryBusinessDetail> {
  return publicFetch<DirectoryBusinessDetail>(
    `/api/directory/businesses/${encodeURIComponent(businessId)}`,
  );
}

export interface RewardProgress {
  percent: number;
  remaining: number;
  unlocked: boolean;
}

export function computeRewardProgress(
  pointsBalance: number,
  pointsRequired: number,
): RewardProgress {
  const safeBalance = Math.max(0, pointsBalance);
  const safeRequired = Math.max(1, pointsRequired);
  const remaining = Math.max(0, safeRequired - safeBalance);
  const percent = Math.min(100, Math.round((safeBalance / safeRequired) * 100));
  return {
    percent,
    remaining,
    unlocked: safeBalance >= safeRequired,
  };
}

export function formatPoints(points: number): string {
  return new Intl.NumberFormat("en-US").format(points);
}
