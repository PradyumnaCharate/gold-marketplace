import { describe, expect, it } from "vitest";
import { authHref } from "@/components/auth/flow";
import { useAuthModal } from "@/lib/auth-modal";

describe("authHref (no-JS fallback targets of every login entry point)", () => {
  it("maps views to the real pages and carries next only where the page uses it", () => {
    expect(authHref("login", null)).toBe("/login");
    expect(authHref("login", "/checkout")).toBe("/login?next=%2Fcheckout");
    expect(authHref("register", "/wishlist")).toBe("/register?next=%2Fwishlist");
    expect(authHref("verify", "/account", { email: "a@b.co" })).toBe("/verify-email?email=a%40b.co&next=%2Faccount");
    expect(authHref("forgot", "/account")).toBe("/forgot-password");
    expect(authHref("reset", "/account", { email: "a@b.co" })).toBe("/reset-password?email=a%40b.co");
    expect(authHref("login", null, { notice: "reset" })).toBe("/login?reset=1");
    expect(authHref("login", null, { notice: "registered" })).toBe("/login?registered=1");
  });
});

describe("auth modal store", () => {
  it("opens on login by default, switches views and forgets the callback on close", () => {
    const s = useAuthModal.getState();
    let called = 0;
    s.openAuth({ next: "/cart", onDone: () => called++ });
    expect(useAuthModal.getState()).toMatchObject({ open: true, view: "login", next: "/cart" });
    useAuthModal.getState().setView("verify", { email: "x@y.co" });
    expect(useAuthModal.getState()).toMatchObject({ view: "verify", email: "x@y.co" });
    useAuthModal.getState().close();
    expect(useAuthModal.getState().open).toBe(false);
    expect(useAuthModal.getState().onDone).toBeNull();
    expect(called).toBe(0);
    useAuthModal.getState().openAuth({ view: "register" });
    expect(useAuthModal.getState()).toMatchObject({ view: "register", email: "", notice: null });
  });
});
