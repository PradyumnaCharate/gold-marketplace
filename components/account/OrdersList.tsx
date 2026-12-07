"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { bff } from "@/lib/client";
import { formatINR } from "@/lib/money";
import { statusLabel } from "@/lib/order-status";
import type { ListMeta, OrderSummaryRow } from "@/lib/types";
import { FormMessage } from "../forms";

const date = (s: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(s));

export function OrdersList() {
  const sp = useSearchParams();
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const [data, setData] = useState<{ items: OrderSummaryRow[]; meta: ListMeta } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let dead = false;
    setData(null);
    bff<{ items: OrderSummaryRow[]; meta: ListMeta }>(`/api/account/orders?page=${page}`).then((r) => {
      if (dead) return;
      if (r.ok) setData(r.data);
      else setError(r.error.message);
    });
    return () => {
      dead = true;
    };
  }, [page]);

  if (error) return <FormMessage kind="err">{error}</FormMessage>;
  if (!data) return <div className="sk" aria-busy="true" aria-label="Loading orders" style={{ height: 200, borderRadius: 12 }} />;
  const pages = Math.max(1, Math.ceil(data.meta.total / data.meta.pageSize));
  return (
    <div>
      <h2 style={{ fontSize: "1.5rem", marginBottom: 12 }}>Your orders</h2>
      {data.items.length === 0 ? (
        <div className="empty">
          <p>You have not placed an order yet.</p>
          <Link className="btn" href="/shop" style={{ marginTop: 14 }}>
            Browse jewellery
          </Link>
        </div>
      ) : (
        <ul className="orders">
          {data.items.map((o) => (
            <li key={o.id} className="box">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <Link href={`/orders/${o.id}`} className="ono">
                  Order #{o.number}
                </Link>
                <b>{formatINR(o.totals.grandTotalMinor)}</b>
              </div>
              <p className="mut">
                {date(o.placedAt)} · {o.itemCount} {o.itemCount === 1 ? "item" : "items"} · <span className="pill">{statusLabel({ status: o.status })}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="pager" aria-label="Orders pages">
          {page > 1 ? <Link href={`/account/orders?page=${page - 1}`}>Previous</Link> : <span className="dis">Previous</span>}
          <span aria-current="page">
            Page {page} of {pages}
          </span>
          {page < pages ? <Link href={`/account/orders?page=${page + 1}`}>Next</Link> : <span className="dis">Next</span>}
        </nav>
      )}
    </div>
  );
}
