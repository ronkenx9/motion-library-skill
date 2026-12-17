"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/actions";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function ActionForm({
  action,
  children,
  submit,
  className = "",
  buttonClass = "btn btn-primary w-full",
  hidden,
  resetOnOk = false,
}: {
  action: Action;
  children?: ReactNode;
  submit: string;
  className?: string;
  buttonClass?: string;
  hidden?: Record<string, string | number>;
  resetOnOk?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={`space-y-3 ${className}`} key={resetOnOk && state?.ok ? String(Math.random()) : undefined}>
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      {state?.error && <p className="rounded-lg border border-sakura/50 bg-sakura/10 px-3 py-2 text-sm text-pink-100" role="alert">{state.error}</p>}
      {state?.ok && <p className="rounded-lg border border-lime/40 bg-lime/10 px-3 py-2 text-sm text-lime" role="status">{state.ok}</p>}
      <Submit label={submit} className={buttonClass} />
    </form>
  );
}

function Submit({ label, className }: { label: string; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? "Working…" : label}
    </button>
  );
}

export function AmountChips({ name, presets, defaultValue }: { name: string; presets: number[]; defaultValue?: number }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            className="rounded-full border border-line px-3 py-1 font-mono text-sm hover:border-gold hover:text-gold"
            onClick={(e) => {
              const input = e.currentTarget.closest("form")?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
              if (input) input.value = String(p);
            }}
          >
            ${p}
          </button>
        ))}
      </div>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-mute">$</span>
        <input name={name} inputMode="decimal" defaultValue={defaultValue} className="field !pl-7 font-mono" placeholder="Custom amount" required />
      </div>
    </div>
  );
}
