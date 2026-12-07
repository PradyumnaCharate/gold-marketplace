"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

export interface MenuCategory {
  name: string;
  slug: string;
  children?: MenuCategory[];
}
export interface MenuPage {
  label: string;
  href: string;
}

/** How many categories sit in the bar at each width: the SAME numbers are used by the CSS tiers in globals.css (.nc-N / .mi-N / .mWIDTH). */
export const INLINE_MAX = 5;
export const labelTitle = (s: string) => (s.length > 12 ? s : undefined);

/** Tiers: the bar shows INLINE_TIERS[i] categories from that viewport width up; the CSS has the same table. */
export const INLINE_TIERS = [
  [900, 1],
  [1000, 2],
  [1100, 3],
  [1150, 4],
  [1240, 5],
] as const;

interface Props {
  categories: MenuCategory[];
  morePages: MenuPage[];
  pathname: string;
  /** the bar shows the first INLINE_MAX categories itself (links in the same order, rendered by Header) */
}

const visible = (el: HTMLElement) => el.offsetParent !== null && !el.closest("[hidden]");

/**
 * "More" disclosure: a button with aria-expanded and a scrollable panel of links. The panel holds EVERY category (grouped, subcategories
 * expandable) and the extra pages, always in the HTML for crawlers. On phones the panel is just the menu list (CSS shows it, the button is hidden).
 * The first INLINE_MAX entries are duplicates of the bar links: they are hidden in the panel while the bar shows them (CSS tiers + Header's fit()).
 */
export function CategoryMenu({ categories, morePages, pathname }: Props) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [left, setLeft] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = useCallback((focusBtn = false) => {
    setOpen(false);
    if (focusBtn) btn.current?.focus();
  }, []);

  useEffect(() => setOpen(false), [pathname]);
  // open the group that holds the current page
  useEffect(() => {
    const parent = categories.find((c) => c.children?.some((k) => pathname === `/c/${k.slug}` || k.children?.some((g) => pathname === `/c/${g.slug}`)));
    if (parent) setExpanded((s) => (s.has(parent.slug) ? s : new Set(s).add(parent.slug)));
  }, [pathname, categories]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const resize = () => setOpen(false);
    document.addEventListener("pointerdown", down);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("resize", resize);
    };
  }, [open]);

  const items = () => (panel.current ? Array.from(panel.current.querySelectorAll<HTMLElement>("a[href], button.gtoggle")).filter(visible) : []);
  const focusAt = (i: number) => {
    const l = items();
    if (l.length) l[(i + l.length) % l.length].focus();
  };
  const openMenu = (where: "first" | "last") => {
    const bar = wrap.current?.closest(".bar");
    if (bar && btn.current) {
      const b = btn.current.getBoundingClientRect();
      const w = bar.getBoundingClientRect();
      const width = Math.min(360, window.innerWidth - 24);
      setLeft(Math.max(8 - w.left, Math.min(b.left - w.left, window.innerWidth - width - 12 - w.left)));
    }
    setOpen(true);
    requestAnimationFrame(() => focusAt(where === "first" ? 0 : -1));
  };

  const onBtnKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (open) focusAt(0);
      else openMenu("first");
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      openMenu("last");
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      close(true);
    }
  };
  const onPanelKey = (e: React.KeyboardEvent) => {
    const l = items();
    const i = l.indexOf(document.activeElement as HTMLElement);
    const t = e.target as HTMLElement;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        focusAt(i + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        focusAt(i - 1);
        break;
      case "Home":
        e.preventDefault();
        focusAt(0);
        break;
      case "End":
        e.preventDefault();
        focusAt(-1);
        break;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        close(true);
        break;
      case "ArrowRight":
        if (t.classList.contains("gtoggle") && t.getAttribute("aria-expanded") === "false") {
          e.preventDefault();
          t.click();
        }
        break;
      case "ArrowLeft":
        if (t.classList.contains("gtoggle") && t.getAttribute("aria-expanded") === "true") {
          e.preventDefault();
          t.click();
        }
        break;
    }
  };
  const onBlur = (e: React.FocusEvent) => {
    if (open && !wrap.current?.contains(e.relatedTarget as Node | null) && e.relatedTarget) setOpen(false);
  };

  const toggle = (slug: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(slug)) n.delete(slug);
      else n.add(slug);
      return n;
    });

  const link = (c: MenuCategory) => {
    const here = pathname === `/c/${c.slug}`;
    return (
      <Link href={`/c/${c.slug}`} className={here ? "on" : ""} aria-current={here ? "page" : undefined} title={c.name}>
        <span>{c.name}</span>
      </Link>
    );
  };
  const group = (c: MenuCategory, depth: number): React.ReactNode => {
    const kids = c.children || [];
    const isOpen = expanded.has(c.slug);
    return (
      <>
        <div className="mrow">
          {link(c)}
          {kids.length > 0 && (
            <button type="button" className="gtoggle" aria-expanded={isOpen} aria-controls={`mg-${c.slug}`} aria-label={`${isOpen ? "Hide" : "Show"} ${c.name} subcategories`} onClick={() => toggle(c.slug)}>
              <ChevronRight aria-hidden="true" />
            </button>
          )}
        </div>
        {kids.length > 0 && (
          <ul id={`mg-${c.slug}`} className="msub" hidden={!isOpen}>
            {kids.map((k) => (
              <li key={k.slug}>{depth < 2 ? group(k, depth + 1) : link(k)}</li>
            ))}
          </ul>
        )}
      </>
    );
  };

  const activeInMore = categories.some((c, i) => i >= INLINE_MAX && (pathname === `/c/${c.slug}` || c.children?.some((k) => pathname === `/c/${k.slug}`))) || morePages.some((p) => p.href === pathname);
  const moreCount = Math.max(0, categories.length - 0);
  const classes = ["more", ...INLINE_TIERS.filter(([, n]) => categories.length > n).map(([lo]) => `m${lo}`), morePages.length > 0 ? "m-pages" : ""].filter(Boolean).join(" ");

  return (
    <div className={classes} ref={wrap} onBlur={onBlur} data-count={moreCount}>
      <button ref={btn} type="button" className={`morebtn${activeInMore ? " on" : ""}`} aria-expanded={open} aria-controls="more-panel" onClick={() => (open ? close() : openMenu("first"))} onKeyDown={onBtnKey}>
        More
        <ChevronDown aria-hidden="true" />
      </button>
      <div id="more-panel" ref={panel} className={`morepanel${open ? " open" : ""}`} style={{ left }} onKeyDown={onPanelKey}>
        {categories.length > 0 && (
          <>
            <p className="mhead">Categories</p>
            <ul className="mlist">
              {categories.map((c, i) => (
                <li key={c.slug} className={i < INLINE_MAX ? `mi mi-dup mi-${i}` : "mi"} data-i={i < INLINE_MAX ? i : undefined}>
                  {group(c, 0)}
                </li>
              ))}
            </ul>
          </>
        )}
        {morePages.length > 0 && (
          <>
            <p className="mhead">Pages</p>
            <ul className="mlist">
              {morePages.map((p) => (
                <li key={p.href} className="mi">
                  <div className="mrow">
                    <Link href={p.href} className={pathname === p.href ? "on" : ""} aria-current={pathname === p.href ? "page" : undefined} title={p.label}>
                      <span>{p.label}</span>
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
