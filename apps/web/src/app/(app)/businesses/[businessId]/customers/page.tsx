"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CsvImportDialog } from "@/components/customers/csv-import-dialog";
import { CustomerFormDialog } from "@/components/customers/customer-form-dialog";
import { CustomerTable } from "@/components/customers/customer-table";
import { CustomersToolbar } from "@/components/customers/customers-toolbar";
import { ShareSignupDialog } from "@/components/customers/share-signup-dialog";
import { useBusinesses } from "@/components/shell/businesses-provider";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icons";
import { PageContainer, PageHeader } from "@/components/ui/page-header";
import { Pagination } from "@/components/ui/pagination";
import { ListSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState, RefreshErrorBanner } from "@/components/ui/state";
import { useToast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/apiClient";
import { customersToCsv } from "@/lib/customerCsv";
import {
  customerCountLabel,
  filterCustomers,
  fullName,
  paginate,
  sortCustomers,
  type ConsentFilter,
  type CustomerSort,
} from "@/lib/customers";
import { pluralize } from "@/lib/format";
import type { Customer } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { useFocusRescue } from "@/lib/useFocusRescue";

export default function CustomersPage() {
  const { businessId } = useParams<{ businessId: string }>();
  // Keyed so search, filter, page and open dialogs reset when the business changes.
  return <CustomersView key={businessId} businessId={businessId} />;
}

/** Says why the list is empty: a search that found nothing, or only the consent filter hiding everyone. */
function noMatchCopy(query: string, filter: ConsentFilter): { title: string; description: string } {
  if (!query.trim() && filter === "opted-in") {
    return {
      title: "No customers are opted in to email",
      description: "Customers appear here once they’ve agreed to receive your emails.",
    };
  }
  if (!query.trim() && filter === "not-opted-in") {
    return {
      title: "Everyone is opted in to email",
      description: "Every customer has agreed to receive your emails.",
    };
  }
  return {
    title: "No customers match your search",
    description: "Try a different name, email or phone number.",
  };
}

function CustomersView({ businessId }: { businessId: string }) {
  const { businesses } = useBusinesses();
  const toast = useToast();
  const business = businesses.find((item) => item.id === businessId);
  const businessName = business?.name ?? "Business";
  const { data, error, slow, refetch } = useApi<Customer[]>(
    `/api/businesses/${businessId}/customers`,
  );
  const arm = useFocusRescue(data);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ConsentFilter>("all");
  const [sort, setSort] = useState<CustomerSort>("newest");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [sharingSignup, setSharingSignup] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState<Customer | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // An emptied list must not leave an old search or filter hiding the next customer added.
  const listEmpty = data !== null && data.length === 0;
  useEffect(() => {
    if (listEmpty) {
      setQuery("");
      setFilter("all");
      setSort("newest");
      setPage(1);
      setSelectedIds(new Set());
    }
  }, [listEmpty]);

  const customers = data ?? [];
  const filtered = sortCustomers(filterCustomers(customers, query, filter), sort);
  const visible = paginate(filtered, page);
  const noMatch = noMatchCopy(query, filter);

  function toggleSelect(id: string) {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleSelectAll() {
    const pageIds = visible.items.map((item) => item.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((previous) => {
      const next = new Set(previous);
      for (const id of pageIds) {
        if (allSelected) {
          next.delete(id);
        } else {
          next.add(id);
        }
      }
      return next;
    });
  }

  function exportCsv() {
    const csv = customersToCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const slug = businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "customers";
    link.href = url;
    link.download = `${slug}-customers.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function changeQuery(next: string) {
    setQuery(next);
    setPage(1);
  }

  function changeFilter(next: ConsentFilter) {
    setFilter(next);
    setPage(1);
  }

  function clearFilters() {
    setQuery("");
    setFilter("all");
    setPage(1);
  }

  return (
    <PageContainer>
      <PageHeader
        breadcrumbs={[
          { label: "Businesses", href: "/businesses" },
          { label: businessName, href: `/businesses/${businessId}/dashboard` },
          { label: "Customers" },
        ]}
        title="Customers"
        description="The people you keep in touch with. Only customers who agreed to receive emails are included in campaigns."
        actions={
          <>
            <Button variant="secondary" onClick={() => setSharingSignup(true)}>
              Share signup link
            </Button>
            <Button variant="secondary" onClick={() => setImporting(true)}>
              Import CSV
            </Button>
            {customers.length > 0 ? (
              <Button variant="secondary" onClick={exportCsv}>
                Export CSV
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Icon name="plus" />
              Add customer
            </Button>
          </>
        }
      />

      {data !== null && error ? (
        <RefreshErrorBanner
          message="Couldn’t refresh customers. Showing the earlier list."
          onRetry={refetch}
        />
      ) : null}

      {data === null && error === null ? (
        <ListSkeleton slow={slow} />
      ) : data === null && error ? (
        <ErrorState title="Couldn’t load customers" message={error.message} onRetry={refetch} />
      ) : customers.length === 0 ? (
        <EmptyState
          icon="users"
          title="No customers yet"
          description="Add the people you want to keep in touch with. Only customers who agreed to receive emails will get your campaigns."
          action={
            <Button variant="primary" onClick={() => setCreating(true)}>
              Add your first customer
            </Button>
          }
        />
      ) : (
        <>
          <CustomersToolbar
            query={query}
            onQueryChange={changeQuery}
            filter={filter}
            onFilterChange={changeFilter}
            sort={sort}
            onSortChange={(next) => {
              setSort(next);
              setPage(1);
            }}
            countLabel={customerCountLabel(filtered.length, customers.length)}
          />
          {selectedIds.size > 0 ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-sunken px-3 py-2 text-sm">
              <span className="font-medium text-ink">
                {pluralize(selectedIds.size, "customer")} selected
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
                  Clear selection
                </Button>
                <Button size="sm" variant="danger" onClick={() => setBulkDeleting(true)}>
                  <Icon name="trash" />
                  Delete selected
                </Button>
              </div>
            </div>
          ) : null}
          {filtered.length === 0 ? (
            <EmptyState
              icon="search"
              title={noMatch.title}
              description={noMatch.description}
              action={<Button onClick={clearFilters}>Clear filters</Button>}
            />
          ) : (
            <>
              <CustomerTable
                customers={visible.items}
                onEdit={setEditing}
                onDelete={setDeleting}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onToggleSelectAll={toggleSelectAll}
              />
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

      <CustomerFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        businessId={businessId}
        onSaved={() => {
          arm();
          refetch();
        }}
      />
      <CustomerFormDialog
        open={editing !== null}
        customer={editing}
        onClose={() => setEditing(null)}
        businessId={businessId}
        onSaved={() => {
          arm();
          refetch();
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting ? fullName(deleting) : "this customer"}?`}
        description="This removes the customer from this business. This can’t be undone."
        confirmLabel="Delete customer"
        onConfirm={async () => {
          if (!deleting) {
            return;
          }
          await apiFetch(`/api/businesses/${businessId}/customers/${deleting.id}`, {
            method: "DELETE",
          });
          refetch();
          toast.success("Customer deleted");
        }}
      />
      <CsvImportDialog
        open={importing}
        businessId={businessId}
        onClose={() => setImporting(false)}
        onImported={() => {
          arm();
          refetch();
        }}
      />
      <ShareSignupDialog
        available={business?.verificationStatus === "VERIFIED" && business.isPublic === true}
        open={sharingSignup}
        businessId={businessId}
        businessName={businessName}
        onClose={() => setSharingSignup(false)}
      />
      <ConfirmDialog
        open={bulkDeleting}
        onClose={() => setBulkDeleting(false)}
        title={`Delete ${pluralize(selectedIds.size, "selected customer")}?`}
        description="This removes all selected customers from this business. This can’t be undone."
        confirmLabel={`Delete ${selectedIds.size}`}
        onConfirm={async () => {
          const ids = Array.from(selectedIds);
          if (ids.length === 0) {
            return;
          }
          const result = await apiFetch<{ deletedCount: number }>(
            `/api/businesses/${businessId}/customers/bulk-delete`,
            {
              method: "POST",
              body: { ids },
            },
          );
          setSelectedIds(new Set());
          refetch();
          toast.success(`Deleted ${pluralize(result.deletedCount, "customer")}`);
        }}
      />
    </PageContainer>
  );
}
