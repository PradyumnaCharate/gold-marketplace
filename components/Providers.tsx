"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useAuthModal } from "@/lib/auth-modal";
import { useAuth } from "@/lib/auth-store";
import { FlagsProvider, type Flags } from "@/lib/flags";
import { watchShortlist } from "@/lib/shortlist";

function AuthInit({ wishlist }: { wishlist: boolean }) {
  const init = useAuth((s) => s.init);
  const customer = useAuth((s) => s.customer);
  const loadWishlist = useAuth((s) => s.loadWishlist);
  useEffect(() => {
    void init();
  }, [init]);
  useEffect(() => {
    if (customer && wishlist) void loadWishlist();
  }, [customer, wishlist, loadWishlist]);
  return null;
}

// the modal's code is downloaded the first time someone asks for it
const AuthModal = dynamic(() => import("./auth/AuthModal").then((m) => m.AuthModal), { ssr: false });
function AuthModalHost() {
  const wanted = useAuthModal((s) => s.open);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (wanted) setLoaded(true);
  }, [wanted]);
  return loaded ? <AuthModal /> : null;
}

function ShortlistInit() {
  useEffect(() => watchShortlist(), []);
  return null;
}

export function Providers({ children, flags }: { children: React.ReactNode; flags: Flags }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } }));
  return (
    <QueryClientProvider client={client}>
      <FlagsProvider value={flags}>
        {flags.accounts && <AuthInit wishlist={flags.wishlist} />}
        {flags.accounts && <AuthModalHost />}
        {flags.homeTry && <ShortlistInit />}
        {children}
      </FlagsProvider>
    </QueryClientProvider>
  );
}
