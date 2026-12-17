"use client";

import { useRef, useState } from "react";
import { SceneArt } from "./scene-art";

type Media = { kind: "video"; src: string } | { kind: "youtube"; src: string } | null;

export function mediaFor(url: string): Media {
  try {
    const u = new URL(url);
    if (/\.(mp4|webm|mov|m4v)$/i.test(u.pathname)) return { kind: "video", src: url };
    const host = u.hostname.replace(/^www\./, "");
    const id = host === "youtu.be" ? u.pathname.slice(1) : host.endsWith("youtube.com") ? u.searchParams.get("v") : null;
    if (id && /^[\w-]{6,}$/.test(id)) return { kind: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}` };
  } catch {}
  return null;
}

export function BeforeAfter({ hue, seed, beforeUrl, afterUrl, afterLabel = "Retake" }: { hue: number; seed: number; beforeUrl: string; afterUrl?: string | null; afterLabel?: string }) {
  const before = mediaFor(beforeUrl);
  const after = afterUrl ? mediaFor(afterUrl) : null;
  const realWipe = before?.kind === "video" && after?.kind === "video";
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <Clip label="Original" tone="before" url={beforeUrl} media={before} hue={hue} seed={seed} />
        {afterUrl ? <Clip label={afterLabel} tone="after" url={afterUrl} media={after} hue={hue} seed={seed} /> : <Pending />}
      </div>
      {afterUrl && (realWipe ? <VideoWipe before={before.src} after={after.src} /> : <ArtWipe hue={hue} seed={seed} />)}
    </div>
  );
}

function WipeFrame({ title, note, pos, setPos, children }: { title: string; note: string; pos: number; setPos: (n: number) => void; children: React.ReactNode }) {
  return (
    <div className="panel overflow-hidden p-3">
      <div className="kicker mb-2 flex justify-between gap-4">
        <span>{title}</span>
        <span className="normal-case tracking-normal">{note}</span>
      </div>
      <div className="relative aspect-[16/6] overflow-hidden rounded-xl">
        {children}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_white]" style={{ left: `${pos}%` }} />
        <span className="pointer-events-none absolute left-3 top-3 rounded bg-black/60 px-2 py-0.5 font-mono text-[10px] uppercase">Before</span>
        <span className="pointer-events-none absolute right-3 top-3 rounded bg-sakura px-2 py-0.5 font-mono text-[10px] uppercase">After</span>
        <input
          aria-label="Compare before and after"
          type="range"
          min={0}
          max={100}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
    </div>
  );
}

function ArtWipe({ hue, seed }: { hue: number; seed: number }) {
  const [pos, setPos] = useState(50);
  return (
    <WipeFrame title="Wipe compare · illustrative art" note="These links can't be embedded; open them above to watch." pos={pos} setPos={setPos}>
      <SceneArt hue={hue} seed={seed} variant="after" />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <SceneArt hue={hue} seed={seed} variant="before" />
      </div>
    </WipeFrame>
  );
}

function VideoWipe({ before, after }: { before: string; after: string }) {
  const [pos, setPos] = useState(50);
  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const toggle = () => {
    const [x, y] = [a.current, b.current];
    if (!x || !y) return;
    if (x.paused) {
      y.currentTime = x.currentTime;
      void x.play();
      void y.play();
    } else {
      x.pause();
      y.pause();
    }
  };
  return (
    <div>
      <WipeFrame title="Wipe compare" note="drag ↔" pos={pos} setPos={setPos}>
        <video ref={b} src={after} muted playsInline loop className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
          <video ref={a} src={before} muted playsInline loop className="h-full w-full object-cover" />
        </div>
      </WipeFrame>
      <button type="button" onClick={toggle} className="btn btn-ghost mt-2 !py-1.5 text-xs">Play / pause both</button>
    </div>
  );
}

function Clip({ label, tone, url, media, hue, seed }: { label: string; tone: "before" | "after"; url: string; media: Media; hue: number; seed: number }) {
  const tag = (
    <span className={`absolute left-3 top-3 z-10 rounded px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest ${tone === "after" ? "bg-sakura text-white" : "bg-black/60 text-white/80"}`}>
      {label}
    </span>
  );
  return (
    <div className="panel relative overflow-hidden">
      <div className="relative aspect-video bg-black">
        {media?.kind === "video" ? (
          <video src={media.src} controls playsInline preload="metadata" className="h-full w-full object-contain" />
        ) : media?.kind === "youtube" ? (
          <iframe src={media.src} title={label} allow="encrypted-media; picture-in-picture" allowFullScreen className="h-full w-full" />
        ) : (
          <a href={url} target="_blank" rel="noreferrer noopener" className="group block h-full">
            <SceneArt hue={hue} seed={seed} variant={tone} />
            <span className="absolute inset-0 grid place-items-center">
              <span className={`grid h-14 w-14 place-items-center rounded-full backdrop-blur transition group-hover:scale-110 ${tone === "after" ? "bg-sakura/90" : "bg-white/20"}`}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="white"><path d="M7 4v16l13-8z" /></svg>
              </span>
            </span>
            <span className="absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white/70">Illustrative art · opens link ↗</span>
          </a>
        )}
        {tag}
      </div>
      <a href={url} target="_blank" rel="noreferrer noopener" className="block truncate border-t border-line px-3 py-2 font-mono text-[11px] text-mute hover:text-paper">{url}</a>
    </div>
  );
}

function Pending() {
  return (
    <div className="panel grid aspect-video place-items-center border-dashed text-center">
      <div>
        <div className="font-display text-3xl text-white/20">？</div>
        <div className="kicker mt-2">Retake not delivered yet</div>
      </div>
    </div>
  );
}
