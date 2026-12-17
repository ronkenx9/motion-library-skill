import Link from "next/link";
import { redirect } from "next/navigation";
import { Money } from "@/components/ui";
import { dismissReportAction, resolveDisputeAction, sweepAction, takeDownAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { adminQueues } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Admin() {
  const user = await requireUser("/admin");
  if (!user.is_admin) redirect("/");
  const q = adminQueues();
  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="kicker">Trust & Safety</div>
          <h1 className="font-display text-4xl">Moderation and escrow</h1>
          <p className="mt-1 text-sm text-mute">Payment provider: <b className="text-paper">{config.paymentProvider}</b> · platform fee {config.platformFeeBps / 100}% · model label “{config.modelLabel}”</p>
        </div>
        <form action={sweepAction}><button className="btn btn-ghost">Run deadline refund sweep</button></form>
      </header>

      <section>
        <div className="kicker mb-3">Reports & takedown requests</div>
        <div className="space-y-3">
          {q.reports.map((r) => (
            <div key={r.id} className={`panel p-4 ${r.status !== "open" ? "opacity-50" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="mr-2 rounded bg-sakura/15 px-1.5 py-0.5 font-mono text-[10px] uppercase text-sakura">{r.reason}</span>
                  <Link href={`/requests/${r.request_id}`} className="font-semibold hover:text-cyan">{r.headline}</Link>
                  <p className="mt-1 text-sm text-mute">{r.details || "No details"} · {r.contact || "anonymous"} · {r.status}</p>
                </div>
                {r.status === "open" && r.request_status !== "taken_down" && (
                  <div className="flex gap-2">
                    <form action={takeDownAction}>
                      <input type="hidden" name="requestId" value={r.request_id} />
                      <input type="hidden" name="reason" value={r.reason === "copyright" ? "Copyright notice from rights holder" : `Reported: ${r.reason}`} />
                      <button className="btn btn-primary !py-1.5 text-xs">{r.request_status === "completed" || r.request_status === "refunded" ? "Take down (already settled)" : "Take down + refund"}</button>
                    </form>
                    <form action={dismissReportAction}>
                      <input type="hidden" name="reportId" value={r.id} />
                      <button className="btn btn-ghost !py-1.5 text-xs">Dismiss</button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="kicker mb-3">Disputes</div>
        <div className="space-y-3">
          {q.disputes.map((d) => (
            <div key={d.id} className={`panel p-4 ${d.status !== "open" ? "opacity-50" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/requests/${d.request_id}`} className="font-semibold hover:text-cyan">{d.headline}</Link>
                  <p className="mt-1 text-sm text-mute">“{d.reason}” · <Money cents={d.held} /> held · {d.status}</p>
                </div>
                {d.status === "open" && (
                  <div className="flex gap-2">
                    {(["release", "refund"] as const).map((o) => (
                      <form key={o} action={resolveDisputeAction}>
                        <input type="hidden" name="disputeId" value={d.id} />
                        <input type="hidden" name="outcome" value={o} />
                        <button className={`btn !py-1.5 text-xs ${o === "release" ? "btn-cyan" : "btn-ghost"}`}>{o === "release" ? "Release to creator" : "Refund backers"}</button>
                      </form>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="kicker mb-3">Ledger (latest 40)</div>
        <div className="panel overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs uppercase tracking-wider text-mute">
              <tr><th className="p-3">#</th><th className="p-3">Kind</th><th className="p-3">Request</th><th className="p-3">User</th><th className="p-3">Ref</th><th className="p-3 text-right">Amount</th></tr>
            </thead>
            <tbody>
              {q.ledger.map((l) => (
                <tr key={l.id} className="border-b border-line/50 last:border-0">
                  <td className="p-3 font-mono text-mute">{l.id}</td>
                  <td className="p-3 font-mono uppercase">{l.kind}</td>
                  <td className="p-3"><Link href={`/requests/${l.request_id}`} className="text-cyan">#{l.request_id}</Link></td>
                  <td className="p-3 text-mute">{l.handle ? `@${l.handle}` : "platform"}</td>
                  <td className="p-3 font-mono text-xs text-mute">{l.provider_ref}</td>
                  <td className="p-3 text-right"><Money cents={l.amount_cents} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
