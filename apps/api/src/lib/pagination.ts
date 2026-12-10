const MAX_PAGE_LIMIT = 500;

export type PaginationParams =
  | { paginated: false; skip?: undefined; take?: undefined }
  | { paginated: true; skip: number; take: number };

export function parsePagination(
  query: Record<string, unknown>,
): PaginationParams | { error: string } {
  const rawLimit = query.limit;
  const rawOffset = query.offset;

  if (rawLimit === undefined && rawOffset === undefined) {
    return { paginated: false };
  }

  let take = 100;
  if (rawLimit !== undefined) {
    const parsed = Number(rawLimit);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_PAGE_LIMIT) {
      return {
        error: `limit must be an integer between 1 and ${MAX_PAGE_LIMIT}`,
      };
    }
    take = parsed;
  }

  let skip = 0;
  if (rawOffset !== undefined) {
    const parsed = Number(rawOffset);
    if (!Number.isInteger(parsed) || parsed < 0) {
      return { error: "offset must be a non-negative integer" };
    }
    skip = parsed;
  }

  return { paginated: true, skip, take };
}
