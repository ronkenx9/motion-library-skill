#!/usr/bin/env bash
# First-time onboarding + environment/tool readiness check for the motion-library skill.
# usage: onboard.sh [--library DIR]

set -euo pipefail

library="${MOTION_LIBRARY:-./motion-library}"
if [[ "${1:-}" == "-L" || "${1:-}" == "--library" ]]; then
  library="${2:-$library}"
fi

echo "============================================================"
echo "  MOTION LIBRARY — ONBOARDING & TOOL READINESS CHECK"
echo "============================================================"
echo ""
echo "What this skill does:"
echo "  1. Grow a reference library from real brand/X motion videos (ingest.sh)"
echo "  2. Study frame math, pacing, transitions & SFX hits (extract.sh, analyze_sound, scan_sfx_refs.py)"
echo "  3. Stitch frame-accurate reference ripomatics before building (make_ripomatic.py)"
echo "  4. Turn references + remix operators into original films (Blender, HTML-to-PNG, beat-locked SFX)"
echo ""
echo "--- Checking Tools ---"

missing_core=0
check_cmd() {
  local name="$1" cmd="$2" install="$3" role="$4"
  if command -v "$cmd" >/dev/null 2>&1; then
    printf "  [OK]   %-14s (%s)\n" "$name" "$role"
  else
    printf "  [MISS] %-14s (%s)\n         -> Install: %s\n" "$name" "$role" "$install"
    if [[ "$role" == *"REQUIRED"* ]]; then
      missing_core=$((missing_core + 1))
    fi
  fi
}

check_cmd "ffmpeg"     "ffmpeg"     "brew install ffmpeg"                    "REQUIRED: framing, ripomatic, muxing, EBU R128"
check_cmd "ffprobe"    "ffprobe"    "brew install ffmpeg"                    "REQUIRED: duration, fps, resolution checks"
check_cmd "yt-dlp"     "yt-dlp"     "brew install yt-dlp"                    "REQUIRED: fetch YouTube/X references"
check_cmd "python3"    "python3"    "brew install python"                    "REQUIRED: scripts, index, audio analysis"
check_cmd "node"       "node"       "brew install node"                      "Recommended: yt-dlp JS runtime & gate-check"

# Check ffmpeg drawtext availability (informational)
if command -v ffmpeg >/dev/null 2>&1; then
  if ffmpeg -hide_banner -filters 2>/dev/null | grep -qE '[[:space:]]drawtext[[:space:]]'; then
    printf "  [OK]   %-14s (timestamp overlays enabled)\n" "drawtext"
  else
    printf "  [INFO] %-14s (omitted in Homebrew ffmpeg; extract.sh uses clean tile fallback)\n" "drawtext"
  fi
fi

# Check numpy availability (system -> venv -> Blender)
if python3 -c "import numpy" 2>/dev/null || \
   [[ -x "$HOME/.venvs/motion-library/bin/python" ]] && "$HOME/.venvs/motion-library/bin/python" -c "import numpy" 2>/dev/null || \
   ls /Applications/Blender.app/Contents/Resources/*/python/bin/python3.* >/dev/null 2>&1; then
  printf "  [OK]   %-14s (available for analyze_sound & scan_sfx_refs.py)\n" "numpy"
else
  printf "  [MISS] %-14s (needed for sound/SFX analysis)\n         -> Install: pip install numpy (or install uv: brew install uv)\n" "numpy"
fi

# Check Blender & Headless Chrome
if command -v blender >/dev/null 2>&1 || [[ -x "/Applications/Blender.app/Contents/MacOS/Blender" ]]; then
  printf "  [OK]   %-14s (3D hardware, glass, motion blur renders)\n" "Blender"
else
  printf "  [MISS] %-14s (recommended for 3D motion scenes)\n         -> Install: brew install --cask blender\n" "Blender"
fi

if command -v google-chrome >/dev/null 2>&1 || [[ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]]; then
  printf "  [OK]   %-14s (2x-4x HTML/WOFF2 UI & title plates)\n" "Chrome"
else
  printf "  [MISS] %-14s (recommended for crisp HTML-to-PNG UI plates)\n         -> Install: brew install --cask google-chrome\n" "Chrome"
fi

check_cmd "uv"         "uv"         "brew install uv"                        "Optional: fast ephemeral Python deps"
check_cmd "gemini-api" "gemini-api" "curl -fsSL https://raw.githubusercontent.com/google-gemini/gemini-api-cli/main/scripts/install.sh | bash" "Optional: AI VO, music beds, concept plates"

echo ""
echo "--- Library Status ($library) ---"
if [[ -d "$library" ]]; then
  bd_count=$(ls -1 "$library/breakdowns/"*.md 2>/dev/null | wc -l | tr -d ' ')
  sh_count=$(ls -1 "$library/sheets/"*.jpg 2>/dev/null | wc -l | tr -d ' ')
  echo "  Breakdowns: $bd_count  |  Contact sheets: $sh_count"
  if [[ -f "$library/techniques.tsv" ]]; then
    tech_count=$(( $(wc -l < "$library/techniques.tsv" | tr -d ' ') - 1 ))
    echo "  Indexed techniques: $tech_count ($library/techniques.tsv)"
  fi
else
  echo "  Library folder not created yet. Run ingest.sh to create it automatically."
fi

echo ""
echo "--- Quick-Start Workflow ---"
echo "  1. Add a reference:      scripts/ingest.sh -L \"$library\" <slug> <url>"
echo "  2. Rebuild/search index: python3 scripts/rebuild_index.py -L \"$library\" --query <keyword>"
echo "  3. Stitch ripomatic:     python3 scripts/make_ripomatic.py -L \"$library\" shots.txt ripomatic/ --audio bg.wav"
echo "  4. Study & build:        Read references/reference-to-film.md -> stills first -> render -> QA"
echo "============================================================"

if [[ "$missing_core" -gt 0 ]]; then
  exit 1
fi
