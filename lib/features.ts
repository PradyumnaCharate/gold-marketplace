import type { Entitlements } from "./types";

/** One place that turns backend entitlements into UI switches. Anything undefined is off. */
export function features(e: Entitlements | null | undefined) {
  const x = e ?? {};
  return {
    wishlist: x.wishlist === true,
    reviews: x.reviews === true,
    accounts: x.customerAccounts === true,
    googleLogin: x.googleLogin === true,
    guestCheckout: x.guestCheckout !== false,
    variants: x.variants === true,
    multiImage: x.multiImage !== false,
    questions: x.productQuestions === true,
    // modules built later: integration points, off until the backend reports them
    tryOn: x.tryOn === true,
    cast: x.cast === true,
    homeTry: x.homeTry === true,
    contentPages: x.contentPages === true,
  };
}

export type Features = ReturnType<typeof features>;
