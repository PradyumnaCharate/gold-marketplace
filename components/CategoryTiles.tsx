import Link from "next/link";
import type { Category } from "@/lib/types";
import { ProductImage } from "./ProductImage";

export function CategoryTiles({ categories }: { categories: Category[] }) {
  return (
    <ul className="grid g4" style={{ listStyle: "none", padding: 0 }}>
      {categories.map((c) => (
        <li key={c.id}>
          <article className="card">
            <div className="ph">
              <ProductImage src={c.imageUrl} alt={`${c.name} collection`} sizes="(min-width:1100px) 25vw, (min-width:700px) 33vw, 50vw" />
            </div>
            <div className="info">
              <h3>
                <Link href={`/c/${c.slug}`}>{c.name}</Link>
              </h3>
              {typeof c.productCount === "number" && (
                <small>
                  {c.productCount} {c.productCount === 1 ? "piece" : "pieces"}
                </small>
              )}
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
