type Variant = "before" | "after" | "poster";

function rand(seed: number) {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/** Procedural scene art so the demo never shows real copyrighted stills. */
export function SceneArt({ hue, seed, variant = "poster", label, className = "" }: { hue: number; seed: number; variant?: Variant; label?: string; className?: string }) {
  const r = rand(seed + hue);
  const id = `g${seed}-${hue}-${variant}`;
  const sat = variant === "before" ? 18 : 85;
  const sky1 = `hsl(${hue} ${sat}% ${variant === "before" ? 30 : 22}%)`;
  const sky2 = `hsl(${(hue + 40) % 360} ${sat}% ${variant === "before" ? 45 : 55}%)`;
  const sun = `hsl(${(hue + 180) % 360} ${variant === "before" ? 10 : 95}% ${variant === "before" ? 65 : 70}%)`;
  const ridges = Array.from({ length: 3 }, (_, i) => {
    const y = 120 + i * 28;
    const pts = Array.from({ length: 9 }, (_, k) => `${k * 50},${y - r() * 40}`).join(" ");
    return { pts: `0,225 ${pts} 400,225`, l: 10 + i * 6 };
  });
  const lines = variant === "after" ? Array.from({ length: 26 }, (_, i) => ({ a: (i / 26) * Math.PI * 2 + r() * 0.1, w: 0.6 + r() * 1.6 })) : [];
  const figX = 140 + r() * 120;
  return (
    <svg viewBox="0 0 400 225" className={`block h-full w-full ${className}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={label ?? "Generated scene art"}>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky1} />
          <stop offset="1" stopColor={sky2} />
        </linearGradient>
        <pattern id={`${id}-dots`} width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1" fill="rgba(0,0,0,.25)" />
        </pattern>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" stopColor={sun} stopOpacity=".9" />
          <stop offset="1" stopColor={sun} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="225" fill={`url(#${id}-sky)`} />
      <circle cx={80 + r() * 240} cy={60 + r() * 30} r="90" fill={`url(#${id}-glow)`} />
      <circle cx={100 + r() * 200} cy={70} r={18 + r() * 14} fill={sun} opacity={variant === "before" ? 0.5 : 0.95} />
      {lines.map((l, i) => (
        <line key={i} x1={200} y1={112} x2={200 + Math.cos(l.a) * 400} y2={112 + Math.sin(l.a) * 400} stroke="white" strokeOpacity=".22" strokeWidth={l.w} />
      ))}
      {ridges.map((rg, i) => (
        <polygon key={i} points={rg.pts} fill={`hsl(${(hue + 260) % 360} ${variant === "before" ? 8 : 45}% ${rg.l}%)`} />
      ))}
      <g transform={`translate(${figX} ${variant === "after" ? 96 : 110}) ${variant === "after" ? "rotate(-12)" : ""}`}>
        <path d="M0 0 l10 -26 l10 26 l-4 46 l-12 0 z" fill="#0a0910" />
        <circle cx="10" cy="-34" r="10" fill="#0a0910" />
        <path d={variant === "after" ? "M14 -8 L78 -46" : "M16 -6 L40 30"} stroke={variant === "after" ? "#fff" : "#888"} strokeWidth={variant === "after" ? 3 : 2} strokeLinecap="round" />
        {variant === "after" && <path d="M18 -10 Q60 -60 96 -30" fill="none" stroke="white" strokeOpacity=".7" strokeWidth="8" strokeLinecap="round" />}
      </g>
      <rect width="400" height="225" fill={`url(#${id}-dots)`} opacity={variant === "before" ? 0.9 : 0.4} />
      {variant === "before" && <rect width="400" height="225" fill="black" opacity=".25" />}
    </svg>
  );
}
