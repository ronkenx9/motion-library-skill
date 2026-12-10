#!/usr/bin/env python3
"""Keep complete, local copies of authorized videos alongside a working library."""

import argparse
import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path


def slug(value):
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", value):
        raise argparse.ArgumentTypeError("use lowercase letters, digits and hyphens")
    return value


def label(value):
    value = value.strip()
    if not value or not value.isprintable():
        raise argparse.ArgumentTypeError("expected non-empty, single-line text")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--library", type=Path, default=os.environ.get("MOTION_LIBRARY")
                        or Path.home() / ".local/share/motion-library")
    commands = parser.add_subparsers(dest="command", required=True)
    add = commands.add_parser("add", help="save a new clip without changing its source")
    add.add_argument("id", type=slug)
    add.add_argument("file", type=Path)
    add.add_argument("--title", type=label, required=True)
    add.add_argument("--tag", type=label, action="append", required=True)
    add.add_argument("--source", type=label, required=True, help="credit and permission or origin")
    listing = commands.add_parser("list", help="browse titles, tags and provenance")
    listing.add_argument("--tag", type=label)
    commands.add_parser("get", help="print the absolute path to a saved video").add_argument("id", type=slug)
    args = parser.parse_args()
    archive = args.library.expanduser().resolve() / "saved-videos"
    try:
        if args.command == "list":
            for path in sorted(archive.glob("*/record.json")):
                if path.parent.name.startswith("."):
                    continue
                entry = json.loads(path.read_text(encoding="utf-8"))
                if not args.tag or args.tag.casefold() in [t.casefold() for t in entry["tags"]]:
                    print(path.parent.name, entry["title"], ", ".join(entry["tags"]), entry["source"], sep="\t")
            return
        dest = archive / args.id
        if args.command == "get":
            entry = json.loads((dest / "record.json").read_text(encoding="utf-8"))
            video = dest / entry["file"]
            if not video.is_file():
                raise ValueError(f"missing saved video: {video}")
            print(video)
            return
        if dest.exists():
            raise ValueError(f"ID already exists: {args.id}")
        if not args.file.is_file() or args.file.suffix.lower() not in {".mp4", ".m4v", ".mov", ".webm", ".mkv"}:
            raise ValueError("expected a local MP4, M4V, MOV, WebM or MKV file")
        archive.mkdir(mode=0o700, parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=archive, prefix=".add-") as tmp:
            stage = Path(tmp) / "clip"
            stage.mkdir(mode=0o700)
            video = stage / ("video" + args.file.suffix.lower())
            shutil.copyfile(args.file, video)
            probe = subprocess.check_output([
                "ffprobe", "-v", "error", "-protocol_whitelist", "file",
                "-format_whitelist", "mov,matroska,webm", "-select_streams", "V:0",
                "-show_entries", "stream=width,height", "-of", "csv=p=0", str(video),
            ], text=True)
            if not probe.strip():
                raise ValueError("no video stream found")
            entry = dict(title=args.title, tags=list(dict.fromkeys(args.tag)), source=args.source, file=video.name)
            (stage / "record.json").write_text(json.dumps(entry, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            stage.rename(dest)
        print(dest / video.name)
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"saved videos: {exc}\n")


if __name__ == "__main__":
    main()
