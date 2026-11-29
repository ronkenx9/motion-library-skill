#!/usr/bin/env bash
# One-command reference ingestion: fetch -> extract frames/stats -> analyze sound/SFX.
# usage: ingest.sh [--library DIR] [--keep-video] <slug> <url>
# Env: MOTION_LIBRARY (default: ./motion-library)

set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
library="${MOTION_LIBRARY:-./motion-library}"
keep_video=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    -L|--library)
      library="$2"
      shift 2
      ;;
    --keep-video)
      keep_video=1
      shift
      ;;
    -h|--help)
      echo "usage: ingest.sh [--library DIR] [--keep-video] <slug> <url>"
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
  echo "usage: ingest.sh [--library DIR] [--keep-video] <slug> <url>" >&2
  exit 2
fi

bash "$DIR/fetch.sh" --library "$library" "$slug" "$url"
bash "$DIR/extract.sh" --library "$library" "$slug"
"$DIR/analyze_sound" --library "$library" "$slug"

if [[ "$keep_video" -eq 0 && -f "$library/sheets/$slug.jpg" ]]; then
  rm -f "$library/videos/$slug.mp4"
  echo "CLEANED raw video (sheet preserved at $library/sheets/$slug.jpg)"
fi
echo "READY_FOR_BREAKDOWN: $library/sheets/$slug.jpg"
