#!/usr/bin/env bash
# Download a source video into a motion library (480p or below, capped at 150s for long videos).
# usage: fetch.sh [--library DIR] [--audio-only] <slug> <url>
# Env: MOTION_LIBRARY (default: ./motion-library)
# Writes videos/<slug>.mp4 and info/<slug>.info.json.

set -euo pipefail

library="${MOTION_LIBRARY:-./motion-library}"
audio_only=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    -L|--library)
      library="$2"
      shift 2
      ;;
    --audio-only)
      audio_only=1
      shift
      ;;
    -h|--help)
      echo "usage: fetch.sh [--library DIR] [--audio-only] <slug> <url>"
      exit 0
      ;;
    --)
      shift
      break
      ;;
    -*)
      echo "unknown option: $1" >&2
      exit 2
      ;;
    *)
      break
      ;;
  esac
done

slug="${1:-}"
url="${2:-}"
if [[ -z "$slug" || -z "$url" ]]; then
  echo "usage: fetch.sh [--library DIR] [--audio-only] <slug> <url>" >&2
  exit 2
fi
if [[ "$slug" == *'/'* || "$slug" == *'..'* ]]; then
  echo "slug must be a single path segment" >&2
  exit 2
fi

mkdir -p "$library/videos" "$library/info" "$library/frames/$slug"
library="$(cd "$library" && pwd)"
out="$library/videos/$slug.mp4"
info_json="$library/info/$slug.info.json"

# Fast-path: if audio_only and info.json already has a direct HTTP stream URL, extract audio directly without yt-dlp
if [[ "$audio_only" -eq 1 && -s "$info_json" ]]; then
  wav_out="$library/frames/$slug/audio.wav"
  direct_url="$(python3 - "$info_json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
u = d.get("url")
if not u or not u.startswith("http"):
    fmts = [f for f in d.get("formats", []) if f.get("url", "").startswith("http") and "mp4" in (f.get("ext") or "")]
    fmts.sort(key=lambda f: f.get("height") or 9999)
    u = fmts[0]["url"] if fmts else ""
print(u)
PY
)"
  if [[ -n "$direct_url" ]]; then
    if ffmpeg -nostdin -v error -y -i "$direct_url" -vn -ac 1 -ar 22050 "$wav_out" 2>/dev/null && [[ -s "$wav_out" ]]; then
      echo "OK_AUDIO $slug -> $wav_out (cached info.json)"
      exit 0
    fi
  fi
fi

if [[ "$audio_only" -eq 0 && -s "$out" ]]; then
  echo "already exists: $out"
  exit 0
fi

if ! command -v yt-dlp >/dev/null; then
  echo "yt-dlp is not installed" >&2
  exit 1
fi

# Probe duration first only if needed; skip --download-sections on short clips (<150s) to avoid CDN range-seek stalls.
use_sections=0
dur_probe="$(yt-dlp --no-warnings --socket-timeout 10 --print duration "$url" 2>/dev/null | head -n 1 || true)"
if [[ "$dur_probe" =~ ^[0-9]+(\.[0-9]+)?$ ]]; then
  if python3 -c "import sys; sys.exit(0 if float('$dur_probe') > 155 else 1)" 2>/dev/null; then
    use_sections=1
  fi
fi

yt_opts=(
  --no-warnings
  --socket-timeout 15
  --retries 2
  -f "bv*[height<=480][ext=mp4]+ba[ext=m4a]/bv*[height<=480]+ba/b[height<=480]/b"
  --merge-output-format mp4
  -o "$library/videos/$slug.%(ext)s"
  --write-info-json
  --no-write-comments
  --output "infojson:$library/info/$slug"
)
if [[ "$use_sections" -eq 1 ]]; then
  yt_opts+=(--download-sections "*0-150")
fi
if command -v node >/dev/null; then
  yt_opts+=(--js-runtimes node)
fi

err="$library/info/$slug.err"
set +e
if command -v timeout >/dev/null; then
  timeout 180 yt-dlp -q "${yt_opts[@]}" "$url" 2>"$err"
  status=$?
else
  yt-dlp -q "${yt_opts[@]}" "$url" 2>"$err"
  status=$?
fi
set -e

if [[ ! -s "$out" ]]; then
  found="$(ls -1 "$library/videos/$slug".* 2>/dev/null | head -n 1 || true)"
  if [[ -n "${found:-}" && "$found" != "$out" ]]; then
    ffmpeg -nostdin -v error -y -i "$found" -c copy "$out" && rm -f "$found"
  fi
fi

if [[ -s "$out" ]]; then
  rm -f "$err"
  echo "OK $slug -> $out"
  exit 0
fi

echo "FAIL $slug $(tail -n 1 "$err" 2>/dev/null || echo "download failed, exit $status")" >&2
exit "${status:-1}"
