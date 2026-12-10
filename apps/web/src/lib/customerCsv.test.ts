import { describe, expect, it } from "vitest";
import { customersToCsv, parseCustomersCsv } from "./customerCsv";
import type { Customer } from "./types";

describe("customersToCsv", () => {
  it("formats customers as CSV and neutralizes formula-like cells", () => {
    const csv = customersToCsv([
      {
        id: "c1",
        ownerId: "u1",
        businessId: "b1",
        firstName: "Alice",
        lastName: 'O"Connor',
        email: "alice@example.com",
        phone: "555-0100",
        notes: "=SUM(A1:A2)",
        emailOptIn: true,
        smsOptIn: false,
        unsubscribedAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      } satisfies Customer,
    ]);

    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("firstName,lastName,email,phone,emailOptIn,smsOptIn,notes");
    expect(lines[1]).toBe('Alice,"O""Connor",alice@example.com,555-0100,true,false,\'=SUM(A1:A2)');
  });
});

describe("parseCustomersCsv", () => {
  it("parses valid rows with flexible headers and reports invalid lines", () => {
    const input = [
      "first_name,last_name,email,email_opt_in,notes",
      'Ada,Lovelace,ada@example.com,yes,"Likes, commas"',
      "Bob,,not-an-email,true,",
      ",MissingFirst,x@example.com,false,",
      "Grace,Hopper,grace@example.com,false,Regular",
    ].join("\n");

    const result = parseCustomersCsv(input);

    expect(result.rows).toEqual([
      {
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@example.com",
        phone: undefined,
        notes: "Likes, commas",
        emailOptIn: true,
        smsOptIn: false,
      },
      {
        firstName: "Grace",
        lastName: "Hopper",
        email: "grace@example.com",
        phone: undefined,
        notes: "Regular",
        emailOptIn: false,
        smsOptIn: false,
      },
    ]);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0].line).toBe(3);
    expect(result.errors[1].line).toBe(4);
  });

  it("requires a firstName header column", () => {
    const result = parseCustomersCsv("email,phone\na@example.com,555");
    expect(result.rows).toEqual([]);
    expect(result.errors[0].message).toMatch(/firstName/i);
  });
});
