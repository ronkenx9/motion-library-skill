import { getDb, one, run } from "./db";
import { hashPassword } from "./auth-hash";
import { acceptDelivery, createRequest, openDispute, placeBid, pledge, selectWinner, submitDelivery, toggleBidVote } from "./market";

export const DEMO_PASSWORD = "retake-demo";

let seeding: Promise<void> | null = null;

export function ensureSeeded(): Promise<void> {
  if (process.env.RETAKE_SEED === "off") return Promise.resolve();
  const has = one<{ c: number }>("SELECT COUNT(*) AS c FROM users")!.c > 0;
  if (has) return Promise.resolve();
  if (!seeding) seeding = seed().finally(() => (seeding = null));
  return seeding;
}

const day = 86400000;
const ago = (days: number, hours = 0) => new Date(Date.now() - days * day - hours * 3600000);
const ahead = (days: number) => new Date(Date.now() + days * day).toISOString().slice(0, 10);
const clip = (slug: string) => `https://example.com/clips/${slug}`;

type Person = { name: string; handle: string; hue: number; creator?: boolean; admin?: boolean; headline?: string; bio?: string; rating?: [number, number]; jobs?: number };

const people: Person[] = [
  { name: "Mika Arata", handle: "mika", hue: 330, headline: "Ep. 7 survivor" },
  { name: "Ren Okafor", handle: "ren", hue: 190 },
  { name: "Jules Moreau", handle: "jules", hue: 45 },
  { name: "Tomo Bello", handle: "tomo", hue: 140 },
  { name: "Ada Nwosu", handle: "ada", hue: 260 },
  { name: "Retake Trust & Safety", handle: "admin", hue: 0, admin: true },
  {
    name: "Aya Kurohane", handle: "kurohane", hue: 300, creator: true, rating: [95, 20], jobs: 21,
    headline: "Fight choreography · impact frames · smears",
    bio: "Ex-key animator. I block every exchange by hand and use the model only for in-betweens and cleanup, so the timing stays mine.",
  },
  {
    name: "Studio Hoshi", handle: "studiohoshi", hue: 205, creator: true, rating: [62, 14], jobs: 14,
    headline: "Two-person team · backgrounds + compositing",
    bio: "We repaint backgrounds and relight scenes so CG and 2D finally sit in the same world.",
  },
  {
    name: "Frame Bender", handle: "framebender", hue: 25, creator: true, rating: [27, 6], jobs: 6,
    headline: "Model sheets first, faces stay on-model",
    bio: "Character consistency obsessive. Every redo ships with a model sheet I locked before generating.",
  },
  {
    name: "Lumen Cuts", handle: "lumencuts", hue: 160, creator: true, rating: [9, 2], jobs: 2,
    headline: "Lighting, weather, atmosphere",
    bio: "Rain, dusk, lantern light. I make quiet scenes feel expensive.",
  },
  {
    name: "Nightdraft", handle: "nightdraft", hue: 280, creator: true, jobs: 0,
    headline: "New here · mecha and vehicles",
    bio: "Hard-surface animator moving into AI-assisted redos. Ask for a test frame.",
  },
];

async function seed() {
  const db = getDb();
  db.exec("BEGIN");
  const ids: Record<string, number> = {};
  try {
    const pw = hashPassword(DEMO_PASSWORD);
    for (const p of people) {
      ids[p.handle] = run(
        `INSERT INTO users (email, name, handle, password_hash, headline, bio, hue, is_creator, is_admin, rating_sum, rating_count, completed_jobs, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `${p.handle}@retake.demo`, p.name, p.handle, pw, p.headline ?? "", p.bio ?? "", p.hue, p.creator ? 1 : 0, p.admin ? 1 : 0,
        p.rating?.[0] ?? 0, p.rating?.[1] ?? 0, p.jobs ?? 0, ago(120).toISOString(),
      ).id;
    }
    const portfolio: [string, string, string, number][] = [
      ["kurohane", "Rooftop clash, rebuilt on ones", "Blade of the Ninth Tide", 320],
      ["kurohane", "Train-car knife fight, full rotation", "Neon Ronin 2099", 285],
      ["kurohane", "Final punch impact frames", "Kaiju Homeroom", 10],
      ["studiohoshi", "CG dragon repainted into the watercolor world", "Ashen Wings Academy", 200],
      ["studiohoshi", "Festival crowd that actually moves", "Moonlit Bakery Wars", 40],
      ["framebender", "Reunion scene, faces back on model", "Starfall Courier", 25],
      ["framebender", "Close-up crying shot redone", "The Last Lantern Keeper", 350],
      ["lumencuts", "Dusk walk home with real light falloff", "The Last Lantern Keeper", 165],
    ];
    for (const [h, title, anime, hue] of portfolio) {
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      run("INSERT INTO portfolio (creator_id, title, anime_title, before_url, after_url, hue, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ids[h], title, anime, clip(`${slug}-before`), clip(`${slug}-after`), hue, ago(40).toISOString());
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  const mk = (who: string, daysAgo: number, r: { headline: string; anime: string; episode: string; ts: string; problem: string; vision: string; goal: number; deadlineIn: number; refs?: string[]; hue: number }) => {
    const id = createRequest(ids[who], {
      headline: r.headline, animeTitle: r.anime, episode: r.episode, timestamp: r.ts,
      sourceUrl: clip(r.headline.toLowerCase().replace(/[^a-z0-9]+/g, "-")), problem: r.problem, vision: r.vision,
      goalCents: r.goal * 100, deadline: ahead(r.deadlineIn), references: r.refs ?? [],
    }, ago(daysAgo));
    run("UPDATE requests SET hue = ? WHERE id = ?", r.hue, id);
    return id;
  };
  const back = async (id: number, list: [string, number, number][]) => {
    for (const [who, dollars, daysAgo] of list) await pledge(ids[who], id, dollars * 100, ago(daysAgo, Math.random() * 10));
  };
  const bid = (id: number, who: string, dollars: number, days: number, pitch: string, frame?: string) =>
    placeBid(ids[who], id, { priceCents: dollars * 100, turnaroundDays: days, pitch, testFrameUrl: frame }, ago(1));

  const ronin = mk("mika", 6, {
    headline: "The rooftop duel is four drawings and a pan",
    anime: "Neon Ronin 2099", episode: "S1 · Ep 7", ts: "14:32 – 15:10", hue: 320,
    problem: "The season's climax: Kaito vs. the Ninth Blade on the rooftop. It's four held drawings, a speed-line background and a camera pan for 38 seconds. The sword clash happens off-screen.",
    vision: "A real exchange: at least six sword contacts with impact frames, smears on the swings, the rain reacting to the blades. Keep the original framing and the neon palette; don't redesign the characters.",
    goal: 900, deadlineIn: 24, refs: ["https://example.com/refs/rooftop-storyboard.png", "https://example.com/refs/kaito-model-sheet.jpg", "https://example.com/refs/sakuga-reference-reel"],
  });
  await back(ronin, [["ren", 120, 5], ["jules", 75, 4], ["tomo", 40, 2], ["ada", 200, 1], ["mika", 150, 6], ["ren", 50, 0]]);
  const r1 = bid(ronin, "kurohane", 820, 9, "I'll key all six contacts by hand (I've done this exact kind of rooftop duel twice, see my portfolio), then use Clean 4.5 only for in-betweens and the rain. You'll get an animatic on day 3 to sign off timing.", "https://example.com/frames/kurohane-rooftop-test.png");
  bid(ronin, "framebender", 600, 12, "My focus is keeping Kaito and the Ninth Blade on-model through every swing. I'll lock a model sheet first, then generate shot by shot.");
  const r3 = bid(ronin, "nightdraft", 380, 6, "New to the platform but fast. I'll do a test frame free before you pick me. Mostly mecha background, but sword work is where I want to grow.");
  toggleBidVote(ids.ren, r1); toggleBidVote(ids.ada, r1); toggleBidVote(ids.jules, r1); toggleBidVote(ids.tomo, r3);

  const dragon = mk("jules", 9, {
    headline: "CG dragon looks pasted onto a watercolor sky",
    anime: "Ashen Wings Academy", episode: "S2 · Ep 11", ts: "08:05 – 08:52", hue: 200,
    problem: "The dragon reveal is cel-shaded CG at 12fps on a painterly background. No shadows, no atmospheric perspective, and it slides instead of flying.",
    vision: "Make the dragon feel painted into the world: soft rim light from the sunset, wing beats with weight, the cloud layer parting around it.",
    goal: 650, deadlineIn: 30, refs: ["https://example.com/refs/ashen-wings-color-script.png"],
  });
  await back(dragon, [["mika", 100, 8], ["ren", 60, 5], ["tomo", 25, 3], ["ada", 90, 2], ["jules", 120, 9]]);
  bid(dragon, "studiohoshi", 560, 10, "This is exactly our lane. We'll repaint the dragon into the background's brush texture and relight with the sunset, then animate wing beats on twos with real weight.", "https://example.com/frames/hoshi-dragon-test.png");
  bid(dragon, "lumencuts", 480, 8, "I'll focus on light: rim light, cloud scattering and the shadow the dragon throws on the academy tower.");

  const bakery = mk("ada", 3, {
    headline: "The festival crowd is a frozen JPEG",
    anime: "Moonlit Bakery Wars", episode: "Ep 4", ts: "19:40 – 20:15", hue: 40,
    problem: "The night festival is the emotional peak, but every background character is a still image. Lanterns don't flicker, and the fireworks are stock overlays.",
    vision: "A living crowd (people turning, kids running), flickering lanterns and fireworks that light the leads' faces.",
    goal: 400, deadlineIn: 18,
  });
  await back(bakery, [["mika", 30, 2], ["jules", 45, 1], ["ada", 60, 3]]);
  bid(bakery, "studiohoshi", 390, 7, "Crowd simulation with hand-picked hero extras, lantern flicker and firework light on faces.");

  const kaiju = mk("tomo", 2, {
    headline: "Final punch has no impact frames",
    anime: "Kaiju Homeroom", episode: "Ep 12", ts: "21:02 – 21:09", hue: 10,
    problem: "Seven seconds that the whole season builds to, and the punch connects with a flat white flash.",
    vision: "Classic impact frames: inverted colors, a held smear, debris, a shockwave through the classroom windows.",
    goal: 250, deadlineIn: 12,
  });
  await back(kaiju, [["tomo", 40, 2], ["ren", 20, 1]]);

  const courier = mk("ren", 20, {
    headline: "Reunion scene faces drift off-model",
    anime: "Starfall Courier", episode: "Ep 9", ts: "17:20 – 18:05", hue: 25,
    problem: "Sora and Hikari's reunion: in half the shots their eyes change size and the jawline melts. Outsourced episode, obviously rushed.",
    vision: "Same shots, same acting, but faces on model in every frame. Keep the tears.",
    goal: 300, deadlineIn: 10,
  });
  await back(courier, [["ren", 120, 19], ["mika", 80, 18], ["ada", 60, 15], ["jules", 70, 14]]);
  const cWin = bid(courier, "framebender", 290, 7, "Faces are my whole thing. Model sheet locked first, then shot-by-shot generation with manual correction.");
  bid(courier, "kurohane", 330, 5, "Happy to take this one, though it's more acting than action.");
  selectWinner(ids.ren, courier, cWin);
  submitDelivery(ids.framebender, courier, clip("starfall-courier-reunion-redo"), "All 14 shots corrected. Model sheet attached in the folder.", ago(2));
  await acceptDelivery(ids.ren, courier, 5, "Every frame on model and the tears still land. Exactly what we asked for.", ago(1));

  const lantern = mk("jules", 15, {
    headline: "Dusk walk is lit like an office",
    anime: "The Last Lantern Keeper", episode: "Ep 3", ts: "05:10 – 06:00", hue: 165,
    problem: "Flat ambient light in the most atmospheric walk of the series. No falloff from the lantern, no dusk gradient.",
    vision: "Golden hour into blue hour over 50 seconds; the lantern becomes the only light by the end.",
    goal: 200, deadlineIn: 14,
  });
  await back(lantern, [["jules", 100, 14], ["tomo", 60, 12], ["ada", 50, 10]]);
  const lWin = bid(lantern, "lumencuts", 190, 6, "Light is the brief and it's what I do. Lantern falloff, sky gradient and wet-street reflections.");
  selectWinner(ids.jules, lantern, lWin);
  submitDelivery(ids.lumencuts, lantern, clip("last-lantern-keeper-dusk-redo"), "Delivered at 24fps, 1080p. The lantern takes over at 0:41.", ago(0, 5));

  const mecha = mk("mika", 11, {
    headline: "Mecha launch sequence reuses the same 3 cuts",
    anime: "Gearheart Saga", episode: "Ep 5", ts: "11:00 – 11:40", hue: 230,
    problem: "The launch sequence is the same three cuts looped twice, and the hangar is empty.",
    vision: "One continuous launch: crew scrambling, catapult rails sparking, the mecha's weight on the deck.",
    goal: 500, deadlineIn: 20,
  });
  await back(mecha, [["mika", 200, 10], ["tomo", 150, 9], ["ren", 150, 8]]);
  const mWin = bid(mecha, "nightdraft", 450, 10, "Hard-surface is my background. I'll build the hangar and the catapult launch with real mass.");
  selectWinner(ids.mika, mecha, mWin);

  const bad = mk("ada", 13, {
    headline: "Tournament arc ending feels rushed",
    anime: "Petal Blade Tournament", episode: "Ep 24", ts: "22:00 – 22:45", hue: 345,
    problem: "Final clash ends on a still frame and a narrator line.",
    vision: "Show the final exchange.",
    goal: 150, deadlineIn: 8,
  });
  await back(bad, [["ada", 80, 12], ["ren", 70, 11]]);
  const bWin = bid(bad, "kurohane", 150, 4, "Short and sharp: three contacts, one held impact frame, done in four days.");
  selectWinner(ids.ada, bad, bWin);
  submitDelivery(ids.kurohane, bad, clip("petal-blade-final-redo"), "First pass.", ago(2));
  openDispute(ids.ada, bad, "The delivered clip is 12 seconds long; the request covers 45 seconds.", ago(2));

  run("INSERT INTO reports (request_id, contact, reason, details) VALUES (?, ?, ?, ?)", kaiju, "legal@example.com", "copyright", "Demo report: rights holder asks to review this request.");
}
