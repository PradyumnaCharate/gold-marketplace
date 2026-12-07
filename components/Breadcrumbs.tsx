import Link from "next/link";

export function Breadcrumbs({ items }: { items: { name: string; href?: string }[] }) {
  return (
    <nav className="crumb" aria-label="Breadcrumb">
      <ol>
        {items.map((it, i) => (
          <li key={i} aria-current={i === items.length - 1 ? "page" : undefined}>
            {it.href && i < items.length - 1 ? <Link href={it.href}>{it.name}</Link> : it.name}
          </li>
        ))}
      </ol>
    </nav>
  );
}
