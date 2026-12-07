import { describe, expect, it } from "vitest";
import { codBlocked, codMessage, pickMethod, type PayMethod } from "@/lib/cod";
import { describeCheckoutError } from "@/lib/checkout-errors";

const cod = (max: number | null, currency = "INR"): PayMethod => ({ provider: "manual", mode: null, label: "Cash on delivery", maxOrderMinor: max, currency });
const rz: PayMethod = { provider: "razorpay", mode: "test" };

describe("codBlocked", () => {
  it("never blocks without a limit, or other methods", () => {
    expect(codBlocked(cod(null), 99999999, "INR")).toBe(false);
    expect(codBlocked({ provider: "manual", mode: null }, 99999999, "INR")).toBe(false);
    expect(codBlocked(rz, 99999999, "INR")).toBe(false);
  });
  it("blocks only strictly above the limit (grand total with shipping)", () => {
    expect(codBlocked(cod(500000), 500000, "INR")).toBe(false);
    expect(codBlocked(cod(500000), 500001, "INR")).toBe(true);
  });
  it("blocks when the cart is in another currency than the limit", () => {
    expect(codBlocked(cod(500000), 100, "USD")).toBe(true);
  });
});

describe("codMessage", () => {
  it("points to online payment when one exists, with the limit in rupees", () => {
    expect(codMessage(cod(5000000), [cod(5000000), rz])).toBe("Cash on delivery is available up to ₹50,000. Please pay online for this order.");
  });
  it("without online payment says the order is above the limit, never mentions support", () => {
    const m = codMessage(cod(5000000), [cod(5000000)]);
    expect(m).toBe("This order is above the limit for cash on delivery.");
    expect(m).not.toMatch(/support|contact|platform|plan/i);
  });
});

describe("pickMethod", () => {
  it("keeps the current choice when allowed, else the first allowed, else none", () => {
    expect(pickMethod([cod(100000), rz], "manual", 50000, "INR")).toBe("manual");
    expect(pickMethod([cod(100000), rz], "manual", 200000, "INR")).toBe("razorpay");
    expect(pickMethod([cod(100000)], "manual", 200000, "INR")).toBe("");
    expect(pickMethod([cod(100000), rz], "", 50000, "INR")).toBe("manual");
    expect(pickMethod([cod(100000), rz], "razorpay", 200000, "INR")).toBe("razorpay");
  });
});

describe("COD_LIMIT checkout error", () => {
  it("is a friendly message with the limit, or the no-online variant", () => {
    expect(describeCheckoutError({ code: "COD_LIMIT", message: "x", details: { maxOrderMinor: 5000000, onlineAvailable: true } }).message).toBe("Cash on delivery is available up to ₹50,000. Please pay online for this order.");
    expect(describeCheckoutError({ code: "COD_LIMIT", message: "x", details: { maxOrderMinor: 5000000, onlineAvailable: false } }).message).toBe("This order is above the limit for cash on delivery.");
  });
});
