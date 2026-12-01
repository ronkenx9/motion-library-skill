<p align="center">
  <img src="motion-library/brand/readme-banner.png" alt="Motion Library — Study great motion. Invent original moves." width="100%" />
</p>

# Motion Library Skill (`v3.0.0`)

**Site:** [motionlib.lol](https://motionlib.lol) · **Brand Spec:** [`motion-library/brand/BRAND.md`](motion-library/brand/BRAND.md)

An agent skill for Claude Code, OpenAI Codex, and Antigravity. It teaches an agent to study why great motion design works — frame math, pacing, transitions, and acoustic SFX timing — and invent original moves instead of copying references.

---

## First-Time Onboarding & Tool Check

Run `onboard.sh` first in any new environment. It explains the 4 workflows, inspects your library, checks every required/recommended tool (`ffmpeg`, `ffprobe`, `yt-dlp`, `python3`, `numpy`, `node`, `Blender`, `Google Chrome`, `uv`, `gemini-api`), and prints exact install commands for anything missing:

```bash
bash motion-library/scripts/onboard.sh --library ./my-library
```

## Install

```bash
git clone https://github.com/ronkenx9/motion-library-skill.git
cd motion-library-skill
```

Link `motion-library` into your agent's skill path:

```bash
# Claude Code (global)
mkdir -p ~/.claude/skills && ln -s "$PWD/motion-library" ~/.claude/skills/motion-library

# Codex / Antigravity (global)
mkdir -p ~/.agents/skills && ln -s "$PWD/motion-library" ~/.agents/skills/motion-library
```

---

## Core Workflows (`v3.0.0`)

### 1. One-Command Reference Ingestion (`ingest.sh`)
Fetch (480p max, capped at 150s), extract 24-frame contact sheets + scene cuts + EBU R128 loudness (macOS-safe even when Homebrew `ffmpeg` lacks `drawtext`), run acoustic SFX analysis, and clean up the raw MP4 automatically:

```bash
bash motion-library/scripts/ingest.sh --library ./my-library my-slug 'https://x.com/.../status/...'
```

### 2. Acoustic & SFX Breakdown (`analyze_sound`)
Auto-discovers `numpy` (venv → system Python → Blender Python → `uv`), uses `librosa` when present or falls back to pure-`numpy` STFT, and outputs `frames/<slug>/sound.json` with:
- Tempo (BPM), onset density, and cut-to-onset sync vs. chance
- Dynamic range (dB) and 3-band spectral balance (`bass` / `mid` / `high`)
- Quiet/silence pockets (`>= 0.35s`) and top 8 classified SFX hits (`bass-impact`, `crisp-click/tick`, `whoosh/swell`, `bright-chime/ping`, `mid-hit/pop`)

### 3. Frame-Accurate Ripomatics (`make_ripomatic.py`)
Cut and stitch reference windows in beat order **before** building anything. Validates source durations, seeks cleanly, normalizes every segment to `1920×1080 @ 30fps` with `setpts=PTS-STARTPTS` (eliminating frozen keyframes), verifies motion variance per cut, muxes optional background audio, and generates a `6×4` contact sheet:

```bash
python3 motion-library/scripts/make_ripomatic.py --library ./my-library ripomatic/shots.txt ripomatic/ --audio bg.wav
```

### 4. Rebuild & Query the Technique Index (`rebuild_index.py`)
```bash
python3 motion-library/scripts/rebuild_index.py --library ./my-library
python3 motion-library/scripts/rebuild_index.py --library ./my-library --category sound
python3 motion-library/scripts/rebuild_index.py --library ./my-library --use hook --query orbit
```

---

## What Is Inside

- `motion-library/SKILL.md` — full agent instructions (Grow → Possibilities → Brief → Reference-to-Film)
- `motion-library/brand/` — official twin-stars marks & lockups (Signal Red `#D2402A`, Orange `#F26B1D`, Ink `#111110`, Paper `#F4F2EE`, White `#FFFFFF`) + [`BRAND.md`](motion-library/brand/BRAND.md)
- `motion-library/references/` — `principles.md`, `technique-families.md`, `reference-to-film.md`, `sound-from-references.md`, `premium-sound.md`, `preflight-checklist.md`, `breakdown-template.md`
- `motion-library/scripts/` — `onboard.sh`, `ingest.sh`, `fetch.sh`, `extract.sh`, `analyze_sound`, `analyze_sound.py`, `make_ripomatic.py`, `rebuild_index.py`, `scan_sfx_refs.py`, `beat_grid.py`, `blender_xfx.py`, `gradient_wipe.py`
- `launch-storyboard/` — companion skill for product UI sourcing & 4–6 poster-grade launch frames ([`launch-storyboard/SKILL.md`](launch-storyboard/SKILL.md))

See [`CHANGELOG.md`](CHANGELOG.md) for full release history.

## Licence

MIT
