import { Button } from "./button";
import { Icon } from "./icons";

export function Pagination({
  page,
  pageCount,
  from,
  to,
  total,
  onPageChange,
  pageSize,
  pageSizeOptions,
  onPageSizeChange,
}: {
  page: number;
  pageCount: number;
  from: number;
  to: number;
  total: number;
  onPageChange: (page: number) => void;
  pageSize?: number;
  pageSizeOptions?: number[];
  onPageSizeChange?: (pageSize: number) => void;
}) {
  const hasPageSizeControl =
    pageSize !== undefined &&
    pageSizeOptions !== undefined &&
    pageSizeOptions.length > 0 &&
    onPageSizeChange !== undefined;

  if (total === 0 || (!hasPageSizeControl && pageCount <= 1)) {
    return null;
  }

  return (
    <nav
      aria-label="Pagination"
      className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
    >
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[13px] text-muted">
          Showing {from}–{to} of {total}
        </p>
        {hasPageSizeControl ? (
          <label className="inline-flex items-center gap-1.5 text-[13px] text-muted">
            <span className="sr-only">Items per page</span>
            <select
              aria-label="Items per page"
              value={String(pageSize)}
              onChange={(event) => onPageSizeChange(Number(event.target.value) || pageSize)}
              className="h-8 rounded-control border border-line-strong bg-surface px-2 text-xs font-medium text-ink"
            >
              {pageSizeOptions.map((option) => (
                <option key={option} value={String(option)}>
                  {option} per page
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {pageCount > 1 ? (
        <div className="flex gap-2">
          <Button size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
            <Icon name="chevronLeft" />
            Previous
          </Button>
          <Button size="sm" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
            Next
            <Icon name="chevronRight" />
          </Button>
        </div>
      ) : null}
    </nav>
  );
}
