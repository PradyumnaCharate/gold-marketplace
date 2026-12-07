"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { formatINR } from "@/lib/money";
import { SORTS, activeFilterCount, listingHref, type Filters, type SortKey } from "@/lib/filters";

interface Common {
  basePath: string;
  filters: Filters;
}

function useNavigate(basePath: string) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (f: Filters) => start(() => router.push(listingHref(basePath, { ...f, page: 1 }), { scroll: false }));
  return { go, pending };
}

export interface FilterHints {
  /** whole rupees */
  price: { min: number; max: number } | null;
  /** grams */
  weight: { min: number; max: number } | null;
}

export function FilterPanel({ basePath, filters, karats, hints, idp }: Common & { karats: { value: number; count: number }[]; hints: FilterHints; idp: string }) {
  const { go, pending } = useNavigate(basePath);
  const [vals, setVals] = useState({
    minPrice: filters.minPrice?.toString() ?? "",
    maxPrice: filters.maxPrice?.toString() ?? "",
    minWeight: filters.minWeight?.toString() ?? "",
    maxWeight: filters.maxWeight?.toString() ?? "",
  });
  const [karat, setKarat] = useState(filters.karat);
  const karatKey = filters.karat.join(",");
  useEffect(() => setKarat(filters.karat), [karatKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = JSON.stringify([filters.minPrice, filters.maxPrice, filters.minWeight, filters.maxWeight]);
  useEffect(() => {
    setVals({
      minPrice: filters.minPrice?.toString() ?? "",
      maxPrice: filters.maxPrice?.toString() ?? "",
      minWeight: filters.minWeight?.toString() ?? "",
      maxWeight: filters.maxWeight?.toString() ?? "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const toNum = (s: string, int: boolean) => {
    const n = Number(s);
    if (s.trim() === "" || !Number.isFinite(n) || n < 0) return undefined;
    return int ? Math.floor(n) : n;
  };
  const commit = () => {
    const next: Filters = {
      ...filters,
      minPrice: toNum(vals.minPrice, true),
      maxPrice: toNum(vals.maxPrice, true),
      minWeight: toNum(vals.minWeight, false),
      maxWeight: toNum(vals.maxWeight, false),
    };
    if (JSON.stringify([next.minPrice, next.maxPrice, next.minWeight, next.maxWeight]) !== key) go(next);
  };
  const field = (name: keyof typeof vals, label: string, unit: string, step: string) => (
    <label htmlFor={`${idp}-${name}`}>
      {label}
      <input
        id={`${idp}-${name}`}
        type="number"
        inputMode="decimal"
        min={0}
        step={step}
        value={vals[name]}
        placeholder={unit}
        aria-describedby={(name.endsWith("Price") ? hints.price : hints.weight) ? `${idp}-${name.endsWith("Price") ? "price" : "weight"}-hint` : undefined}
        onChange={(e) => setVals((v) => ({ ...v, [name]: e.target.value }))}
        onBlur={commit}
      />
    </label>
  );

  return (
    <form
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        commit();
      }}
    >
      {karats.length > 0 && (
        <fieldset className="fg" style={{ border: 0, borderBottom: "1px solid var(--line)", minWidth: 0 }}>
          <legend>
            <h2 style={{ fontSize: "1.1rem", marginBottom: 8 }}>Karat</h2>
          </legend>
          {karats.map((k) => (
            <label key={k.value}>
              <input
                type="checkbox"
                checked={karat.includes(k.value)}
                onChange={(e) => {
                  const next = e.target.checked ? [...karat, k.value].sort((a, b) => a - b) : karat.filter((x) => x !== k.value);
                  setKarat(next);
                  go({ ...filters, karat: next });
                }}
              />
              {k.value}K <small>({k.count})</small>
            </label>
          ))}
        </fieldset>
      )}
      <div className="fg">
        <h2>Price (₹)</h2>
        <div className="pair">
          {field("minPrice", "From", "Min", "1000")}
          {field("maxPrice", "To", "Max", "1000")}
        </div>
        {hints.price && (
          <small className="hint" id={`${idp}-price-hint`}>
            Pieces range from {formatINR(hints.price.min * 100)} to {formatINR(hints.price.max * 100)}
          </small>
        )}
      </div>
      <div className="fg">
        <h2>Weight (g)</h2>
        <div className="pair">
          {field("minWeight", "From", "Min", "0.1")}
          {field("maxWeight", "To", "Max", "0.1")}
        </div>
        {hints.weight && (
          <small className="hint" id={`${idp}-weight-hint`}>
            Available from {Number(hints.weight.min.toFixed(2))} g to {Number(hints.weight.max.toFixed(2))} g
          </small>
        )}
      </div>
      <button type="submit" className="btn alt" style={{ marginTop: 14, padding: "10px 18px" }}>
        Apply
      </button>
    </form>
  );
}

export function ClearFilters({ basePath, filters, label = "Clear all filters", className = "lnk" }: Common & { label?: string; className?: string }) {
  const { go } = useNavigate(basePath);
  return (
    <button type="button" className={className} onClick={() => go({ ...filters, q: "", karat: [], minPrice: undefined, maxPrice: undefined, minWeight: undefined, maxWeight: undefined, sort: "newest", page: 1 })}>
      {label}
    </button>
  );
}

export function SortSelect({ basePath, filters }: Common) {
  const { go } = useNavigate(basePath);
  return (
    <>
      <label className="sr-only" htmlFor="sort-select">
        Sort by
      </label>
      <select id="sort-select" value={filters.sort} onChange={(e) => go({ ...filters, sort: e.target.value as SortKey })}>
        {SORTS.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </>
  );
}

export function FilterSheet({ basePath, filters, karats, hints }: Common & { karats: { value: number; count: number }[]; hints: FilterHints }) {
  const ref = useRef<HTMLDialogElement>(null);
  const n = activeFilterCount({ ...filters, sort: "newest", q: "" });
  return (
    <>
      <button type="button" className="btn alt fopen" style={{ padding: "8px 18px", minHeight: 44 }} onClick={() => ref.current?.showModal()}>
        Filters{n ? ` (${n})` : ""}
      </button>
      <dialog id="fsheet" ref={ref} aria-label="Filters">
        <div style={{ padding: 20 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: "1.25rem" }}>Filters</h2>
            <button type="button" className="lnk" onClick={() => ref.current?.close()}>
              Close
            </button>
          </div>
          <FilterPanel basePath={basePath} filters={filters} karats={karats} hints={hints} idp="sheet" />
          <button type="button" className="btn full" style={{ marginTop: 14 }} onClick={() => ref.current?.close()}>
            Show results
          </button>
        </div>
      </dialog>
    </>
  );
}
