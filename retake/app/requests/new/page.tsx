import { ActionForm } from "@/components/action-form";
import { createRequestAction } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function NewRequest() {
  await requireUser("/requests/new");
  const minDeadline = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const suggested = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  return (
    <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[1fr_300px]">
      <div>
        <div className="kicker mb-2">New request · 新規</div>
        <h1 className="font-display text-4xl">Which scene deserves a retake?</h1>
        <p className="mt-2 text-mute">Be specific. The best requests name the exact cut and describe the result, so creators can price it.</p>
        <ActionForm action={createRequestAction} submit="Publish request" buttonClass="btn btn-primary !px-8 !py-3" className="mt-8 !space-y-6">
          <fieldset className="panel space-y-4 p-5">
            <legend className="kicker px-2 !text-cyan">The scene</legend>
            <label className="block">
              <span className="label">Headline</span>
              <input name="headline" className="field" maxLength={120} placeholder="The rooftop duel is four drawings and a pan" required />
            </label>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block sm:col-span-1">
                <span className="label">Anime title</span>
                <input name="animeTitle" className="field" placeholder="Neon Ronin 2099" required />
              </label>
              <label className="block">
                <span className="label">Episode</span>
                <input name="episode" className="field" placeholder="S1 · Ep 7" required />
              </label>
              <label className="block">
                <span className="label">Timestamp</span>
                <input name="timestamp" className="field font-mono" placeholder="14:32 – 15:10" required />
              </label>
            </div>
            <label className="block">
              <span className="label">Link to the source clip</span>
              <input name="sourceUrl" type="url" className="field" placeholder="https://…" required />
              <span className="mt-1 block text-xs text-mute">A link to where the clip lives (official stream, timestamped). We never host copies of the source.</span>
            </label>
            <label className="block">
              <span className="label">Reference links or images (optional, one per line)</span>
              <textarea name="references" rows={3} className="field font-mono text-sm" placeholder={"https://…/storyboard.png\nhttps://…/reference-reel"} />
            </label>
          </fieldset>
          <fieldset className="panel space-y-4 p-5">
            <legend className="kicker px-2 !text-sakura">The brief</legend>
            <label className="block">
              <span className="label">What&apos;s wrong with it</span>
              <textarea name="problem" rows={4} className="field" placeholder="Held drawings, off-model faces, CG that doesn't match…" required />
            </label>
            <label className="block">
              <span className="label">What the retake should look like</span>
              <textarea name="vision" rows={4} className="field" placeholder="What to keep, what to change, references for the feel." required />
            </label>
          </fieldset>
          <fieldset className="panel grid gap-4 p-5 sm:grid-cols-2">
            <legend className="kicker px-2 !text-gold">Funding</legend>
            <label className="block">
              <span className="label">Funding goal (USD)</span>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-mute">$</span>
                <input name="goal" inputMode="decimal" className="field !pl-7 font-mono" placeholder="500" required />
              </div>
              <span className="mt-1 block text-xs text-mute">Minimum ${config.minGoalCents / 100}. Creators bid against it.</span>
            </label>
            <label className="block">
              <span className="label">Deadline</span>
              <input name="deadline" type="date" min={minDeadline} defaultValue={suggested} className="field font-mono" required />
              <span className="mt-1 block text-xs text-mute">Nothing delivered by then → every backer is refunded.</span>
            </label>
          </fieldset>
        </ActionForm>
      </div>
      <aside className="space-y-4 lg:pt-24">
        <div className="panel p-5 text-sm">
          <div className="kicker mb-2">Ground rules</div>
          <ul className="list-disc space-y-2 pl-4 text-mute">
            <li>Links only. Don&apos;t upload or rehost episodes.</li>
            <li>Retakes are fan works; rights holders can request takedown at any time and backers are refunded.</li>
            <li>Escrow is released when you accept the delivery, minus a {config.platformFeeBps / 100}% platform fee. If you neither accept nor dispute within {config.autoAcceptDays} days, it auto-accepts.</li>
            <li>Creators work with {config.modelLabel} ({config.modelStage}) and their own tools.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
