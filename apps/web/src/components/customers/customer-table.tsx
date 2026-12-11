"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icons";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { emailConsentOf, fullName } from "@/lib/customers";
import type { Customer } from "@/lib/types";

type Handlers = {
  onEdit: (customer: Customer) => void;
  onDelete: (customer: Customer) => void;
  selectedIds?: ReadonlySet<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: () => void;
};

function Missing({ label }: { label: string }) {
  return (
    <span className="text-muted">
      <span aria-hidden="true">—</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

function ConsentBadges({ customer }: { customer: Customer }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {emailConsentOf(customer) === "opted-in" ? (
        <Badge tone="success" icon="check">
          Email opted in
        </Badge>
      ) : (
        <Badge icon="minus">Email not opted in</Badge>
      )}
      {customer.smsOptIn ? <Badge icon="check">SMS opted in</Badge> : null}
    </span>
  );
}

/** Edit and delete sit in every row, so neither is hidden behind a menu. */
function RowActions({ customer, onEdit, onDelete }: { customer: Customer } & Handlers) {
  const name = fullName(customer);
  const button =
    "flex min-h-10 min-w-10 items-center justify-center rounded-control text-muted transition-colors hover:bg-sunken lg:min-h-9 lg:min-w-9";

  return (
    <span className="inline-flex">
      <button type="button" onClick={() => onEdit(customer)} aria-label={`Edit ${name}`} title="Edit" className={`${button} hover:text-ink`}>
        <Icon name="edit" />
      </button>
      <button type="button" onClick={() => onDelete(customer)} aria-label={`Delete ${name}`} title="Delete" className={`${button} hover:text-danger`}>
        <Icon name="trash" />
      </button>
    </span>
  );
}

function Truncated({ children }: { children: ReactNode }) {
  return <div className="min-w-0 truncate">{children}</div>;
}

/** A table from `lg` up; stacked cards below, where a table would be cramped. */
export function CustomerTable({
  customers,
  onEdit,
  onDelete,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
}: { customers: Customer[] } & Handlers) {
  const selectable = Boolean(selectedIds && onToggleSelect && onToggleSelectAll);
  const allSelected =
    selectable && customers.length > 0 && customers.every((c) => selectedIds!.has(c.id));

  return (
    <>
      <div className="hidden lg:block">
        <Table caption="Customers" fixed>
          <THead>
            <tr>
              {selectable ? (
                <Th className="w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all customers on this page"
                    checked={allSelected}
                    onChange={onToggleSelectAll}
                    className="h-4 w-4 cursor-pointer accent-accent"
                  />
                </Th>
              ) : null}
              <Th className="w-[26%]">Name</Th>
              <Th className="w-[34%]">Email</Th>
              <Th className="w-36">Phone</Th>
              <Th className="w-44">Consent</Th>
              <Th className="w-24">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {customers.map((customer) => (
              <Tr key={customer.id}>
                {selectable ? (
                  <Td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${fullName(customer)}`}
                      checked={selectedIds!.has(customer.id)}
                      onChange={() => onToggleSelect!(customer.id)}
                      className="h-4 w-4 cursor-pointer accent-accent"
                    />
                  </Td>
                ) : null}
                <Td className="overflow-hidden">
                  <Truncated>
                    <span className="font-medium text-ink">{fullName(customer)}</span>
                  </Truncated>
                  {customer.notes ? (
                    <p className="truncate text-xs text-muted" title={customer.notes}>
                      {customer.notes}
                    </p>
                  ) : null}
                  {customer.tags && customer.tags.length > 0 ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {customer.tags.map((tag) => (
                        <Badge key={tag}>{tag}</Badge>
                      ))}
                    </div>
                  ) : null}
                </Td>
                <Td className="overflow-hidden">
                  <Truncated>{customer.email || <Missing label="No email" />}</Truncated>
                </Td>
                <Td className="overflow-hidden">
                  <Truncated>{customer.phone || <Missing label="No phone" />}</Truncated>
                </Td>
                <Td>
                  <ConsentBadges customer={customer} />
                </Td>
                <Td className="text-right">
                  <RowActions customer={customer} onEdit={onEdit} onDelete={onDelete} />
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </div>

      <ul className="space-y-2 lg:hidden">
        {customers.map((customer) => (
          <li key={customer.id} className="rounded-container border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-3">
                {selectable ? (
                  <input
                    type="checkbox"
                    aria-label={`Select ${fullName(customer)}`}
                    checked={selectedIds!.has(customer.id)}
                    onChange={() => onToggleSelect!(customer.id)}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-accent"
                  />
                ) : null}
                <div className="min-w-0 space-y-2">
                  <p className="truncate text-sm font-medium text-ink">{fullName(customer)}</p>
                  <ConsentBadges customer={customer} />
                  {customer.tags && customer.tags.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {customer.tags.map((tag) => (
                        <Badge key={tag}>{tag}</Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="-mr-2 -mt-2">
                <RowActions customer={customer} onEdit={onEdit} onDelete={onDelete} />
              </div>
            </div>
            <dl className="mt-3 space-y-1 text-[13px] text-muted">
              <div className="flex gap-2">
                <dt className="sr-only">Email</dt>
                <dd className="truncate">{customer.email || <Missing label="No email" />}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="sr-only">Phone</dt>
                <dd className="truncate">{customer.phone || <Missing label="No phone" />}</dd>
              </div>
              {customer.notes ? (
                <div className="flex gap-2">
                  <dt className="sr-only">Notes</dt>
                  <dd className="line-clamp-2">{customer.notes}</dd>
                </div>
              ) : null}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
