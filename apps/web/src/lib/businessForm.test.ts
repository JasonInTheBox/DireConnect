import { describe, expect, it } from "vitest";
import { businessFormValues, businessPayload } from "./businessForm";

describe("businessFormValues", () => {
  it("starts empty with public directory listing enabled by default", () => {
    expect(businessFormValues()).toEqual({
      name: "",
      description: "",
      category: "",
      location: "",
      isPublic: true,
      email: "",
      phone: "",
      website: "",
    });
  });

  it("prefills from a business, turning nulls into empty strings", () => {
    expect(
      businessFormValues({
        id: "b1",
        ownerId: "u1",
        name: "Corner Bakery",
        description: null,
        category: "Coffee & Bakery",
        location: "Seattle, WA",
        isPublic: false,
        email: "hello@bakery.test",
      }),
    ).toEqual({
      name: "Corner Bakery",
      description: "",
      category: "Coffee & Bakery",
      location: "Seattle, WA",
      isPublic: false,
      email: "hello@bakery.test",
      phone: "",
      website: "",
    });
  });
});

describe("businessPayload", () => {
  it("trims every string field and preserves isPublic", () => {
    expect(
      businessPayload({
        name: "  Night Market ",
        description: " Late snacks ",
        category: " Dining ",
        location: " Portland, OR ",
        isPublic: true,
        email: " a@b.co ",
        phone: " 555 ",
        website: " example.com ",
      }),
    ).toEqual({
      name: "Night Market",
      description: "Late snacks",
      category: "Dining",
      location: "Portland, OR",
      isPublic: true,
      email: "a@b.co",
      phone: "555",
      website: "example.com",
    });
  });
});
