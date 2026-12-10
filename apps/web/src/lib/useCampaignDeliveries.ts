"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "./apiClient";
import type { CampaignDelivery } from "./campaignDisplay";
import type { Campaign, CampaignAnalyticsResponse } from "./types";

/**
 * Delivery numbers for the non-draft campaigns on screen. Each request is independent, so one
 * failure only marks its own row as unavailable. Already-fetched campaign/status pairs are cached
 * so paginating or unrelated updates do not re-fetch unchanged rows. Drafts never trigger a request.
 */
export function useCampaignDeliveries(
  businessId: string,
  campaigns: Array<Pick<Campaign, "id" | "status">>,
): Record<string, CampaignDelivery> {
  const [deliveries, setDeliveries] = useState<Record<string, CampaignDelivery>>({});
  const fetchedKeysRef = useRef<Map<string, string>>(new Map());
  const prevBusinessRef = useRef(businessId);

  // The status is part of the key so a campaign that finishes sending is fetched again.
  const wanted = campaigns
    .filter((item) => item.status !== "DRAFT")
    .map((item) => `${item.id}:${item.status}`)
    .join(",");

  useEffect(() => {
    if (prevBusinessRef.current !== businessId) {
      prevBusinessRef.current = businessId;
      fetchedKeysRef.current.clear();
      setDeliveries({});
    }

    if (!wanted) {
      return;
    }

    const entries = wanted.split(",").map((entry) => {
      const [id, status] = entry.split(":");
      return { id, status };
    });

    const missing = entries.filter(
      ({ id, status }) => fetchedKeysRef.current.get(id) !== status,
    );

    if (missing.length === 0) {
      return;
    }

    const controller = new AbortController();

    setDeliveries((previous) => {
      const next = { ...previous };
      for (const { id } of missing) {
        next[id] = previous[id] ?? { status: "loading" };
      }
      return next;
    });

    Promise.allSettled(
      missing.map(({ id }) =>
        apiFetch<CampaignAnalyticsResponse>(
          `/api/businesses/${businessId}/campaigns/${id}/analytics`,
          { signal: controller.signal },
        ),
      ),
    ).then((results) => {
      if (controller.signal.aborted) {
        return;
      }
      setDeliveries((previous) => {
        const next = { ...previous };
        results.forEach((result, index) => {
          const { id, status } = missing[index];
          if (result.status === "fulfilled") {
            fetchedKeysRef.current.set(id, status);
            next[id] = { status: "ready", summary: result.value.summary };
          } else {
            next[id] = { status: "error" };
          }
        });
        return next;
      });
    });

    return () => controller.abort();
  }, [businessId, wanted]);

  return deliveries;
}
