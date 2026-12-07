"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-store";

const TABS = [
  { href: "/account", label: "Profile" },
  { href: "/account/addresses", label: "Addresses" },
  { href: "/account/orders", label: "Orders" },
];

/** Private area: waits for the session check, sends visitors to /login (and back afterwards), offers log out. */
export function AccountShell({ children, wishlist, tryOn = false, homeTry = false }: { children: React.ReactNode; wishlist: boolean; tryOn?: boolean; homeTry?: boolean }) {
  const customer = useAuth((s) => s.customer);
  const loaded = useAuth((s) => s.loaded);
  const logout = useAuth((s) => s.logout);
  const router = useRouter();
  const path = usePathname();
  const [out, setOut] = useState(false);

  useEffect(() => {
    if (loaded && !customer && !out) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [loaded, customer, out, path, router]);

  if (!loaded || !customer) return <div className="sk" aria-busy="true" aria-label="Loading your account" style={{ height: 240, borderRadius: 12 }} />;
  return (
    <div className="acct">
      <aside>
        <p className="mut" style={{ marginBottom: 8 }}>
          Signed in as <b>{customer.email}</b>
        </p>
        <nav aria-label="Account">
          {[...TABS, ...(homeTry ? [{ href: "/account/bookings", label: "Home visits" }] : []), ...(tryOn ? [{ href: "/account/previews", label: "My previews" }] : [])].map((t) => (
            <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined} className={path === t.href ? "on" : ""}>
              {t.label}
            </Link>
          ))}
          {wishlist && <Link href="/wishlist">Wishlist</Link>}
        </nav>
        <button
          type="button"
          className="btn alt"
          style={{ marginTop: 14 }}
          onClick={async () => {
            setOut(true);
            await logout();
            router.replace("/");
            router.refresh();
          }}
        >
          Log out
        </button>
      </aside>
      <section>{children}</section>
    </div>
  );
}
