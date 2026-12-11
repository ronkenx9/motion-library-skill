<a href="https://motionlib.lol"><img src="motion-library/brand/readme-banner.png" alt="Motion Library. Your agent studied the films. Now it invents the move." width="100%"></a>

<p align="center">
  <a href="https://motionlib.lol"><b>motionlib.lol</b></a>
  &nbsp;·&nbsp; <a href="https://motionlib.lol/library.html">Library</a>
  &nbsp;·&nbsp; <a href="https://motionlib.lol/uses.html">Ways to use it</a>
  &nbsp;·&nbsp; <a href="https://motionlib.lol/docs.html">Docs</a>
  &nbsp;·&nbsp; <a href="CHANGELOG.md">Changelog</a>
  &nbsp;·&nbsp; <a href="https://x.com/kenn_ronin">@kenn_ronin</a>
</p>

<p align="center"><code>v3.0.0</code> &nbsp; <code>MIT</code> &nbsp; <code>Claude Code</code> &nbsp; <code>Codex</code></p>

Most AI motion looks generated because the model is guessing. Motion Library gives your agent something to study instead: real brand films, broken down frame by frame, with every move named, measured and tagged by the job it does. Then it remixes those moves into something no reference made, for your brief.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/stats-dark.png">
  <img src=".github/readme/stats-light.png" alt="69 brand films broken down, 45 technique families, 10 measured principles, 8 remix operators" width="100%">
</picture>

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/readme/workflow-dark.png">
  <img src=".github/readme/workflow-light.png" alt="Four steps: grow the library, study, ripomatic, original film" width="100%">
</picture>

Striped frames are the past. The solid frame is where you are. That's the whole brand, and it's how the skill thinks: study what came before, then make the one new thing.

## Install

```bash
git clone https://github.com/ronkenx9/motion-library-skill.git
cd motion-library-skill
```

Link the skill into your agent:

```bash
# Claude Code
mkdir -p ~/.claude/skills && ln -s "$PWD/motion-library" ~/.claude/skills/motion-library

# Codex
mkdir -p ~/.agents/skills && ln -s "$PWD/motion-library" ~/.agents/skills/motion-library
```

Then run the onboarding check once. It explains the four workflows and tells you exactly what to install if a tool is missing (`ffmpeg`, `yt-dlp`, `python3`, `numpy`, `node`, Blender, Chrome):

```bash
bash motion-library/scripts/onboard.sh --library ./my-library
```

Now give your agent a brief. *"Board a 30 second launch film for my app, hook to end card."*

## Made with it

<a href="https://motionlib.lol/#films">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/films-dark.png">
    <img src=".github/readme/films-light.png" alt="Four films made with Motion Library: Logo review, The new X web, Hercules, Dusk Bot vs Grok Bot" width="100%">
  </picture>
</a>

Watch them on [motionlib.lol](https://motionlib.lol/#films).

## The workflows

| | Step | Command |
|---|---|---|
| 01 | **Grow the library.** Fetch a film, pull frames, cuts, loudness and sound hits, then clean up the video. | `bash motion-library/scripts/ingest.sh --library ./my-library <slug> '<url>'` |
| 02 | **Study the sound.** Tempo, cut-to-beat sync against chance, dynamic range, quiet pockets and the top sound hits, by kind. | `motion-library/scripts/analyze_sound` (runs inside `ingest.sh`) |
| 03 | **Ripomatic.** Stitch the reference moments into beat order, frame accurate, before you build anything. | `python3 motion-library/scripts/make_ripomatic.py --library ./my-library shots.txt out/` |
| 04 | **Find a move.** Rebuild the technique index and search it by use, category or word. | `python3 motion-library/scripts/rebuild_index.py --library ./my-library --use hook --query orbit` |

<details>
<summary><b>What each script does in detail</b></summary>

- **`ingest.sh`** runs `fetch.sh` → `extract.sh` → `analyze_sound`, then deletes the raw MP4 (`--keep-video` keeps it). Fetches cap at 480p and 150 s.
- **[Saved videos](motion-library/SKILL.md#a-grow-the-library)** keeps playable local originals outside git. Add an authorized file with a title, technique tags and provenance, then list or retrieve it without fetching anything.
- **`extract.sh`** makes 24-frame contact sheets, scene cuts and EBU R128 loudness. Works on Homebrew `ffmpeg` builds without `drawtext`.
- **`analyze_sound`** finds `numpy` on its own (venv, system Python, Blender's Python or `uv`), uses `librosa` when it's there and plain `numpy` when it isn't, and writes `frames/<slug>/sound.json`.
- **`make_ripomatic.py`** checks every source duration, resets timestamps so no clip freezes, normalises to 1920×1080 at 30 fps, checks each cut actually moves, adds optional music and builds a 6×4 contact sheet.
- **`rebuild_index.py`** rebuilds `CATALOG.md` and `techniques.tsv` from your breakdowns and flags any missing `## Sound` or `## Techniques` section.
- **`scan_sfx_refs.py`, `beat_grid.py`, `blender_xfx.py`, `gradient_wipe.py`** are the film-building helpers: sound hits paired with their frames, beat grids, Blender text sweeps and retimes, and gradient wipes.
- **`build_index.py`** writes `library/films.json` and `library/stats.json`. The site reads them live from this repo, so push after you add breakdowns.

</details>

## What's inside

| Path | What it is |
|---|---|
| [`motion-library/SKILL.md`](motion-library/SKILL.md) | The agent's instructions: grow, study, brief, reference to film |
| [`motion-library/references/`](motion-library/references) | 10 principles, 45 technique families, premium sound, the preflight checklist, the breakdown template |
| [`motion-library/scripts/`](motion-library/scripts) | Fetch, frame, measure, ripomatic, index |
| [`motion-library/library/`](motion-library/library) | The public film index the site reads |
| [`motion-library/brand/`](motion-library/brand) | Twin-stars marks, lockups and [`BRAND.md`](motion-library/brand/BRAND.md) |
| [`launch-storyboard/`](launch-storyboard/SKILL.md) | Companion skill: find a product's real UI online, then board 4–6 launch frames |

## Add a film

Know a brand film worth studying? [Add it on the site](https://motionlib.lol/library.html#submit), or open a pull request with a breakdown that follows [`breakdown-template.md`](motion-library/references/breakdown-template.md). Official brand uploads only. The skill learns why a move works. It never copies the shot.

## Licence

MIT. Use it, fork it, ship films with it.

<br>

<p align="center">
  <a href="https://motionlib.lol"><img src="motion-library/brand/ml-mark-red.png" alt="Motion Library" width="56"></a>
</p>
