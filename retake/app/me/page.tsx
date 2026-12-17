import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Avatar, Money, StatusPill } from "@/components/ui";
import { creatorModeAction, logoutAction, portfolioAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { getCreatorBids, getMyPledges, getWallet, listRequests } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function Me() {
  const user = await requireUser("/me");
  const mine = listRequests("WHERE r.requester_id = ? ORDER BY r.created_at DESC", user.id);
  const pledges = getMyPledges(user.id);
  const bids = user.is_creator ? getCreatorBids(user.id) : [];
  const wallet = getWallet(user.id);
  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-center gap-5">
        <Avatar name={user.name} hue={user.hue} size={72} />
        <div className="flex-1">
          <div className="kicker">Dashboard</div>
          <h1 className="font-display text-4xl">{user.name}</h1>
          <div className="text-sm text-mute">@{user.handle} · {user.is_creator ? <Link href={`/creators/${user.handle}`} className="text-cyan">public creator profile</Link> : "fan account"}</div>
        </div>
        <form action={logoutAction}><button className="btn btn-ghost">Log out</button></form>
      </header>

      <section className="grid gap-4 sm:grid-cols-4">
        {[
          ["Held in escrow", wallet.held, "text-gold"],
          ["Pledges released", wallet.captured, "text-cyan"],
          ["Refunded to you", wallet.refunded, "text-mute"],
          ["Creator earnings", wallet.earned, "text-lime"],
        ].map(([k, v, c]) => (
          <div key={String(k)} className="panel p-5">
            <div className="kicker !text-[10px]">{k}</div>
            <Money cents={Number(v)} className={`mt-1 block font-display text-3xl ${c}`} />
          </div>
        ))}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <div className="kicker">My requests</div>
            <Link href="/requests/new" className="text-sm text-sakura">+ New</Link>
          </div>
          <ul className="space-y-2">
            {mine.length === 0 && <li className="text-sm text-mute">You haven&apos;t requested a retake yet.</li>}
            {mine.map((r) => (
              <li key={r.id}>
                <Link href={`/requests/${r.id}`} className="panel flex items-center justify-between gap-3 p-3 hover:border-sakura/50">
                  <span className="min-w-0"><span className="block truncate font-semibold">{r.headline}</span><span className="text-xs text-mute"><Money cents={r.pledged_cents} /> of <Money cents={r.goal_cents} /> · {r.bids} bids</span></span>
                  <StatusPill status={r.status} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <div className="kicker mb-3">My pledges</div>
          <ul className="space-y-2">
            {pledges.length === 0 && <li className="text-sm text-mute">No pledges yet. <Link href="/requests" className="text-cyan">Find a scene</Link>.</li>}
            {pledges.map((p) => (
              <li key={p.id}>
                <Link href={`/requests/${p.request_id}`} className="panel flex items-center justify-between gap-3 p-3 hover:border-gold/50">
                  <span className="min-w-0"><span className="block truncate font-semibold">{p.headline}</span><span className="text-xs uppercase tracking-wider text-mute">{p.status}</span></span>
                  <Money cents={p.amount_cents} className="text-gold" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="kicker">Creator mode</div>
            <h2 className="font-display text-2xl">{user.is_creator ? "You can bid on retakes" : "Bid on retakes as a creator"}</h2>
          </div>
          <form action={creatorModeAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="on" value={user.is_creator ? "0" : "1"} />
            {!user.is_creator && <input name="headline" className="field !w-64" placeholder="Your speciality (e.g. fight scenes)" />}
            <button className={user.is_creator ? "btn btn-ghost" : "btn btn-cyan"}>{user.is_creator ? "Turn off" : "Turn on creator mode"}</button>
          </form>
        </div>
        {user.is_creator ? (
          <div className="mt-6 grid gap-8 lg:grid-cols-2">
            <div>
              <div className="kicker mb-3">My bids</div>
              <ul className="space-y-2">
                {bids.length === 0 && <li className="text-sm text-mute">No bids yet. <Link href="/requests" className="text-cyan">Browse open requests</Link>.</li>}
                {bids.map((b) => (
                  <li key={b.id}>
                    <Link href={`/requests/${b.request_id}`} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 hover:border-cyan/50">
                      <span className="min-w-0"><span className="block truncate font-semibold">{b.headline}</span><span className="text-xs text-mute">bid {b.status}</span></span>
                      <Money cents={b.price_cents} className="text-gold" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="kicker mb-3">Add a past redo to your portfolio</div>
              <ActionForm action={portfolioAction} submit="Add to portfolio" buttonClass="btn btn-ghost" resetOnOk>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input name="title" className="field" placeholder="Title" required />
                  <input name="animeTitle" className="field" placeholder="Anime" required />
                  <input name="beforeUrl" className="field" placeholder="Before clip link" required />
                  <input name="afterUrl" className="field" placeholder="After clip link" required />
                </div>
              </ActionForm>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
