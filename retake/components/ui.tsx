import Link from "next/link";
import type { ReactNode } from "react";
import { formatMoney, fundingProgress } from "@/lib/money";
import type { RequestStatus } from "@/lib/market";

export function Money({ cents, className = "" }: { cents: number; className?: string }) {
  return <span className={`font-mono tabular-nums ${className}`}>{formatMoney(cents)}</span>;
}

export function Avatar({ name, hue, size = 36 }: { name: string; hue: number; size?: number }) {
  const initials = name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  return (
    <span
      className="inline-grid shrink-0 place-items-center rounded-full font-display text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        background: `conic-gradient(from 210deg, hsl(${hue} 90% 60%), hsl(${(hue + 60) % 360} 90% 55%), hsl(${hue} 90% 60%))`,
        boxShadow: `0 0 0 2px #0a0910, 0 0 0 3px hsl(${hue} 90% 60% / 0.5)`,
      }}
    >
      {initials}
    </span>
  );
}

const STATUS: Record<RequestStatus, { label: string; jp: string; cls: string }> = {
  funding: { label: "Funding + bidding", jp: "募集中", cls: "bg-sakura/15 text-sakura border-sakura/40" },
  in_production: { label: "In production", jp: "制作中", cls: "bg-cyan/10 text-cyan border-cyan/40" },
  delivered: { label: "Delivered · in review", jp: "納品", cls: "bg-gold/10 text-gold border-gold/40" },
  disputed: { label: "Disputed", jp: "審議中", cls: "bg-orange-500/10 text-orange-300 border-orange-400/40" },
  settling: { label: "Settling", jp: "精算中", cls: "bg-gold/10 text-gold border-gold/40" },
  completed: { label: "Retake complete", jp: "完成", cls: "bg-lime/10 text-lime border-lime/40" },
  refunded: { label: "Refunded", jp: "返金", cls: "bg-white/5 text-mute border-line" },
  taken_down: { label: "Taken down", jp: "削除", cls: "bg-white/5 text-mute border-line" },
};

export function StatusPill({ status }: { status: RequestStatus }) {
  const s = STATUS[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${s.cls}`}>
      <span className="opacity-70">{s.jp}</span>
      {s.label}
    </span>
  );
}

export function ProgressBar({ pledged, goal, size = "md" }: { pledged: number; goal: number; size?: "sm" | "md" | "lg" }) {
  const p = fundingProgress(pledged, goal);
  const h = size === "lg" ? "h-4" : size === "sm" ? "h-1.5" : "h-2.5";
  return (
    <div className={`relative w-full overflow-hidden rounded-full bg-white/8 ${h}`}>
      <div className="bar-fill absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, p * 100)}%` }} />
      {p > 1 && <div className="absolute inset-y-0 right-0 w-1 bg-lime" />}
    </div>
  );
}

export function SectionTitle({ kicker, title, action }: { kicker: string; title: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        <div className="kicker mb-1">{kicker}</div>
        <h2 className="font-display text-2xl md:text-3xl">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function Stars({ value, count }: { value: number | null; count?: number }) {
  if (value === null) return <span className="text-xs text-mute">New creator</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span className="text-gold">★</span>
      <span className="font-mono">{value.toFixed(2)}</span>
      {count !== undefined && <span className="text-mute">({count})</span>}
    </span>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "ok"; children: ReactNode }) {
  const cls = tone === "error" ? "border-sakura/50 bg-sakura/10 text-pink-100" : tone === "ok" ? "border-lime/40 bg-lime/10 text-lime" : "border-cyan/30 bg-cyan/5 text-cyan-100";
  return <div className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>{children}</div>;
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-semibold text-paper underline decoration-sakura/60 decoration-2 underline-offset-4 hover:decoration-sakura">
      {children}
    </Link>
  );
}

export function daysLeft(deadline: string) {
  const ms = new Date(`${deadline}T23:59:59Z`).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}
