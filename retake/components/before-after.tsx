"use client";

import { useState } from "react";
import { SceneArt } from "./scene-art";

export function BeforeAfter({ hue, seed, beforeUrl, afterUrl, afterLabel = "Retake" }: { hue: number; seed: number; beforeUrl: string; afterUrl?: string | null; afterLabel?: string }) {
  const [pos, setPos] = useState(50);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <Clip label="Original" tone="before" url={beforeUrl} hue={hue} seed={seed} />
        {afterUrl ? <Clip label={afterLabel} tone="after" url={afterUrl} hue={hue} seed={seed} /> : <Pending />}
      </div>
      {afterUrl && (
        <div className="panel overflow-hidden p-3">
          <div className="kicker mb-2 flex justify-between">
            <span>Wipe compare</span>
            <span>drag ↔</span>
          </div>
          <div className="relative aspect-[16/6] overflow-hidden rounded-xl">
            <SceneArt hue={hue} seed={seed} variant="after" />
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
              <SceneArt hue={hue} seed={seed} variant="before" />
            </div>
            <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_white]" style={{ left: `${pos}%` }} />
            <span className="absolute left-3 top-3 rounded bg-black/60 px-2 py-0.5 font-mono text-[10px] uppercase">Before</span>
            <span className="absolute right-3 top-3 rounded bg-sakura px-2 py-0.5 font-mono text-[10px] uppercase">After</span>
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
      )}
    </div>
  );
}

function Clip({ label, tone, url, hue, seed }: { label: string; tone: "before" | "after"; url: string; hue: number; seed: number }) {
  return (
    <a href={url} target="_blank" rel="noreferrer noopener" className="group panel relative block overflow-hidden">
      <div className="relative aspect-video">
        <SceneArt hue={hue} seed={seed} variant={tone} />
        <div className="absolute inset-0 grid place-items-center">
          <span className={`grid h-14 w-14 place-items-center rounded-full backdrop-blur transition group-hover:scale-110 ${tone === "after" ? "bg-sakura/90" : "bg-white/20"}`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="white"><path d="M7 4v16l13-8z" /></svg>
          </span>
        </div>
        <span className={`absolute left-3 top-3 rounded px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest ${tone === "after" ? "bg-sakura text-white" : "bg-black/60 text-white/80"}`}>
          {label}
        </span>
      </div>
      <div className="truncate border-t border-line px-3 py-2 font-mono text-[11px] text-mute group-hover:text-paper">{url}</div>
    </a>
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
