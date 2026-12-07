"use client";
import type { InputHTMLAttributes, ReactNode } from "react";
import type { FieldError, UseFormRegisterReturn } from "react-hook-form";

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, "name"> {
  label: string;
  reg: UseFormRegisterReturn;
  error?: FieldError | { message?: string };
  hint?: string;
  idPrefix?: string;
  optional?: boolean;
}

/** Label + input + hint + error, wired with aria-invalid/aria-describedby. The message is announced when it appears (role=alert). */
export function TextField({ label, reg, error, hint, idPrefix = "f", optional, ...input }: Props) {
  const id = `${idPrefix}-${reg.name}`;
  const msg = error?.message;
  const describedBy = [hint ? `${id}-hint` : "", msg ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {optional ? <span className="mut"> (optional)</span> : null}
      </label>
      <input id={id} type="text" aria-invalid={msg ? true : undefined} aria-describedby={describedBy} {...input} {...reg} />
      {hint && (
        <small id={`${id}-hint`} className="hint">
          {hint}
        </small>
      )}
      {msg && (
        <p id={`${id}-err`} className="msg err" role="alert">
          {String(msg)}
        </p>
      )}
    </div>
  );
}

export function FormMessage({ kind, children, id }: { kind: "err" | "ok"; children: ReactNode; id?: string }) {
  return (
    <div id={id} role={kind === "err" ? "alert" : "status"} aria-live={kind === "err" ? "assertive" : "polite"}>
      {children ? <p className={`msg ${kind}`}>{children}</p> : null}
    </div>
  );
}
