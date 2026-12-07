import { PAGE_SIZE } from "./filters";

/** Page numbers for a total the backend reported (paging itself is done by the backend). */
export function pageCount(total: number, pageSize = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** "Rs 30,372" style bounds helpers: minor units to whole rupees, rounded outwards. */
export function rupeeBounds(r: { min: number; max: number } | null): { min: number; max: number } | null {
  return r ? { min: Math.floor(r.min / 100), max: Math.ceil(r.max / 100) } : null;
}
