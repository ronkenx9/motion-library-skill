#!/usr/bin/env python3
"""Build the library index the Motion Library site reads live from GitHub.

Reads the skill's references (every film linked from references/*.md) plus a working
library's CATALOG.md, techniques.tsv and breakdowns/, and writes:

  library/films.json   one entry per film: brand, title, source link, moves, uses, tags
  library/stats.json   counts the site shows: films, breakdowns, families, principles, operators

usage: python3 scripts/build_index.py [--library DIR]      (default: $MOTION_LIBRARY or ./motion-library)
Run it from the skill folder after adding breakdowns, then commit library/ with the rest.
Only films with a public source link are listed; owner-supplied files without one are counted
as breakdowns but not shown.
"""
import argparse, csv, datetime, json, os, re, sys
from collections import OrderedDict

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(SKILL, "references")
LINK = re.compile(r"\[([^\]]+)\]\((https?://[^)]+)\)")
VIDEO = re.compile(r"https?://(www\.)?(youtube\.com/watch|youtu\.be/|(x|twitter)\.com/\w+/status/|vimeo\.com/\d|instagram\.com/(p|reel)/)")
YT = re.compile(r"(?:v=|youtu\.be/)([\w-]{11})")

def key_for(url):
    m = YT.search(url)
    if m: return m.group(1), f"https://www.youtube.com/watch?v={m.group(1)}", m.group(1)
    base = re.sub(r"[?&]t=\d+s?", "", url).split("?")[0].rstrip("/")
    return base, base, ""

def from_references(films):
    names = sorted(f for f in os.listdir(REF) if f.endswith(".md"))
    names = ["technique-families.md"] + [f for f in names if f != "technique-families.md"]
    for fn in names:
        use = fam = None
        for line in open(os.path.join(REF, fn), encoding="utf-8"):
            m = re.match(r"^## Use: (.+)", line)
            if m: use = m.group(1).strip()
            m = re.match(r"^### (.+)", line)
            if m: fam = re.sub(r"\s*\(.*\)$", "", m.group(1)).strip()
            for lm in LINK.finditer(line):
                label, url = lm.group(1), lm.group(2)
                if not VIDEO.match(url): continue  # only films, not tool or licence pages
                k, u, y = key_for(url)
                parts = re.split(r"\s+—\s+", label, maxsplit=1)
                brand, move = parts[0].strip(), (parts[1].strip() if len(parts) > 1 else "")
                f = films.setdefault(k, {"b": brand, "u": u, "y": y, "m": [], "s": [], "f": [], "src": "references"})
                if move and move not in f["m"] and len(f["m"]) < 4: f["m"].append(move)
                if fn == "technique-families.md":
                    if use and use not in f["s"]: f["s"].append(use)
                    if fam and fam not in f["f"]: f["f"].append(fam)

def from_catalog(films, lib):
    cat = os.path.join(lib, "CATALOG.md")
    tsv = os.path.join(lib, "techniques.tsv")
    if not os.path.exists(cat): return 0
    techs = {}
    if os.path.exists(tsv):
        for r in csv.DictReader(open(tsv, encoding="utf-8"), delimiter="\t"):
            techs.setdefault(r.get("slug", ""), []).append(r)
    n = 0
    for line in open(cat, encoding="utf-8"):
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 4 or not cells[0].startswith("`"): continue
        n += 1
        slug, title, src = cells[0].strip("`"), cells[1], cells[3]
        url = re.search(r"https?://\S+", src)
        if not url or not VIDEO.match(url.group(0)): continue  # owner-supplied file, no public link to show
        k, u, y = key_for(url.group(0))
        brand = re.split(r"\s+[—:-]\s+", title, maxsplit=1)[0].strip()
        rows = techs.get(slug, [])
        moves = [r["name"].strip() for r in rows if r.get("name")][:4]
        uses = []
        for r in rows:
            for x in re.split(r"[,/]", r.get("use", "")):
                x = x.strip()
                if x in ("hook", "feature", "explainer", "social proof", "end card") and x not in uses: uses.append(x)
        tags = []
        for r in rows:
            c = (r.get("category") or "").strip()
            if c and c not in tags: tags.append(c)
        f = films.get(k)
        if f:  # already linked from the references: add what the breakdown found
            for mv in moves:
                if mv not in f["m"] and len(f["m"]) < 4: f["m"].append(mv)
            for x in uses:
                if x not in f["s"]: f["s"].append(x)
            f["slug"] = slug
        else:
            films[k] = {"b": brand, "u": u, "y": y, "m": moves or [title], "s": uses, "f": tags, "src": "library", "slug": slug, "t": title}
    return n

def stats(films, catalog_breakdowns):
    tf = open(os.path.join(REF, "technique-families.md"), encoding="utf-8").read()
    pr = open(os.path.join(REF, "principles.md"), encoding="utf-8").read()
    base = re.search(r"from (\d+) big-brand motion breakdowns", pr)
    ops = re.search(r"## Remix operators.*?\n\|.*?\n\|[-| ]+\n((?:\|.*\n)+)", pr, re.S)
    return {
        "films": len(films),
        "breakdowns": (int(base.group(1)) if base else 0) + catalog_breakdowns,
        "families": len(re.findall(r"^### ", tf, re.M)),
        "principles": len(re.findall(r"^### \d+\. ", pr, re.M)),
        "operators": len(ops.group(1).strip().splitlines()) if ops else 0,
        "updated": datetime.date.today().isoformat(),
    }

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--library", default=os.environ.get("MOTION_LIBRARY", "./motion-library"))
    a = ap.parse_args()
    films = OrderedDict()
    from_references(films)
    n_cat = from_catalog(films, a.library)
    # newest library additions first, then the reference films in their file order
    ordered = [f for f in films.values() if f.get("src") == "library"] + [f for f in films.values() if f.get("src") != "library"]
    out = os.path.join(SKILL, "library")
    os.makedirs(out, exist_ok=True)
    json.dump(ordered, open(os.path.join(out, "films.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    st = stats(films, n_cat)
    json.dump(st, open(os.path.join(out, "stats.json"), "w", encoding="utf-8"), indent=1)
    print(json.dumps(st))

if __name__ == "__main__":
    sys.exit(main())
