import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, AmountChips } from "@/components/action-form";
import { BeforeAfter } from "@/components/before-after";
import { Avatar, Money, Notice, ProgressBar, StatusPill, Stars, daysLeft } from "@/components/ui";
import { acceptAction, bidAction, deliverAction, disputeAction, pledgeAction, selectWinnerAction, voteAction } from "@/lib/actions";
import { currentUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { autoAcceptAt, sweepExpired } from "@/lib/market";
import { formatMoney, splitPayout } from "@/lib/money";
import { getDelivery, getLedger, getOpenDispute, getPledges, getRankedBids, getReferences, getRequestDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function RequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; posted?: string }> }) {
  const { id: raw } = await params;
  const sp = await searchParams;
  const id = Number(raw);
  const user = await currentUser();
  await sweepExpired();
  const r = Number.isInteger(id) ? getRequestDetail(id) : undefined;
  if (!r) notFound();

  const refs = getReferences(id);
  const bids = getRankedBids(id, r.goal_cents, user?.id ?? null);
  const pledges = getPledges(id);
  const delivery = getDelivery(id);
  const ledger = getLedger(id);
  const dispute = getOpenDispute(id);
  const isRequester = user?.id === r.requester_id;
  const winner = bids.find((b) => b.id === r.winner_bid_id);
  const isWinner = !!user && winner?.creator_id === user.id;
  const myBid = user ? bids.find((b) => b.creator_id === user.id) : undefined;
  const isBacker = !!user && pledges.some((p) => p.handle === user.handle && p.status === "held");
  const pct = Math.round((r.pledged_cents / r.goal_cents) * 100);
  const preview = splitPayout(r.held_cents, config.platformFeeBps);
  const open = r.status === "funding" || r.status === "in_production";
  const autoAccept = delivery && r.status === "delivered" ? autoAcceptAt(delivery.created_at).toISOString().slice(0, 16).replace("T", " ") + " UTC" : null;

  if (r.status === "taken_down") {
    return (
      <div className="mx-auto max-w-xl py-20 text-center">
        <StatusPill status="taken_down" />
        <h1 className="mt-4 font-display text-3xl">This request was taken down</h1>
        <p className="mt-3 text-mute">Reason: {r.takedown_reason}. Every backer was refunded in full.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {sp.posted && <Notice tone="ok">Your request is live. Share it so fans can back it — creators can start bidding now.</Notice>}
      {sp.error && <Notice tone="error">{sp.error}</Notice>}

      <header className="flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-3xl">
          <div className="kicker mb-2 flex flex-wrap items-center gap-3">
            <span className="!text-cyan">{r.anime_title}</span>
            <span>{r.episode}</span>
            <span className="rounded bg-white/5 px-1.5">{r.timestamp}</span>
          </div>
          <h1 className="font-display text-3xl leading-tight md:text-5xl">{r.headline}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-mute">
            <StatusPill status={r.status} />
            <span className="flex items-center gap-2">
              <Avatar name={r.requester_name} hue={r.requester_hue} size={22} /> requested by <b className="text-paper">@{r.requester_handle}</b>
            </span>
            <Link href={`/requests/${r.id}/report`} className="text-xs underline decoration-dotted underline-offset-4 hover:text-sakura">
              Report / takedown
            </Link>
          </div>
        </div>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-8">
          <BeforeAfter hue={r.hue} seed={r.id} beforeUrl={r.source_url} afterUrl={delivery?.video_url} afterLabel={winner ? `Retake by @${winner.creator_handle}` : "Retake"} />

          <div className="grid gap-4 md:grid-cols-2">
            <div className="panel p-5">
              <div className="kicker mb-2 !text-sakura">What&apos;s wrong</div>
              <p className="whitespace-pre-line leading-relaxed">{r.problem}</p>
            </div>
            <div className="panel p-5">
              <div className="kicker mb-2 !text-cyan">What the retake should be</div>
              <p className="whitespace-pre-line leading-relaxed">{r.vision}</p>
            </div>
          </div>

          {refs.length > 0 && (
            <div>
              <div className="kicker mb-2">References</div>
              <div className="flex flex-wrap gap-2">
                {refs.map((ref) => (
                  <a key={ref.id} href={ref.url} target="_blank" rel="noreferrer noopener" className="flex max-w-full items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm hover:border-cyan">
                    <span className="rounded bg-white/10 px-1.5 font-mono text-[10px] uppercase">{ref.kind === "image" ? "img" : "link"}</span>
                    <span className="truncate">{ref.url.replace(/^https?:\/\//, "")}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          <section id="bids" className="scroll-mt-24">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="kicker">入札 · Creator bids</div>
                <h2 className="font-display text-2xl">{bids.length} {bids.length === 1 ? "bid" : "bids"}, ranked</h2>
              </div>
              <p className="max-w-sm text-xs text-mute">
                Score = rating {Math.round(config.scoring.ratingWeight * 100)}% · track record {Math.round(config.scoring.experienceWeight * 100)}% · price fit vs. goal{" "}
                {Math.round(config.scoring.priceWeight * 100)}%. Backer upvotes are shown as a signal. The requester makes the final pick.
              </p>
            </div>
            {bids.length === 0 && <div className="panel p-8 text-center text-mute">No bids yet. Creators, this one is open.</div>}
            <div className="space-y-3">
              {bids.map((b, i) => {
                const covered = r.held_cents >= b.price_cents;
                const rating = b.rating_count ? b.rating_sum / b.rating_count : null;
                return (
                  <article key={b.id} className={`panel relative overflow-hidden p-5 ${b.status === "won" ? "!border-lime/60 shadow-[0_0_40px_-10px] shadow-lime/40" : ""} ${b.status === "lost" ? "opacity-60" : ""}`}>
                    {b.status === "won" && <span className="absolute right-0 top-0 rounded-bl-xl bg-lime px-3 py-1 text-xs font-black uppercase text-ink">Appointed</span>}
                    <div className="flex flex-wrap items-start gap-4">
                      <div className="flex w-14 flex-col items-center">
                        <span className="font-display text-3xl leading-none">{b.score.total}</span>
                        <span className="kicker !text-[9px]">score</span>
                        <span className="mt-1 font-mono text-[10px] text-mute">#{i + 1}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <Link href={`/creators/${b.creator_handle}`} className="flex items-center gap-2 font-bold hover:text-cyan">
                            <Avatar name={b.creator_name} hue={b.creator_hue} size={28} /> {b.creator_name}
                          </Link>
                          <Stars value={rating} count={b.rating_count} />
                          <span className="font-mono text-xs text-mute">{b.completed_jobs} jobs</span>
                        </div>
                        <p className="mt-2 text-[15px] leading-relaxed">{b.pitch}</p>
                        {b.test_frame_url && (
                          <a href={b.test_frame_url} target="_blank" rel="noreferrer noopener" className="mt-2 inline-flex items-center gap-2 text-xs text-cyan hover:underline">
                            <span className="rounded bg-cyan/10 px-1.5 font-mono uppercase">test frame</span> {b.test_frame_url.replace(/^https?:\/\//, "")}
                          </a>
                        )}
                        <div className="mt-3 grid max-w-md grid-cols-3 gap-3">
                          {(
                            [
                              ["Rating", b.score.rating],
                              ["Record", b.score.experience],
                              ["Price fit", b.score.priceFit],
                            ] as const
                          ).map(([k, v]) => (
                            <div key={k}>
                              <div className="flex justify-between text-[10px] uppercase tracking-wider text-mute"><span>{k}</span><span className="font-mono">{v}</span></div>
                              <div className="mt-1 h-1 rounded-full bg-white/10"><div className="h-full rounded-full bg-cyan" style={{ width: `${v}%` }} /></div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2 text-right">
                        <Money cents={b.price_cents} className="text-2xl font-bold text-gold" />
                        <span className="text-xs text-mute">{b.turnaround_days}-day turnaround</span>
                        <form action={voteAction}>
                          <input type="hidden" name="requestId" value={r.id} />
                          <input type="hidden" name="bidId" value={b.id} />
                          <button
                            disabled={r.status !== "funding" || !isBacker}
                            title={isBacker ? "Upvote as a backer" : "Back this request to upvote bids"}
                            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition ${b.voted ? "border-sakura bg-sakura/15 text-sakura" : "border-line text-mute hover:border-sakura"} disabled:cursor-not-allowed disabled:hover:border-line`}
                          >
                            ▲ <span className="font-mono">{b.votes}</span>
                          </button>
                        </form>
                        {isRequester && r.status === "funding" && (
                          covered ? (
                            <ActionForm action={selectWinnerAction} hidden={{ requestId: r.id, bidId: b.id }} submit="Appoint creator" buttonClass="btn btn-cyan !py-1.5 text-xs" />
                          ) : (
                            <span className="max-w-[10rem] text-[11px] text-mute">Escrow needs {formatMoney(b.price_cents - r.held_cents)} more to appoint</span>
                          )
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {r.status === "funding" && user?.is_creator && !isRequester ? (
              <div className="panel mt-6 p-5">
                <div className="kicker mb-1">{myBid ? "Update your bid" : "Pitch this retake"}</div>
                <h3 className="mb-4 font-display text-xl">Bid as @{user.handle}</h3>
                <ActionForm action={bidAction} hidden={{ requestId: r.id }} submit={myBid ? "Update bid" : "Place bid"} buttonClass="btn btn-primary">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label>
                      <span className="label">Your price (USD)</span>
                      <input name="price" inputMode="decimal" className="field font-mono" defaultValue={myBid ? myBid.price_cents / 100 : ""} placeholder={String(r.goal_cents / 100)} required />
                    </label>
                    <label>
                      <span className="label">Turnaround (days)</span>
                      <input name="turnaround" type="number" min={1} max={90} className="field font-mono" defaultValue={myBid?.turnaround_days ?? 7} required />
                    </label>
                  </div>
                  <label className="block">
                    <span className="label">Pitch</span>
                    <textarea name="pitch" rows={3} className="field" defaultValue={myBid?.pitch} placeholder="How you'll approach it, what you'll keep from the original, what you'll fix." required />
                  </label>
                  <label className="block">
                    <span className="label">Style test frame link (optional)</span>
                    <input name="testFrameUrl" className="field" defaultValue={myBid?.test_frame_url ?? ""} placeholder="https://…" />
                  </label>
                </ActionForm>
              </div>
            ) : r.status === "funding" && !isRequester ? (
              <p className="mt-4 text-sm text-mute">
                Are you an AI animator? {user ? <Link href="/me" className="text-cyan underline">Turn on your creator profile</Link> : <Link href={`/login?next=/requests/${r.id}`} className="text-cyan underline">Log in</Link>} to bid.
              </p>
            ) : null}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="panel overflow-hidden">
            <div className="p-5">
              <div className="flex items-baseline justify-between">
                <Money cents={r.pledged_cents} className="font-display text-4xl text-paper" />
                <span className="font-mono text-sm text-mute">{pct}%</span>
              </div>
              <div className="mt-1 text-sm text-mute">pledged of <Money cents={r.goal_cents} /> goal</div>
              <div className="mt-4"><ProgressBar pledged={r.pledged_cents} goal={r.goal_cents} size="lg" /></div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div><div className="font-display text-xl">{r.backers}</div><div className="kicker !text-[9px]">backers</div></div>
                <div><div className="font-display text-xl">{r.bids}</div><div className="kicker !text-[9px]">bids</div></div>
                <div><div className="font-display text-xl">{open ? daysLeft(r.deadline) : "—"}</div><div className="kicker !text-[9px]">days left</div></div>
              </div>
            </div>
            {open ? (
              <div className="border-t border-line bg-white/[0.02] p-5">
                {user ? (
                  <ActionForm action={pledgeAction} hidden={{ requestId: r.id }} submit="Pledge to this retake" buttonClass="btn btn-gold w-full" resetOnOk>
                    <AmountChips name="amount" presets={[5, 20, 50, 100]} />
                  </ActionForm>
                ) : (
                  <Link href={`/login?next=/requests/${r.id}`} className="btn btn-gold w-full">Log in to pledge</Link>
                )}
                <p className="mt-3 text-xs leading-relaxed text-mute">
                  🔒 Held in escrow, not charged. Released only when the requester accepts a delivered retake; refunded in full if nobody delivers by{" "}
                  <b className="text-paper">{r.deadline}</b>.
                </p>
              </div>
            ) : null}
          </div>

          {isRequester && r.status === "delivered" && (
            <div className="panel border-gold/50 p-5">
              <div className="kicker mb-1 !text-gold">Your call</div>
              <h3 className="font-display text-xl">Review the retake</h3>
              <p className="mt-1 text-sm text-mute">
                Accepting releases <Money cents={preview.creatorCents} className="text-paper" /> to @{winner?.creator_handle} (escrow <Money cents={preview.grossCents} /> minus{" "}
                {config.platformFeeBps / 100}% fee <Money cents={preview.feeCents} />).
              </p>
              <p className="mt-2 text-xs text-gold">Auto-accepts and pays out on {autoAccept} unless you accept or dispute first.</p>
              {delivery?.notes && <p className="mt-3 rounded-lg bg-white/5 p-3 text-sm">“{delivery.notes}”</p>}
              <ActionForm action={acceptAction} hidden={{ requestId: r.id }} submit="Accept & release funds" buttonClass="btn btn-primary w-full" className="mt-4">
                <div>
                  <span className="label">Rate the creator</span>
                  <div className="flex flex-row-reverse justify-end gap-1">
                    {[5, 4, 3, 2, 1].map((n) => (
                      <label key={n} className="cursor-pointer">
                        <input type="radio" name="rating" value={n} defaultChecked={n === 5} className="peer sr-only" />
                        <span className="grid h-9 w-9 place-items-center rounded-lg border border-line font-mono peer-checked:border-gold peer-checked:bg-gold/15 peer-checked:text-gold">{n}★</span>
                      </label>
                    ))}
                  </div>
                </div>
                <textarea name="review" rows={2} className="field" placeholder="Short public review (optional)" />
              </ActionForm>
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer text-mute hover:text-paper">Something&apos;s wrong? Open a dispute</summary>
                <ActionForm action={disputeAction} hidden={{ requestId: r.id }} submit="Open dispute" buttonClass="btn btn-ghost w-full" className="mt-3">
                  <textarea name="reason" rows={3} className="field" placeholder="What doesn't match the brief?" required />
                </ActionForm>
              </details>
            </div>
          )}

          {isWinner && r.status === "in_production" && (
            <div className="panel border-cyan/50 p-5">
              <div className="kicker mb-1 !text-cyan">You&apos;re appointed</div>
              <h3 className="font-display text-xl">Deliver the retake</h3>
              <p className="mt-1 text-sm text-mute">Escrow currently holds <Money cents={r.held_cents} className="text-paper" />. Link the finished clip (unlisted video, drive link).</p>
              <ActionForm action={deliverAction} hidden={{ requestId: r.id }} submit="Submit delivery" buttonClass="btn btn-cyan w-full" className="mt-4">
                <input name="videoUrl" className="field" placeholder="https://…" required />
                <textarea name="notes" rows={2} className="field" placeholder="Notes for the requester (optional)" />
              </ActionForm>
            </div>
          )}

          {r.status === "in_production" && winner && !isWinner && (
            <Notice>@{winner.creator_handle} is on it · {winner.turnaround_days}-day turnaround quoted. Pledges still welcome; they all go to the retake.</Notice>
          )}
          {r.status === "delivered" && !isRequester && <Notice>Delivered by @{winner?.creator_handle}. Waiting for @{r.requester_handle} to accept; auto-accepts on {autoAccept}.</Notice>}
          {r.status === "disputed" && dispute && (
            <Notice tone="error">Disputed: “{dispute.reason}” Funds stay in escrow until Trust & Safety resolves it.</Notice>
          )}
          {r.status === "completed" && delivery && (
            <div className="panel border-lime/50 p-5">
              <div className="kicker !text-lime">完成 · Retake complete</div>
              <div className="mt-2 text-gold">{"★".repeat(delivery.rating ?? 0)}</div>
              {delivery.review && <p className="mt-1 text-sm">“{delivery.review}”</p>}
              <p className="mt-2 text-xs text-mute">Paid out to @{winner?.creator_handle} on {delivery.decided_at?.slice(0, 10)}.</p>
            </div>
          )}
          {r.status === "refunded" && <Notice>Refunded: nothing was delivered by the deadline, or a dispute was resolved for the backers. Every pledge was returned.</Notice>}

          <div className="panel p-5">
            <div className="kicker mb-3 flex items-center justify-between">
              <span>Escrow ledger</span>
              <span className="rounded bg-white/5 px-1.5 !text-[9px]">{ledger[0]?.provider ?? "mock"} provider</span>
            </div>
            <ul className="max-h-72 space-y-2 overflow-auto pr-1 text-sm">
              {ledger.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className={`mr-2 rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${KIND[l.kind] ?? "bg-white/10"}`}>{l.kind}</span>
                    <span className="text-mute">{l.handle ? `@${l.handle}` : "platform"}</span>
                  </span>
                  <Money cents={l.amount_cents} className={l.kind === "payout" ? "text-lime" : l.kind === "refund" ? "text-mute line-through" : ""} />
                </li>
              ))}
            </ul>
          </div>

          <div className="panel p-5">
            <div className="kicker mb-3">Backers</div>
            <div className="flex flex-wrap gap-1.5">
              {[...new Map(pledges.map((p) => [p.handle, p])).values()].map((p) => (
                <span key={p.handle} title={`@${p.handle}`}><Avatar name={p.name} hue={p.hue} size={30} /></span>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

const KIND: Record<string, string> = {
  hold: "bg-gold/15 text-gold",
  capture: "bg-cyan/15 text-cyan",
  payout: "bg-lime/15 text-lime",
  fee: "bg-sakura/15 text-sakura",
  refund: "bg-white/10 text-mute",
};
