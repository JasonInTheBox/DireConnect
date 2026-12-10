import type { Customer } from "./types";

export type CsvImportRow = {
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
  notes?: string;
  emailOptIn: boolean;
  smsOptIn: boolean;
};

export type CsvParseResult = {
  rows: CsvImportRow[];
  errors: Array<{ line: number; message: string }>;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeCsvCell(value: string | null | undefined): string {
  const raw = value ?? "";
  // Prevent spreadsheet formula injection (=, +, -, @, tab, CR) when opened in Excel/Sheets.
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export function customersToCsv(customers: Customer[]): string {
  const header = [
    "firstName",
    "lastName",
    "email",
    "phone",
    "emailOptIn",
    "smsOptIn",
    "notes",
  ].join(",");

  const lines = customers.map((customer) =>
    [
      escapeCsvCell(customer.firstName),
      escapeCsvCell(customer.lastName),
      escapeCsvCell(customer.email),
      escapeCsvCell(customer.phone),
      customer.emailOptIn && !customer.unsubscribedAt ? "true" : "false",
      customer.smsOptIn && !customer.unsubscribedAt ? "true" : "false",
      escapeCsvCell(customer.notes),
    ].join(","),
  );

  return [header, ...lines].join("\r\n");
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((fields) => fields.some((field) => field.trim().length > 0));
}

function normalizeHeader(value: string): string {
  return value.replace(/^\uFEFF/, "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function parseBooleanCell(value: string | undefined): boolean {
  const normalized = (value ?? "").trim().toLowerCase();
  return normalized === "true" || normalized === "yes" || normalized === "1" || normalized === "y";
}

export function parseCustomersCsv(text: string): CsvParseResult {
  const grid = parseCsvLines(text);
  if (grid.length < 2) {
    return {
      rows: [],
      errors: [{ line: 1, message: "CSV must include a header row and at least one customer row." }],
    };
  }

  const headers = grid[0].map(normalizeHeader);
  const col = (aliases: string[]) => headers.findIndex((h) => aliases.includes(h));

  const firstNameIdx = col(["firstname", "first", "name"]);
  const lastNameIdx = col(["lastname", "last", "surname"]);
  const emailIdx = col(["email", "emailaddress"]);
  const phoneIdx = col(["phone", "phonenumber", "mobile"]);
  const notesIdx = col(["notes", "note"]);
  const emailOptInIdx = col(["emailoptin", "emailconsent", "subscribed"]);
  const smsOptInIdx = col(["smsoptin", "smsconsent"]);

  if (firstNameIdx === -1) {
    return {
      rows: [],
      errors: [{ line: 1, message: 'Missing required "firstName" (or "first_name") column.' }],
    };
  }

  const rows: CsvImportRow[] = [];
  const errors: Array<{ line: number; message: string }> = [];

  for (let index = 1; index < grid.length; index += 1) {
    const lineNumber = index + 1;
    const fields = grid[index];
    const read = (idx: number) => (idx >= 0 ? (fields[idx] ?? "").trim() : "");

    const firstName = read(firstNameIdx);
    if (!firstName) {
      errors.push({ line: lineNumber, message: "First name is required." });
      continue;
    }

    const email = read(emailIdx);
    if (email && !EMAIL_RE.test(email)) {
      errors.push({ line: lineNumber, message: `Invalid email address "${email}".` });
      continue;
    }

    const notes = read(notesIdx);
    if (notes.length > 2000) {
      errors.push({ line: lineNumber, message: "Notes must be under 2,000 characters." });
      continue;
    }

    rows.push({
      firstName,
      lastName: read(lastNameIdx) || undefined,
      email: email || undefined,
      phone: read(phoneIdx) || undefined,
      notes: notes || undefined,
      emailOptIn: emailOptInIdx >= 0 ? parseBooleanCell(fields[emailOptInIdx]) : false,
      smsOptIn: smsOptInIdx >= 0 ? parseBooleanCell(fields[smsOptInIdx]) : false,
    });
  }

  return { rows, errors };
}
