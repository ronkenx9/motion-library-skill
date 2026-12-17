import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { sweepExpired } from "@/lib/market";
import { listCreators, mostFunded, platformStats, recentlyCompleted, trendingRequests } from "@/lib/queries";
import { RequestCard } from "@/components/request-card";
import { SceneArt } from "@/components/scene-art";
import { Avatar, Money, SectionTitle, Stars } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Home() {
  await currentUser();
  await sweepExpired();
  const stats = platformStats();
  const trending = trendingRequests(3);
  const funded = mostFunded(4);
  const done = recentlyCompleted(2);
  const creators = listCreators().slice(0, 4);
  const fee = config.platformFeeBps / 100;

  return (
    <div className="space-y-20">
      <section className="relative grid items-center gap-10 pt-6 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <div className="kicker mb-4 flex items-center gap-2">
            <span className="h-px w-8 bg-sakura" /> Fan-funded retakes · {config.modelLabel} era
          </div>
          <h1 className="font-display text-5xl leading-[1.02] md:text-7xl">
            Crowdfund the scene
            <br />
            <span className="relative inline-block text-sakura">
              they rushed.
              <svg className="absolute -bottom-3 left-0 w-full" viewBox="0 0 300 12" preserveAspectRatio="none"><path d="M2 9 Q 80 1 150 6 T 298 4" stroke="#36e6ff" strokeWidth="3" fill="none" strokeLinecap="round" /></svg>
            </span>
          </h1>
          <p className="mt-8 max-w-xl text-lg text-mute">
            Point at the slideshow fight, the off-model reunion, the CG dragon that doesn&apos;t belong. Fans chip in, professional AI creators bid, and the best
            one gets appointed and paid when the retake lands.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/requests/new" className="btn btn-primary !px-6 !py-3 text-base">Request a retake</Link>
            <Link href="/requests" className="btn btn-ghost !px-6 !py-3 text-base">Back a scene</Link>
          </div>
          <dl className="mt-10 grid max-w-xl grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ["In escrow", <Money key="a" cents={stats.held} />],
              ["Paid to creators", <Money key="b" cents={stats.paid} />],
              ["Scenes requested", stats.requests],
              ["Creators", stats.creators],
            ].map(([k, v]) => (
              <div key={String(k)} className="border-l border-line pl-3">
                <dt className="kicker !text-[10px]">{k}</dt>
                <dd className="mt-1 font-display text-xl">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="relative h-[300px] md:h-[420px]">
          <div className="absolute right-6 top-0 w-[78%] rotate-[4deg] overflow-hidden rounded-2xl border border-line shadow-2xl">
            <div className="aspect-video"><SceneArt hue={320} seed={7} variant="after" /></div>
            <span className="absolute left-3 top-3 rounded bg-sakura px-2 py-0.5 font-mono text-[10px] uppercase">Retake · 24fps on ones</span>
          </div>
          <div className="absolute bottom-6 left-0 w-[70%] -rotate-[5deg] overflow-hidden rounded-2xl border border-line shadow-2xl">
            <div className="aspect-video"><SceneArt hue={320} seed={7} variant="before" /></div>
            <span className="absolute left-3 top-3 rounded bg-black/70 px-2 py-0.5 font-mono text-[10px] uppercase">Original · 4 drawings</span>
          </div>
          <div className="absolute bottom-0 right-0 rotate-[-8deg] rounded-xl border-2 border-gold bg-ink px-4 py-2 font-display text-gold shadow-xl">
            リテイク!
          </div>
        </div>
      </section>

      <section>
        <SectionTitle kicker="急上昇 · Trending this week" title="Scenes fans are rallying behind" action={<Link href="/requests" className="text-sm text-mute hover:text-paper">All requests →</Link>} />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {trending.map((r, i) => <RequestCard key={r.id} r={r} rank={i + 1} />)}
        </div>
      </section>

      <section className="grid gap-10 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <SectionTitle kicker="Most funded" title="Biggest pots" />
          <ol className="space-y-2">
            {funded.map((r, i) => (
              <li key={r.id}>
                <Link href={`/requests/${r.id}`} className="panel flex items-center gap-4 p-3 hover:border-sakura/50">
                  <span className="w-8 text-center font-display text-2xl text-white/30">{i + 1}</span>
                  <div className="h-12 w-20 shrink-0 overflow-hidden rounded-lg"><SceneArt hue={r.hue} seed={r.id} variant="before" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{r.headline}</div>
                    <div className="truncate text-xs text-mute">{r.anime_title} · {r.backers} backers</div>
                  </div>
                  <Money cents={r.pledged_cents} className="font-bold text-gold" />
                </Link>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <SectionTitle kicker="完成 · Recently retaken" title="Before / after" />
          <div className="space-y-4">
            {done.map((d) => (
              <Link key={d.request_id} href={`/requests/${d.request_id}`} className="panel block overflow-hidden hover:border-lime/50">
                <div className="grid grid-cols-2">
                  <div className="relative aspect-video"><SceneArt hue={d.hue} seed={d.request_id} variant="before" /><span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 font-mono text-[10px]">BEFORE</span></div>
                  <div className="relative aspect-video"><SceneArt hue={d.hue} seed={d.request_id} variant="after" /><span className="absolute left-2 top-2 rounded bg-sakura px-1.5 font-mono text-[10px]">AFTER</span></div>
                </div>
                <div className="flex items-center gap-3 p-4">
                  <Avatar name={d.creator_name} hue={d.creator_hue} size={32} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{d.headline}</div>
                    <div className="truncate text-xs text-mute">“{d.review}”</div>
                  </div>
                  {d.rating && <span className="text-gold">{"★".repeat(d.rating)}</span>}
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="panel relative overflow-hidden p-8 md:p-12">
        <div className="speedlines pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative">
          <SectionTitle kicker="How it works" title="From “this scene hurts” to a paid retake" />
          <div className="grid gap-6 md:grid-cols-4">
            {[
              ["01", "Request", "Link the clip and timestamp, say what's wrong and what the retake should be. Links only, never re-uploads."],
              ["02", "Back it", "Anyone can pledge. Money is held in escrow and refunded automatically if nothing is delivered by the deadline."],
              ["03", "Creators bid", `Pros pitch price, turnaround and a style test frame. Bids are ranked by rating, track record and price fit; backers upvote.`],
              ["04", "Retake lands", `The appointed creator delivers. When the requester accepts, escrow releases to the creator minus a ${fee}% platform fee. No answer within ${config.autoAcceptDays} days counts as accepted.`],
            ].map(([n, t, d]) => (
              <div key={n}>
                <div className="font-display text-4xl text-sakura">{n}</div>
                <div className="mt-2 text-lg font-bold">{t}</div>
                <p className="mt-1 text-sm text-mute">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section>
        <SectionTitle kicker="Top creators" title="Who gets appointed" action={<Link href="/creators" className="text-sm text-mute hover:text-paper">All creators →</Link>} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {creators.map((c) => (
            <Link key={c.id} href={`/creators/${c.handle}`} className="panel p-5 hover:border-cyan/50">
              <div className="flex items-center gap-3">
                <Avatar name={c.name} hue={c.hue} size={44} />
                <div className="min-w-0">
                  <div className="truncate font-bold">{c.name}</div>
                  <div className="text-xs text-mute">@{c.handle}</div>
                </div>
              </div>
              <p className="mt-3 line-clamp-2 text-sm text-mute">{c.headline}</p>
              <div className="mt-4 flex items-center justify-between text-sm">
                <Stars value={c.rating_count ? c.rating_sum / c.rating_count : null} count={c.rating_count} />
                <span className="font-mono text-xs text-mute">{c.completed_jobs} jobs</span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
