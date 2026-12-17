import Link from "next/link";
import { notFound } from "next/navigation";
import { SceneArt } from "@/components/scene-art";
import { Avatar, Money, StatusPill, Stars } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { getCreator, getCreatorBids, getPortfolio, getReviews } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function CreatorPage({ params }: { params: Promise<{ handle: string }> }) {
  await currentUser();
  const { handle } = await params;
  const c = getCreator(handle);
  if (!c) notFound();
  const portfolio = getPortfolio(c.id);
  const bids = getCreatorBids(c.id);
  const reviews = getReviews(c.id);
  const rating = c.rating_count ? c.rating_sum / c.rating_count : null;
  return (
    <div className="space-y-10">
      <header className="panel relative overflow-hidden p-8">
        <div className="halftone pointer-events-none absolute -right-10 -top-10 h-64 w-64 rounded-full opacity-20" style={{ color: `hsl(${c.hue} 90% 60%)` }} />
        <div className="relative flex flex-wrap items-center gap-6">
          <Avatar name={c.name} hue={c.hue} size={96} />
          <div className="min-w-0 flex-1">
            <div className="kicker">@{c.handle}</div>
            <h1 className="font-display text-4xl">{c.name}</h1>
            <p className="mt-1 text-cyan">{c.headline}</p>
            <p className="mt-3 max-w-2xl text-mute">{c.bio}</p>
          </div>
          <dl className="grid grid-cols-3 gap-6 text-center">
            <div><dt className="kicker !text-[9px]">Rating</dt><dd className="mt-1"><Stars value={rating} count={c.rating_count} /></dd></div>
            <div><dt className="kicker !text-[9px]">Jobs</dt><dd className="mt-1 font-display text-2xl">{c.completed_jobs}</dd></div>
            <div><dt className="kicker !text-[9px]">Earned</dt><dd className="mt-1 font-display text-2xl"><Money cents={c.earned_cents} /></dd></div>
          </dl>
        </div>
      </header>

      <section>
        <div className="kicker mb-3">Portfolio · past retakes</div>
        {portfolio.length === 0 ? <p className="text-mute">No portfolio yet.</p> : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {portfolio.map((p) => (
              <div key={p.id} className="panel overflow-hidden">
                <div className="grid grid-cols-2">
                  <a href={p.before_url} target="_blank" rel="noreferrer noopener" className="relative aspect-video"><SceneArt hue={p.hue} seed={p.id * 7} variant="before" /><span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1 font-mono text-[9px]">BEFORE</span></a>
                  <a href={p.after_url} target="_blank" rel="noreferrer noopener" className="relative aspect-video"><SceneArt hue={p.hue} seed={p.id * 7} variant="after" /><span className="absolute left-1.5 top-1.5 rounded bg-sakura px-1 font-mono text-[9px]">AFTER</span></a>
                </div>
                <div className="p-4">
                  <div className="font-semibold">{p.title}</div>
                  <div className="text-xs text-mute">{p.anime_title}{p.request_id && <> · <Link href={`/requests/${p.request_id}`} className="text-cyan">via Retake</Link></>}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <div className="kicker mb-3">Reviews</div>
          {reviews.length === 0 ? <p className="text-mute">No reviews on Retake yet.</p> : (
            <ul className="space-y-3">
              {reviews.map((r) => (
                <li key={r.request_id} className="panel p-4">
                  <div className="text-gold">{"★".repeat(r.rating)}</div>
                  <p className="mt-1">“{r.review}”</p>
                  <div className="mt-2 text-xs text-mute">@{r.reviewer} on <Link href={`/requests/${r.request_id}`} className="text-cyan">{r.headline}</Link></div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <div className="kicker mb-3">Bids</div>
          <ul className="space-y-2">
            {bids.map((b) => (
              <li key={b.id}>
                <Link href={`/requests/${b.request_id}`} className="panel flex items-center justify-between gap-3 p-3 hover:border-cyan/50">
                  <span className="min-w-0"><span className="block truncate font-semibold">{b.headline}</span><span className="text-xs text-mute">{b.anime_title} · bid {b.status}</span></span>
                  <span className="flex flex-col items-end gap-1"><Money cents={b.price_cents} className="text-gold" /><StatusPill status={b.request_status} /></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
