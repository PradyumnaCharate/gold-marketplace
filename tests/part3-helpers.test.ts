import { describe, expect, it } from "vitest";
import { badgeTags, specOf } from "@/lib/card";
import { robotsOf, pageJsonLd, pageMetadata } from "@/lib/page-seo";
import { buildLlms, buildSitemapEntries, sitemapPages } from "@/lib/seo-docs";
import { bangleCenter, earPlacement, faceTooSmall, faceTurnedAway, handKind, handTooSmall, lumaVerdict, meanLuma, neckPlacement, ringPlacement, visibleEar, type Pt } from "@/lib/tryon/geometry";
import { removeBackground } from "@/lib/tryon/cutout";
import { createError, FAIL_REASONS, TIPS } from "@/lib/tryon/messages";
import { parseShortlist } from "@/lib/shortlist";
import { bookingError, clock12, dayLabel, shortlistLimit, windowLabel } from "@/lib/home-try";
import { proxied, TOKEN_RE } from "@/lib/tryon-server";
import type { PageDoc, PageSummary } from "@/lib/types";

const face = (): Pt[] => {
  const p = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5 }));
  p[234] = { x: 0.3, y: 0.4 }; p[454] = { x: 0.7, y: 0.4 }; p[152] = { x: 0.5, y: 0.65 }; p[10] = { x: 0.5, y: 0.2 }; p[1] = { x: 0.5, y: 0.45 };
  return p;
};
const hand = (): Pt[] => {
  const p = Array.from({ length: 21 }, (_, i) => ({ x: 0.3 + (i % 5) * 0.08, y: 0.3 + Math.floor(i / 5) * 0.1 }));
  p[0] = { x: 0.5, y: 0.9 }; p[9] = { x: 0.5, y: 0.5 }; p[13] = { x: 0.6, y: 0.5 }; p[14] = { x: 0.6, y: 0.4 };
  return p;
};

describe("card helpers", () => {
  it("drops the category name tag, empties and duplicates; sentence case; max 2", () => {
    expect(badgeTags({ tags: ["earrings", "bestseller", "Bridal", "new", "bestseller"], primaryCategory: { name: "Earrings", slug: "earrings" } })).toEqual(["Bestseller", "Bridal"]);
    expect(badgeTags({ tags: ["ring", " "], primaryCategory: { name: "Rings", slug: "rings" } })).toEqual([]);
    expect(badgeTags({ tags: undefined, primaryCategory: null })).toEqual([]);
  });
  it("spec line shows karat and weight", () => {
    expect(specOf({ customFields: { karat: 22 }, weightGrams: 2.5 })).toBe("22K gold · 2.5 g");
    expect(specOf({ customFields: {}, weightGrams: null })).toBe("");
  });
});

describe("try-on geometry", () => {
  it("picks the ear that shows most and places the earring below it", () => {
    const f = face(); f[1] = { x: 0.62, y: 0.45 }; // nose towards the right edge: the left ear shows
    expect(visibleEar(f)).toBe("left");
    const p = earPlacement(f, 1000, 1000, 1);
    expect(p.cx).toBeLessThan(310);
    expect(p.cy).toBeGreaterThan(400);
    expect(p.width).toBeGreaterThan(0);
  });
  it("neck sits under the chin and stays inside the photo", () => {
    const p = neckPlacement(face(), 1000, 1000, 2);
    expect(p.cy - p.height / 2).toBeGreaterThan(650);
    expect(p.cy + p.height / 2).toBeLessThanOrEqual(1000.001);
  });
  it("ring goes between the ring-finger joints, bangle at the wrist", () => {
    const r = ringPlacement(hand(), 1000, 1000, 1);
    expect(r.cx).toBeCloseTo(600, 0);
    expect(r.cy).toBeCloseTo(450, 0);
    const b = bangleCenter(hand(), 1000, 1000, 1);
    expect(b.cy).toBeGreaterThan(850);
    expect(handKind("Gold Bangle", "gold-bangle")).toBe("bangle");
    expect(handKind("Classic Gold Ring", "classic-gold-ring")).toBe("ring");
  });
  it("photo checks: small face, side face, small hand, light", () => {
    expect(faceTooSmall(face())).toBe(false);
    const tiny = face().map((p) => ({ x: 0.5 + (p.x - 0.5) * 0.2, y: 0.5 + (p.y - 0.5) * 0.2 }));
    expect(faceTooSmall(tiny)).toBe(true);
    const side = face(); side[1] = { x: 0.31, y: 0.45 };
    expect(faceTurnedAway(side)).toBe(true);
    expect(faceTurnedAway(face())).toBe(false);
    expect(handTooSmall(hand())).toBe(false);
    expect(handTooSmall(hand().map((p) => ({ x: 0.5 + (p.x - 0.5) * 0.1, y: 0.5 + (p.y - 0.5) * 0.1 })))).toBe(true);
    expect(lumaVerdict(meanLuma(new Uint8ClampedArray([5, 5, 5, 255, 8, 8, 8, 255])))).toBe("TOO_DARK");
    expect(lumaVerdict(240)).toBe("TOO_BRIGHT");
    expect(lumaVerdict(120)).toBeNull();
  });
  it("cutout removes a plain background but keeps whites inside the piece", () => {
    const w = 20, h = 20;
    const d = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) { const i = (y * w + x) * 4; const edge = x === 5 || x === 14 || y === 5 || y === 14; d[i] = edge ? 180 : 255; d[i + 1] = edge ? 130 : 255; d[i + 2] = edge ? 40 : 255; }
    expect(removeBackground(d, w, h)).toBe(true);
    expect(d[3]).toBe(0); // corner: background
    expect(d[(10 * w + 10) * 4 + 3]).toBe(255); // white inside the ring stays opaque
    const noisy = new Uint8ClampedArray(w * h * 4).map((_, i) => ((i * 37) % 255));
    expect(removeBackground(noisy, w, h)).toBe(false);
  });
  it("words for errors, no platform or plan wording", () => {
    const all = [createError("TRYON_LIMIT", { resetsAt: "2026-12-03T00:00:00.000Z" }).text, createError("TRYON_BUSY").text, createError("TRYON_UNAVAILABLE").text, createError("X").text, ...Object.values(FAIL_REASONS), ...Object.values(TIPS).flat()].join(" ");
    expect(all).not.toMatch(/plan|platform|support|upgrade|contact/i);
    expect(createError("TRYON_LIMIT").quick).toBe(true);
    expect(createError("SAFETY_BLOCKED").quick).toBe(false);
  });
});

const summary = (o: Partial<PageSummary>): PageSummary => ({ id: "1", title: "T", path: "/t", excerpt: "", showInHeader: false, showInFooter: false, menuLabel: "T", menuOrder: 0, updatedAt: "2026-12-01T00:00:00.000Z", noindex: false, sitemap: { include: true, priority: 0.5, changefreq: "monthly" }, ...o });

describe("content pages SEO", () => {
  it("sitemap and llms include indexable pages only", () => {
    const pages = [summary({ path: "/a", title: "A", excerpt: "About A" }), summary({ path: "/n", noindex: true }), summary({ path: "/x", sitemap: { include: false, priority: 0.5, changefreq: "monthly" } })];
    expect(sitemapPages(pages).map((p) => p.path)).toEqual(["/a"]);
    const e = buildSitemapEntries({ site: "https://s.test", categories: [], products: [], pages, homeTry: true });
    expect(e.map((x) => x.url)).toEqual(["https://s.test/", "https://s.test/shop", "https://s.test/try-at-home", "https://s.test/a"]);
    expect(e[3]).toMatchObject({ changeFrequency: "monthly", priority: 0.5, lastModified: "2026-12-01T00:00:00.000Z" });
    const md = buildLlms({ shop: { name: "S", currency: "INR", deliveryAreas: [] }, site: "https://s.test", categories: [], products: [], rates: [], pages, homeTry: true });
    expect(md).toContain("[A](https://s.test/a): About A");
    expect(md).toContain("/try-at-home");
    expect(md).not.toContain("/n)");
  });
  const doc = (seo: Partial<PageDoc["seo"]> = {}): PageDoc => ({
    id: "1", title: "Guide", path: "/guide", excerpt: "", template: "default", author: "", language: "en-IN", contentHtml: "<p>x</p>", featuredImage: null, publishedAt: null, updatedAt: "",
    breadcrumbs: [{ name: "Home", path: "/" }, { name: "Guide", path: "/guide" }],
    seo: { title: "Guide", description: "d", keywords: [], canonical: null, robots: "index,follow", noindex: false, language: "en-IN", breadcrumbLabel: "Guide", og: { title: "Guide", description: "d", type: "website", url: null, siteName: null, image: null }, twitter: { card: "summary_large_image", title: "Guide", description: "d", image: null }, jsonLd: [{ "@context": "https://schema.org", "@type": "FAQPage" }, { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home" }, { "@type": "ListItem", position: 2, name: "Guide" }] }], ...seo },
  });
  it("robots, canonical fallback, title with shop name", () => {
    expect(robotsOf({ robots: "noindex, nofollow, noarchive", noindex: true })).toMatchObject({ index: false, follow: false, noarchive: true });
    const m = pageMetadata(doc(), "https://s.test", "Shop");
    expect(m.alternates?.canonical).toBe("https://s.test/guide");
    expect(m.title).toEqual({ absolute: "Guide | Shop" });
    expect(pageMetadata(doc({ canonical: "https://own.test/g", title: "Shop guide" }), "https://s.test", "Shop").alternates?.canonical).toBe("https://own.test/g");
  });
  it("fills missing urls in JSON-LD from our site, leaves the rest", () => {
    const ld = pageJsonLd(doc(), "https://s.test") as Record<string, any>[];
    expect(ld[0].url).toBe("https://s.test/guide");
    expect(ld[1].itemListElement[1].item).toBe("https://s.test/guide");
    expect(ld[1].itemListElement[0].item).toBe("https://s.test/");
    const kept = pageJsonLd(doc({ jsonLd: [{ "@type": "Article", url: "https://own.test/x" }] }), "https://s.test") as Record<string, any>[];
    expect(kept[0].url).toBe("https://own.test/x");
  });
});

describe("shortlist, booking helpers, proxied urls", () => {
  const id = (n: number) => String(n).padStart(24, "a").slice(-24);
  it("parses stored shortlist defensively and caps it", () => {
    const raw = JSON.stringify([...Array.from({ length: 8 }, (_, i) => ({ variantId: id(i + 1), productId: "p", slug: `s${i}`, title: "T" })), { variantId: id(1), slug: "dup", title: "dup" }, { variantId: "bad", slug: "x", title: "x" }, 7]);
    expect(parseShortlist(raw).length).toBe(5);
    expect(parseShortlist("{oops")).toEqual([]);
    expect(parseShortlist(null)).toEqual([]);
  });
  it("time labels and limits", () => {
    expect([clock12("10:00"), clock12("13:30"), clock12("00:05")]).toEqual(["10:00 am", "1:30 pm", "12:05 am"]);
    expect(windowLabel("10:00", "13:00")).toBe("10:00 am to 1:00 pm");
    expect(dayLabel("2026-12-05")).toMatch(/Sat/);
    expect([shortlistLimit(undefined), shortlistLimit(3), shortlistLimit(10), shortlistLimit(0)]).toEqual([5, 3, 5, 1]);
  });
  it("booking error words", () => {
    expect(bookingError("SLOT_FULL").slot).toBe(true);
    expect(bookingError("LOGIN_REQUIRED").login).toBe(true);
    expect(bookingError("ITEM_UNAVAILABLE", [{ variantId: "v", reason: "unavailable" }]).problems?.length).toBe(1);
    expect(bookingError("TOO_MANY_ITEMS", { max: 3 }).text).toContain("3");
  });
  it("proxies backend file urls to our own, never the backend host", () => {
    const t = "abc123.def456_-~xyz0123456789";
    expect(TOKEN_RE.test(t)).toBe(true);
    expect(proxied(`http://localhost:4112/api/storefront/tryon/files/${t}`, "tryon")).toBe(`/api/tryon/file/${t}`);
    expect(proxied(`http://localhost:4112/api/storefront/cast/media/${t}`, "cast")).toMatch(/\/api\/cast\/media\/abc123/);
    expect(proxied("http://x/y/../../etc", "tryon")).toBeNull();
    expect(proxied(null, "tryon")).toBeNull();
  });
});
