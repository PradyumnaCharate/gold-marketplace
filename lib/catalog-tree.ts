import type { Category } from "./types";

/** Admin-set order: position first, then name (several categories can share a position), applied at every level. */
export function sortCategories(list: Category[]): Category[] {
  return [...list]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name))
    .map((c) => (c.children?.length ? { ...c, children: sortCategories(c.children) } : c));
}

export interface FlatCategory extends Category {
  depth: number;
  /** slugs of the ancestors, top first */
  trail: { name: string; slug: string }[];
}

/** Every category at every depth (depth first, admin order): lookups, breadcrumbs, sitemap, llms.txt. */
export function flattenCategories(tree: Category[]): FlatCategory[] {
  const out: FlatCategory[] = [];
  const walk = (list: Category[], trail: { name: string; slug: string }[]) => {
    for (const c of list) {
      out.push({ ...c, children: undefined, depth: trail.length, trail });
      if (c.children?.length) walk(c.children, [...trail, { name: c.name, slug: c.slug }]);
    }
  };
  walk(tree, []);
  return out;
}

