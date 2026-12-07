"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Heart, Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { useAuth } from "@/lib/auth-store";
import { LoginLink } from "./auth/LoginLink";
import { useShortlist } from "@/lib/shortlist";
import { useStore } from "@/lib/store";
import { CategoryMenu, INLINE_MAX, labelTitle, type MenuCategory } from "./CategoryMenu";

/** header pages shown in the bar itself; the rest are listed under More (and in the phone menu) */
const INLINE_PAGES = 2;

interface Props {
  name: string;
  logoUrl: string | null;
  /** top-level categories in the admin order, with their subcategories when the backend nests them */
  categories: MenuCategory[];
  /** content pages shown in the header (entitlement contentPages) */
  pages?: { label: string; href: string }[];
  /** the home-visit booking page exists (entitlement homeTry) */
  homeTry?: boolean;
  wishlist: boolean;
  accounts?: boolean;
}

export function Header({ name, logoUrl, categories, pages = [], homeTry = false, wishlist, accounts = false }: Props) {
  const signedIn = useAuth((s) => !!s.customer);
  const authLoaded = useAuth((s) => s.loaded);
  const pathname = usePathname();
  const router = useRouter();
  const open = useStore((s) => s.menuOpen);
  const setMenu = useStore((s) => s.setMenu);
  const count = useStore((s) => s.cart?.itemCount ?? 0);
  const refresh = useStore((s) => s.refresh);
  const short = useShortlist((s) => s.items.length);
  const [searching, setSearching] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const inlineCats = categories.slice(0, INLINE_MAX);
  const inlinePages = pages.slice(0, INLINE_PAGES);
  const morePages = pages.slice(INLINE_PAGES);

  // Fit: the CSS tiers pick the count from the viewport width (so the server HTML is already right for typical names). Here we only SHRINK, for
  // names that are longer than typical: links that do not fit move under More, so the icons and the other links are never pushed or wrapped.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const fit = () => {
      const links = Array.from(nav.querySelectorAll<HTMLElement>(".nc"));
      const twins = Array.from(nav.querySelectorAll<HTMLElement>(".mi-dup"));
      const more = nav.querySelector<HTMLElement>(".more");
      links.forEach((l) => l.classList.remove("off"));
      twins.forEach((t) => t.classList.remove("show"));
      more?.classList.remove("force");
      if (window.matchMedia("(max-width: 899px)").matches) return;
      const vis = links.filter((l) => l.offsetParent !== null);
      for (let guard = 0; guard < INLINE_MAX && vis.length && nav.scrollWidth > nav.clientWidth + 1; guard++) {
        const l = vis.pop()!;
        l.classList.add("off");
        twins[links.indexOf(l)]?.classList.add("show");
        more?.classList.add("force");
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(nav);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [categories, pages, homeTry, short]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    setMenu(false);
    setSearching(false);
  }, [pathname, setMenu]);
  useEffect(() => {
    if (searching) searchRef.current?.focus();
  }, [searching]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        setSearching(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setMenu]);

  return (
    <header className="site-header">
      <div className="wrap bar">
        <button className="icon menu" aria-label="Menu" aria-expanded={open} aria-controls="nav" onClick={() => setMenu(!open)}>
          {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
        <Link className={`logo${logoUrl ? " has-img" : ""}`} href="/" aria-label={`${name} home`}>
          {logoUrl && <Image src={logoUrl} alt="" width={40} height={40} priority />}
          <span>{name}</span>
        </Link>
        <nav id="nav" ref={navRef} className={`mainnav${open ? " open" : ""}`} aria-label="Main">
          <div className="navcats">
            {inlineCats.map((c, i) => (
              <Link key={c.slug} href={`/c/${c.slug}`} className={`nc nc-${i}${pathname === `/c/${c.slug}` ? " on" : ""}`} aria-current={pathname === `/c/${c.slug}` ? "page" : undefined} title={labelTitle(c.name)}>
                {c.name}
              </Link>
            ))}
            {(categories.length > 0 || morePages.length > 0) && <CategoryMenu categories={categories} morePages={morePages} pathname={pathname} />}
          </div>
          <div className="navfix">
            <Link href="/shop" className={pathname === "/shop" ? "on" : ""} aria-current={pathname === "/shop" ? "page" : undefined}>
              All jewellery
            </Link>
            {homeTry && (
              <Link href="/try-at-home" className={pathname === "/try-at-home" ? "on" : ""} aria-current={pathname === "/try-at-home" ? "page" : undefined}>
                Try at home
                {short > 0 && (
                  <span className="cnt2" aria-label={`, ${short} ${short === 1 ? "piece" : "pieces"} shortlisted`}>
                    {short}
                  </span>
                )}
              </Link>
            )}
            {inlinePages.map((p) => (
              <Link key={p.href} href={p.href} className={`np${pathname === p.href ? " on" : ""}`} aria-current={pathname === p.href ? "page" : undefined} title={labelTitle(p.label)}>
                {p.label}
              </Link>
            ))}
          </div>
        </nav>
        <div className="tools">
          <button className="icon" aria-label="Search" aria-expanded={searching} onClick={() => setSearching((s) => !s)}>
            <Search aria-hidden="true" />
          </button>
          {wishlist && (
            authLoaded && !signedIn ? (
              <LoginLink className="icon" next="/wishlist" aria-label="Wishlist">
                <Heart aria-hidden="true" />
              </LoginLink>
            ) : (
              <Link className="icon" href="/wishlist" aria-label="Wishlist" prefetch={false}>
                <Heart aria-hidden="true" />
              </Link>
            )
          )}
          {accounts && (
            signedIn ? (
              <Link className="icon" href="/account" aria-label="My account" prefetch={false}>
                <User aria-hidden="true" />
              </Link>
            ) : (
              <LoginLink className="icon" next="/account" aria-label="Log in">
                <User aria-hidden="true" />
              </LoginLink>
            )
          )}
          <Link className="icon" href="/cart" aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}>
            <ShoppingBag aria-hidden="true" />
            <span className="cnt" aria-hidden="true">
              {count}
            </span>
          </Link>
        </div>
        {searching && (
          <div className="searchpanel">
            <form
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                const q = String(new FormData(e.currentTarget).get("q") || "").trim();
                router.push(q ? `/shop?q=${encodeURIComponent(q)}` : "/shop");
              }}
            >
              <label className="sr-only" htmlFor="site-search">
                Search jewellery
              </label>
              <input id="site-search" ref={searchRef} type="search" name="q" placeholder="Search jewellery" maxLength={100} autoComplete="off" />
              <button className="btn" type="submit">
                Search
              </button>
            </form>
          </div>
        )}
      </div>
    </header>
  );
}
