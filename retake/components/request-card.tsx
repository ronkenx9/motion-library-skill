import Link from "next/link";
import type { RequestCard as Card } from "@/lib/queries";
import { SceneArt } from "./scene-art";
import { Money, ProgressBar, StatusPill, daysLeft } from "./ui";

export function RequestCard({ r, rank }: { r: Card; rank?: number }) {
  const pct = Math.round((r.pledged_cents / r.goal_cents) * 100);
  return (
    <Link href={`/requests/${r.id}`} className="group panel relative flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:border-sakura/50">
      <div className="relative aspect-[16/8] overflow-hidden">
        <div className="absolute inset-0 transition duration-500 group-hover:scale-105">
          <SceneArt hue={r.hue} seed={r.id} variant="before" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/20 to-transparent" />
        {rank !== undefined && (
          <span className="absolute left-3 top-2 font-display text-4xl text-white/90 drop-shadow-[0_2px_0_#ff3d8b]">{String(rank).padStart(2, "0")}</span>
        )}
        <span className="absolute right-3 top-3 rounded-md bg-black/60 px-2 py-0.5 font-mono text-[10px] tracking-wider text-white/80">
          {r.episode} · {r.timestamp}
        </span>
        <div className="absolute bottom-3 left-4 right-4">
          <div className="kicker !text-cyan">{r.anime_title}</div>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4 pt-2">
        <h3 className="text-lg font-bold leading-snug">{r.headline}</h3>
        <div className="mt-auto space-y-2">
          <ProgressBar pledged={r.pledged_cents} goal={r.goal_cents} size="sm" />
          <div className="flex items-baseline justify-between text-sm">
            <span>
              <Money cents={r.pledged_cents} className="font-bold text-paper" />
              <span className="text-mute"> of <Money cents={r.goal_cents} /> · {pct}%</span>
            </span>
            <span className="text-mute">{r.backers} backers</span>
          </div>
          <div className="flex items-center justify-between text-xs text-mute">
            <StatusPill status={r.status} />
            <span>{r.status === "funding" ? `${r.bids} bids · ${daysLeft(r.deadline)}d left` : `by @${r.requester_handle}`}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
