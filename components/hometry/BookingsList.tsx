"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { bff } from "@/lib/client";
import { dayLabel, statusText, windowLabel } from "@/lib/home-try";
import type { HomeTryBooking, ListMeta } from "@/lib/types";
import { FormMessage } from "../forms";

export function BookingsList() {
  const sp = useSearchParams();
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const [data, setData] = useState<{ items: HomeTryBooking[]; meta: ListMeta } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let dead = false;
    setData(null);
    void bff<{ items: HomeTryBooking[]; meta: ListMeta }>(`/api/home-try/bookings?page=${page}`).then((r) => {
      if (dead) return;
      if (r.ok) setData(r.data);
      else setError(r.error.message);
    });
    return () => {
      dead = true;
    };
  }, [page]);
  if (error) return <FormMessage kind="err">{error}</FormMessage>;
  if (!data) return <div className="sk" aria-busy="true" aria-label="Loading home visits" style={{ height: 200, borderRadius: 12 }} />;
  const pages = Math.max(1, Math.ceil(data.meta.total / data.meta.pageSize));
  return (
    <div>
      <h2 style={{ fontSize: "1.5rem", marginBottom: 12 }}>Your home visits</h2>
      {data.items.length === 0 ? (
        <div className="empty">
          <p>You have not booked a home visit yet.</p>
          <Link className="btn" href="/try-at-home" style={{ marginTop: 14 }}>
            Book a home visit
          </Link>
        </div>
      ) : (
        <ul className="orders">
          {data.items.map((b) => (
            <li key={b.id} className="box">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <Link href={`/try-at-home/booking/${b.id}`} className="ono">
                  Visit {b.number ? `#${b.number}` : ""}
                </Link>
                <span className="pill">{statusText(b.status)}</span>
              </div>
              <p className="mut">
                {b.slot ? `${dayLabel(b.slot.date)}, ${windowLabel(b.slot.start, b.slot.end)}` : ""} · {b.itemCount ?? b.items?.length ?? 0} {(b.itemCount ?? b.items?.length ?? 0) === 1 ? "piece" : "pieces"}
              </p>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="pager" aria-label="Home visit pages">
          {page > 1 ? <Link href={`/account/bookings?page=${page - 1}`}>Previous</Link> : <span className="dis">Previous</span>}
          <span aria-current="page">
            Page {page} of {pages}
          </span>
          {page < pages ? <Link href={`/account/bookings?page=${page + 1}`}>Next</Link> : <span className="dis">Next</span>}
        </nav>
      )}
    </div>
  );
}
