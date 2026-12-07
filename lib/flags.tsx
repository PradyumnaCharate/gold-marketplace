"use client";
import { createContext, useContext } from "react";

export interface Flags {
  wishlist: boolean;
  accounts: boolean;
  guestCheckout: boolean;
  googleLogin: boolean;
  /** public Google OAuth client id of the shop; empty = the button is shown but answers with a friendly message */
  googleClientId: string;
  discounts: boolean;
  tryOn: boolean;
  cast: boolean;
  homeTry: boolean;
  /** Cast receiver application id (public); empty = the default media receiver */
  castAppId: string;
  shopName: string;
  themeColor?: string;
}

const Ctx = createContext<Flags>({ wishlist: false, accounts: false, guestCheckout: true, googleLogin: false, googleClientId: "", discounts: false, tryOn: false, cast: false, homeTry: false, castAppId: "", shopName: "" });
export const FlagsProvider = Ctx.Provider;
export const useFlags = () => useContext(Ctx);
