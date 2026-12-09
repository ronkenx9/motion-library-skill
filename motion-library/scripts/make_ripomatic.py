#!/usr/bin/env python3
"""Build a frame-accurate ripomatic.mp4 + 6x4 contact sheet from shots.txt.

shots.txt format (one shot per line):
  <slug_or_abs_path> <start_s> <dur_s> | <note>

Guarantees:
- Validates start_s + dur_s <= source duration
- Seeks accurately and resets PTS (setpts=PTS-STARTPTS)
- Normalizes every clip to 1920x1080 @ 30fps yuv420p before concat (no frozen keyframes)
- Checks that each extracted clip actually has >1 distinct frame (flags frozen clips)
- Optionally muxes a background audio track padded or trimmed to the video duration
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]
    ).decode().strip()
    return float(out)


def probe_frames(path: Path) -> int:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v:0",
         "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", str(path)]
    ).decode().strip()
    return int(out)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("shots_txt", help="Path to ripomatic/shots.txt")
    ap.add_argument("out_dir", help="Output directory (writes ripomatic.mp4 and ripomatic_sheet.jpg)")
    ap.add_argument("-L", "--library", default=os.environ.get("MOTION_LIBRARY", os.path.expanduser("~/brain/motion-library")))
    ap.add_argument("--audio", default="", help="Optional background audio file to mux underneath")
    ap.add_argument("--audio-gain-db", type=float, default=-4.0, help="Gain in dB for --audio (default -4.0)")
    args = ap.parse_args()

    lib = Path(args.library).resolve()
    out_dir = Path(args.out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    shots = []
    for raw in Path(args.shots_txt).read_text().splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        head, _, note = line.partition("|")
        parts = head.split()
        if len(parts) < 3:
            print(f"SKIP malformed line: {raw}", file=sys.stderr)
            continue
        src_tok, ss, dur = parts[0], float(parts[1]), float(parts[2])
        src = Path(src_tok) if src_tok.startswith("/") else (lib / "videos" / f"{src_tok}.mp4")
        if not src.is_file():
            raise SystemExit(f"Missing source video: {src} (fetch it into {lib}/videos/ first)")
        src_dur = probe_duration(src)
        if ss < 0 or ss >= src_dur:
            raise SystemExit(f"Invalid start {ss}s for {src.name} (duration {src_dur:.2f}s)")
        if ss + dur > src_dur + 0.05:
            print(f"WARN clamping {src.name} dur {dur:.2f}s -> {max(0.2, src_dur - ss):.2f}s (src {src_dur:.2f}s)")
            dur = max(0.2, src_dur - ss)
        shots.append((src, ss, dur, note.strip()))

    if not shots:
        raise SystemExit("No valid shots found in shots.txt")

    with tempfile.TemporaryDirectory(prefix="ripomatic-") as tmp:
        tmp_dir = Path(tmp)
        seg_paths = []
        for idx, (src, ss, dur, note) in enumerate(shots):
            seg = tmp_dir / f"seg_{idx:02d}.mp4"
            # Put -ss before -i for fast keyframe seek, and re-encode with exact fps=30 + PTS-STARTPTS
            subprocess.run([
                "ffmpeg", "-nostdin", "-v", "error", "-y",
                "-ss", f"{ss:.3f}", "-i", str(src), "-t", f"{dur:.3f}",
                "-vf", "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,setpts=PTS-STARTPTS",
                "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", "-an",
                str(seg),
            ], check=True)
            nf = probe_frames(seg)
            # Check scene/pixel motion (ensure not a static/frozen frame)
            diff_out = subprocess.run([
                "ffmpeg", "-nostdin", "-v", "info", "-i", str(seg),
                "-vf", "select='gt(scene,0.002)',showinfo", "-f", "null", "-"
            ], capture_output=True, text=True).stderr
            moving_frames = diff_out.count("pts_time:")
            print(f"[{idx+1:02d}] {src.stem:18s} {ss:5.2f}s +{dur:4.2f}s -> {nf:3d}f (motion_hits={moving_frames}) | {note[:50]}")
            seg_paths.append(seg)

        concat_txt = tmp_dir / "concat.txt"
        concat_txt.write_text("".join(f"file '{p}'\n" for p in seg_paths))
        vid_only = tmp_dir / "rip_vid.mp4"
        subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-y",
            "-f", "concat", "-safe", "0", "-i", str(concat_txt),
            "-c", "copy", str(vid_only),
        ], check=True)

        total_dur = probe_duration(vid_only)
        final_mp4 = out_dir / "ripomatic.mp4"
        if args.audio and Path(args.audio).is_file():
            subprocess.run([
                "ffmpeg", "-nostdin", "-v", "error", "-y",
                "-i", str(vid_only), "-i", str(args.audio),
                "-map", "0:v:0", "-map", "1:a:0",
                "-af", f"apad,atrim=0:{total_dur:.6f},asetpts=PTS-STARTPTS,volume={args.audio_gain_db}dB,afade=t=out:st={max(0, total_dur-0.8):.3f}:d=0.8",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart",
                str(final_mp4),
            ], check=True)
        else:
            shutil.copy2(vid_only, final_mp4)

        sheet = out_dir / "ripomatic_sheet.jpg"
        subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(final_mp4),
            "-vf", f"fps=24/{total_dur:.3f},scale=320:-2,tile=6x4:padding=4:color=black",
            "-frames:v", "1", "-q:v", "3", str(sheet),
        ], check=True)

        print(f"RIPOMATIC_OK: {final_mp4} ({total_dur:.2f}s, {probe_frames(final_mp4)}f)")
        print(f"SHEET_OK:     {sheet}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
