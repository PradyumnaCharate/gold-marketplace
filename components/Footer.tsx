import Link from "next/link";
import type { MenuCategory } from "./CategoryMenu";

type L = { label: string; href: string };
const FOLD = 12;

/** A list that stays short: the first FOLD entries are visible, the whole list (every link) is inside a disclosure, so crawlers and no-JS users still get everything. */
function Fold({ title, links, label }: { title: string; links: L[]; label: string }) {
  if (links.length === 0) return null;
  const list = (items: L[]) => (
    <ul className="fcols">
      {items.map((l) => (
        <li key={l.href}>
          <Link href={l.href} title={l.label}>
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  );
  if (links.length <= FOLD) {
    return (
      <nav aria-label={label} className="fgroup">
        <h2 className="fh">{title}</h2>
        {list(links)}
      </nav>
    );
  }
  return (
    <nav aria-label={label} className="fgroup">
      <h2 className="fh">{title}</h2>
      {list(links.slice(0, FOLD))}
      <details>
        <summary className="fsum">
          Show all {links.length}
        </summary>
        {list(links.slice(FOLD))}
      </details>
    </nav>
  );
}

export function Footer({ name, pages = [], homeTry = false, categories = [] }: { name: string; pages?: L[]; homeTry?: boolean; categories?: MenuCategory[] }) {
  const links = [...(homeTry ? [{ label: "Try at home", href: "/try-at-home" }] : []), ...pages];
  return (
    <footer className="site-footer">
      <div className="wrap">
        <Link className="logo" href="/" style={{ fontSize: "1.4rem" }}>
          {name}
        </Link>
        <Fold title="Shop" label="Footer categories" links={[{ label: "All jewellery", href: "/shop" }, ...categories.map((c) => ({ label: c.name, href: `/c/${c.slug}` }))]} />
        <Fold title="Information" label="Footer" links={links} />
        <span>© {name}</span>
      </div>
    </footer>
  );
}
