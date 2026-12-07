import type { ProductCard } from "./types";
import { formatGrams } from "./money";

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, "");

/** Tags worth showing as badges: not empty, not the category's own name (the backend adds that as a tag), at most `max`. */
export function badgeTags(p: Pick<ProductCard, "tags" | "primaryCategory">, max = 2): string[] {
  const skip = new Set<string>();
  for (const x of [p.primaryCategory?.name, p.primaryCategory?.slug]) {
    if (!x) continue;
    const k = norm(x);
    skip.add(k);
    skip.add(k.replace(/s$/, ""));
    skip.add(`${k}s`);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of p.tags || []) {
    const t = raw.trim();
    const k = norm(t);
    if (!t || t.length > 24 || skip.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(t.charAt(0).toUpperCase() + t.slice(1));
    if (out.length >= max) break;
  }
  return out;
}

/** "22K · 2.5 g" under the title. */
export function specOf(p: Pick<ProductCard, "customFields" | "weightGrams">): string {
  const karat = typeof p.customFields?.karat === "number" ? `${p.customFields.karat}K gold` : "";
  const w = p.weightGrams && p.weightGrams > 0 ? formatGrams(p.weightGrams) : "";
  return [karat, w].filter(Boolean).join(" · ");
}
