import type { Metadata } from "next";
import { Dela_Gothic_One, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { logoutAction } from "@/lib/actions";
import { config } from "@/lib/config";
import { Avatar } from "@/components/ui";
import "./globals.css";

const dela = Dela_Gothic_One({ weight: "400", subsets: ["latin"], variable: "--font-dela" });
const grotesk = Space_Grotesk({ subsets: ["latin"], variable: "--font-grotesk" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono-jb" });

export const metadata: Metadata = {
  title: `${config.appName} · Crowdfund the scene they rushed`,
  description: "Fans crowdfund redos of badly animated anime scenes. Professional AI creators bid, the best one gets paid.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="en" className={`${dela.variable} ${grotesk.variable} ${mono.variable}`}>
      <body className="antialiased">
        <div className="relative z-10">
          <header className="sticky top-0 z-40 border-b border-line/70 bg-ink/80 backdrop-blur-xl">
            <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-5 md:gap-6">
              <Link href="/" className="group flex items-baseline gap-2">
                <span className="font-display text-xl tracking-tight">
                  RE<span className="text-sakura">TAKE</span>
                </span>
                <span className="hidden text-xs text-mute sm:inline">リテイク</span>
              </Link>
              <nav className="hidden items-center gap-5 text-sm font-semibold text-mute md:flex">
                <Link href="/requests" className="hover:text-paper">Explore</Link>
                <Link href="/creators" className="hover:text-paper">Creators</Link>
                <Link href="/#how" className="hover:text-paper">How it works</Link>
                {user?.is_admin ? <Link href="/admin" className="hover:text-paper">Trust & Safety</Link> : null}
              </nav>
              <div className="ml-auto flex items-center gap-3">
                <span className="hidden items-center gap-1.5 rounded-full border border-cyan/30 bg-cyan/5 px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-cyan lg:inline-flex">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan" />
                  {config.modelLabel} · {config.modelStage}
                </span>
                <Link href="/requests/new" className="btn btn-primary whitespace-nowrap !py-2">
                  <span className="sm:hidden">Request</span>
                  <span className="hidden sm:inline">Request a retake</span>
                </Link>
                {user ? (
                  <div className="flex items-center gap-2">
                    <Link href="/me" className="flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 text-sm hover:border-mute">
                      <Avatar name={user.name} hue={user.hue} size={28} />
                      <span className="hidden sm:inline">@{user.handle}</span>
                    </Link>
                    <form action={logoutAction}>
                      <button className="hidden text-xs text-mute hover:text-paper sm:block">Log out</button>
                    </form>
                  </div>
                ) : (
                  <Link href="/login" className="btn btn-ghost !py-2">Log in</Link>
                )}
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-7xl px-5 pb-24 pt-8">{children}</main>
          <footer className="border-t border-line/70">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-xs text-mute">
              <span>
                <span className="font-display text-paper">RETAKE</span> · MVP demo · payments are simulated (mock provider), no real money moves.
              </span>
              <span>We store links, never copies of source video. Rights holders: use “Report / takedown” on any request.</span>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
