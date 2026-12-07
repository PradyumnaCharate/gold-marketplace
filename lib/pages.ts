import "server-only";
import { cache } from "react";
import { ApiError, sf } from "./api";
import { getShop } from "./catalog";
import { features } from "./features";
import type { PageResolution, PageSummary } from "./types";

const REVALIDATE = 60;
const TAGS = ["pages"];

/** Published pages without content (menus, sitemap, llms.txt). Empty when the shop has no content pages (entitlement off or backend 404). */
export const getPages = cache(async (): Promise<PageSummary[]> => {
  try {
    const shop = await getShop();
    if (!features(shop.entitlements).contentPages) return [];
    return await sf<PageSummary[]>("/pages", { revalidate: REVALIDATE, tags: TAGS });
  } catch {
    return [];
  }
});

export const menuPages = (pages: PageSummary[], where: "showInHeader" | "showInFooter") =>
  pages.filter((p) => p[where]).map((p) => ({ label: p.menuLabel || p.title, href: p.path }));

const PATH_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*){0,4}$/i;

/** The page at a path (an array of URL segments), a redirect for an old path, or null (404). Never calls the backend for paths that cannot be page paths. */
export const resolvePage = cache(async (segments: string[]): Promise<PageResolution | null> => {
  const path = segments.join("/");
  if (!path || path.length > 120 || !PATH_RE.test(path)) return null;
  const shop = await getShop();
  if (!features(shop.entitlements).contentPages) return null;
  try {
    return await sf<PageResolution>("/pages/resolve", { query: { path: `/${path}` }, revalidate: REVALIDATE, tags: TAGS });
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
});
