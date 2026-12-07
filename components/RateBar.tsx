"use client";
import { useQuery } from "@tanstack/react-query";
import { formatRate } from "@/lib/money";
import type { Rate } from "@/lib/types";

const SHOW = ["gold_22k", "gold_24k"];

export function RateBar({ initial }: { initial: Rate[] }) {
  const { data } = useQuery({
    queryKey: ["rates"],
    queryFn: async () => {
      const r = await fetch("/api/rates");
      if (!r.ok) throw new Error("rates");
      return ((await r.json()).data as Rate[]) || [];
    },
    initialData: initial,
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
  });
  const rates = SHOW.map((k) => data.find((r) => r.key === k)).filter((r): r is Rate => !!r);
  if (!rates.length) return null;
  return (
    <div className="rate" role="status" aria-live="off">
      <b>Live gold rate</b>
      {rates.map((r) => (
        <span key={r.key}>
          {" · "}
          {r.label} {formatRate(r.value)}/g
        </span>
      ))}
    </div>
  );
}
