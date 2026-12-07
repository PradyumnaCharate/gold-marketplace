"use client";
import { useStore } from "@/lib/store";

export function Toast() {
  const t = useStore((s) => s.toast);
  return (
    <div role="status" aria-live="polite">
      {t && <div className="toast">{t}</div>}
    </div>
  );
}
