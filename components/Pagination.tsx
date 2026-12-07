import Link from "next/link";
import { listingHref, type Filters } from "@/lib/filters";

export function Pagination({ basePath, filters, page, pages }: { basePath: string; filters: Filters; page: number; pages: number }) {
  if (pages <= 1) return null;
  const href = (p: number) => listingHref(basePath, { ...filters, page: p });
  const nums: (number | "gap")[] = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== "gap") nums.push("gap");
  }
  return (
    <nav className="pager" aria-label="Pagination">
      {page > 1 ? (
        <Link href={href(page - 1)} rel="prev">
          Previous
        </Link>
      ) : (
        <span className="dis" aria-disabled="true">
          Previous
        </span>
      )}
      {nums.map((n, i) =>
        n === "gap" ? (
          <span key={`g${i}`} aria-hidden="true">
            …
          </span>
        ) : (
          <Link key={n} href={href(n)} aria-current={n === page ? "page" : undefined} aria-label={`Page ${n}`}>
            {n}
          </Link>
        ),
      )}
      {page < pages ? (
        <Link href={href(page + 1)} rel="next">
          Next
        </Link>
      ) : (
        <span className="dis" aria-disabled="true">
          Next
        </span>
      )}
    </nav>
  );
}
