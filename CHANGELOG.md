# Changelog

All notable changes to the **Motion Library Skill** (`motionlib.lol`) are documented in this file.

## [3.0.0] — 2026-12-01

### Added
- **First-Time Onboarding (`scripts/onboard.sh`):** Interactive onboarding summary + environment readiness check for `ffmpeg`, `ffprobe`, `yt-dlp`, `python3`, `numpy`, `node`, `Blender`, `Google Chrome`, `uv`, and `gemini-api` with exact install commands for missing tools.
- **Frame-Accurate Ripomatic Builder (`scripts/make_ripomatic.py`):** Validates `shots.txt` bounds, normalizes every segment to `1920×1080 @ 30fps` with `setpts=PTS-STARTPTS` (preventing frozen keyframes/repeated frames), checks per-cut motion variance, muxes background audio, and outputs `ripomatic.mp4` + `ripomatic_sheet.jpg`.
- **One-Command Ingestion (`scripts/ingest.sh`):** Chains `fetch.sh` → `extract.sh` → `analyze_sound` → automatic raw MP4 cleanup (`--keep-video` optional).
- **Index Builder & Query CLI (`scripts/rebuild_index.py`):** Rebuilds `CATALOG.md` and `techniques.tsv` from `breakdowns/*.md`, flags missing `## Sound` / `## Techniques` sections, and supports `--query`, `--use`, and `--category` search.
- **Brand Assets & Docs:** Added `motion-library/brand/readme-banner.png`, orange/black/white mark & lockup variants (`ml-mark-orange.*`, `ml-lockup-orange.*`, `ml-lockup-white.*`, `ml-mark-white.*`), and `motionlib.lol` references across docs.

### Changed
- **Zero-Venv Rich Sound & SFX Analyzer (`scripts/analyze_sound`, `scripts/analyze_sound.py`):** Auto-discovers `numpy` (venv → system → Blender Python → `uv`) with pure-`numpy` STFT fallback when `librosa` is absent, and outputs dynamic range (dB), 3-band spectral balance (`bass`/`mid`/`high`), quiet pockets (`>= 0.35s`), and top 8 classified SFX hits (`bass-impact`, `crisp-click/tick`, `whoosh/swell`, `bright-chime/ping`, `mid-hit/pop`).
- **macOS-Safe Frame Extraction (`scripts/extract.sh`):** Probes `ffmpeg -filters` for `drawtext` first and falls back cleanly to timestamp-free `tile=6x4` / `5x4` grids on Homebrew `ffmpeg` builds without `libfreetype`.
- **Resilient Fetching (`scripts/fetch.sh`):** Probes duration before passing `--download-sections` (avoiding X/Twitter CDN stalls on `<155s` clips), adds `--socket-timeout 15 --retries 2`, and adds `--audio-only` fast-path from cached `info.json`.

## [2.0.0] — 2026-11-28

### Added
- **Reference-to-Film Workflow (`references/reference-to-film.md`, `references/sound-from-references.md`):** End-to-end Blender + HTML-to-PNG + reference-matched SFX pipeline (`scan_sfx_refs.py`, `beat_grid.py`, `blender_xfx.py`, `gradient_wipe.py`).
- **Motion Library Brand Identity (`brand/BRAND.md`):** Twin-stars mark & lockup SVGs/PNGs in Signal Red (`#D2402A`), Ink (`#111110`), Paper (`#F4F2EE`), and White (`#FFFFFF`).
- **Companion Skill (`launch-storyboard/`):** Product UI sourcing (`UI-SOURCES.md`) and 4–6 poster-grade launch storyboard frames.

## [1.0.0] — 2026-11-17

### Added
- Initial release of `motion-library` with `SKILL.md`, 10 evidence-backed principles (`references/principles.md`), 45 technique families (`references/technique-families.md`), `premium-sound.md`, `preflight-checklist.md`, `breakdown-template.md`, `fetch.sh`, `extract.sh`, and `analyze_sound.py`.
