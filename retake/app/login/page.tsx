import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Avatar } from "@/components/ui";
import { demoLoginAction, loginAction } from "@/lib/actions";
import { currentUser } from "@/lib/auth";
import { all } from "@/lib/db";
import { DEMO_PASSWORD } from "@/lib/seed";

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  await currentUser();
  const { next = "/" } = await searchParams;
  const demo = all<{ handle: string; name: string; hue: number; is_creator: number; is_admin: number; headline: string }>(
    "SELECT handle, name, hue, is_creator, is_admin, headline FROM users WHERE email LIKE '%@retake.demo' ORDER BY is_admin, is_creator, id",
  );
  return (
    <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-2">
      <div>
        <div className="kicker mb-2">おかえり · Welcome back</div>
        <h1 className="font-display text-4xl">Log in</h1>
        <p className="mt-2 text-mute">One account for everything: request scenes, back them, and bid as a creator.</p>
        <ActionForm action={loginAction} hidden={{ next }} submit="Log in" className="panel mt-6 p-5">
          <label className="block"><span className="label">Email or handle</span><input name="email" className="field" autoComplete="username" required /></label>
          <label className="block"><span className="label">Password</span><input name="password" type="password" className="field" autoComplete="current-password" required /></label>
        </ActionForm>
        <p className="mt-4 text-sm text-mute">New here? <Link href={`/signup?next=${encodeURIComponent(next)}`} className="text-cyan underline">Create an account</Link></p>
      </div>
      <div>
        <div className="kicker mb-2">Demo accounts</div>
        <p className="mb-4 text-sm text-mute">One click to try each role. Password for all: <code className="rounded bg-white/10 px-1.5 font-mono">{DEMO_PASSWORD}</code></p>
        <div className="grid gap-2">
          {demo.map((u) => (
            <form key={u.handle} action={demoLoginAction}>
              <input type="hidden" name="handle" value={u.handle} />
              <input type="hidden" name="next" value={next} />
              <button className="panel flex w-full items-center gap-3 p-3 text-left hover:border-sakura/50">
                <Avatar name={u.name} hue={u.hue} size={34} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{u.name} <span className="font-normal text-mute">@{u.handle}</span></span>
                  <span className="block truncate text-xs text-mute">{u.is_admin ? "Trust & Safety admin" : u.is_creator ? `Creator · ${u.headline}` : "Fan · requester / backer"}</span>
                </span>
                <span className="text-xs text-sakura">Use →</span>
              </button>
            </form>
          ))}
        </div>
      </div>
    </div>
  );
}
