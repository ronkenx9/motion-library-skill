#!/usr/bin/env python3
"""Rebuild CATALOG.md and techniques.tsv from breakdowns/*.md, and optionally query techniques.

usage:
  rebuild_index.py [--library DIR]
  rebuild_index.py [--library DIR] --query <keyword> [--use hook|feature|explainer|social proof|end card] [--category ...]
"""
from __future__ import annotations

import argparse
import glob
import os
import re
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("-L", "--library", default=os.environ.get("MOTION_LIBRARY", "./motion-library"))
    parser.add_argument("-q", "--query", default="", help="Filter techniques by keyword")
    parser.add_argument("-u", "--use", default="", help="Filter by use (hook, feature, explainer, social proof, end card)")
    parser.add_argument("-c", "--category", default="", help="Filter by category (sound, 3D, UI, kinetic type, etc.)")
    args = parser.parse_args()

    lib = Path(args.library).resolve()
    bd_dir = lib / "breakdowns"
    if not bd_dir.is_dir():
        raise SystemExit(f"missing breakdowns dir: {bd_dir}")

    rows = []
    catalog = []
    warnings = []

    for md_path in sorted(glob.glob(str(bd_dir / "*.md"))):
        slug = Path(md_path).stem
        txt = Path(md_path).read_text()
        title = txt.splitlines()[0].lstrip("# ").strip() if txt else slug
        src_m = re.search(r"\*\*Source:\*\*\s*(\S+)", txt)
        len_m = re.search(r"\*\*Length:\*\*\s*([^\n·]+)", txt)
        catalog.append((slug, title, src_m.group(1) if src_m else "", len_m.group(1).strip() if len_m else ""))

        if "## Sound" not in txt:
            warnings.append(f"{slug}: missing ## Sound section")
        if "## Techniques" not in txt:
            warnings.append(f"{slug}: missing ## Techniques table")
            continue

        sec = txt.split("## Techniques", 1)[1]
        for ln in sec.splitlines():
            ln = ln.strip()
            if not ln.startswith("|") or ln.startswith("|---") or "Category" in ln:
                continue
            cols = [c.strip() for c in ln.strip("|").split("|")]
            if len(cols) >= 5:
                cat, use, tech, ts, seen = cols[:5]
                rows.append((cat, tech, seen, use, slug, ts, use, ""))

    tsv_path = lib / "techniques.tsv"
    with open(tsv_path, "w") as f:
        f.write("category\tname\thow\tgood_for\tslug\ttimestamp\tuse\tprinciple\n")
        for r in rows:
            f.write("\t".join(r) + "\n")

    cat_path = lib / "CATALOG.md"
    with open(cat_path, "w") as f:
        f.write(f"# Motion Library Catalog ({len(catalog)} breakdowns, {len(rows)} indexed techniques)\n\n")
        f.write("| Slug | Title | Length | Source |\n|---|---|---|---|\n")
        for slug, title, src, length in catalog:
            f.write(f"| `{slug}` | {title} | {length} | {src} |\n")

    if args.query or args.use or args.category:
        q = args.query.lower()
        u = args.use.lower()
        c = args.category.lower()
        matches = [
            r for r in rows
            if (not q or q in " ".join(r).lower())
            and (not u or u in r[3].lower())
            and (not c or c in r[0].lower())
        ]
        print(f"MATCHES ({len(matches)}/{len(rows)}):")
        for cat, tech, seen, use, slug, ts, _, _ in matches:
            print(f"  [{cat} | {use}] {slug} ({ts}): {tech} — {seen}")
    else:
        print(f"CATALOG: {len(catalog)} breakdowns -> {cat_path}")
        print(f"INDEX:   {len(rows)} techniques -> {tsv_path}")
        for w in warnings:
            print(f"WARN:    {w}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
