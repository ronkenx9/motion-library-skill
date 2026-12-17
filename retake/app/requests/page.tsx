import Link from "next/link";
import { RequestCard } from "@/components/request-card";
import { SectionTitle } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { sweepExpired } from "@/lib/market";
import { listRequests } from "@/lib/queries";

export const dynamic = "force-dynamic";

const TABS = {
  open: { label: "Open for bids", where: "WHERE r.status = 'funding' ORDER BY pledged_cents DESC" },
  production: { label: "In production", where: "WHERE r.status IN ('in_production', 'delivered', 'disputed') ORDER BY r.created_at DESC" },
  done: { label: "Retaken", where: "WHERE r.status = 'completed' ORDER BY r.created_at DESC" },
  new: { label: "Newest", where: "WHERE r.status != 'taken_down' ORDER BY r.created_at DESC" },
} as const;

export default async function Explore({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await currentUser();
  await sweepExpired();
  const { tab: raw } = await searchParams;
  const tab = (raw && raw in TABS ? raw : "open") as keyof typeof TABS;
  const rows = listRequests(TABS[tab].where);
  return (
    <div>
      <SectionTitle kicker="Explore" title="Every scene waiting for its retake" action={<Link href="/requests/new" className="btn btn-primary">Request a retake</Link>} />
      <div className="mb-6 flex flex-wrap gap-2">
        {Object.entries(TABS).map(([k, t]) => (
          <Link key={k} href={`/requests?tab=${k}`} className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${k === tab ? "border-sakura bg-sakura/15 text-paper" : "border-line text-mute hover:text-paper"}`}>
            {t.label}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <div className="panel p-12 text-center text-mute">Nothing here yet.</div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rows.map((r) => <RequestCard key={r.id} r={r} />)}</div>
      )}
    </div>
  );
}
