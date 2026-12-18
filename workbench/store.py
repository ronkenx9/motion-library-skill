"""Local catalogue; filesystem keys are generated IDs, never input filenames."""
import csv
import hashlib
import io
import json
import os
import re
import shutil
import sqlite3
import tempfile
import threading
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

from .ranking import rank


def today():
    return datetime.now(timezone.utc).date()


def text(value, label, limit, required=True):
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()) or "\0" in value:
        raise ValueError(f"Invalid {label} (maximum {limit} characters).")
    return value.strip()


def day(value):
    try:
        d = date.fromisoformat(value)
        if d.isoformat() == value and d <= today():
            return d
    except (ValueError, TypeError):
        pass
    raise ValueError("Use a real YYYY-MM-DD date, not in the future.")


def credit(platform, url):
    if not url:
        return ""
    parts = urlsplit(text(url, "source URL", 1800))
    domain, pattern = {
        "Instagram": ("instagram.com", r"/(?:p|reel|tv)/[A-Za-z0-9_-]+"),
        "TikTok": ("tiktok.com", r"/(?:@[\w.-]+/video|share/video)/\d+"),
    }[platform]
    path = parts.path.rstrip("/")
    if (parts.scheme != "https" or parts.netloc.lower() not in (domain, "www."+domain)
            or not re.fullmatch(pattern, path, re.ASCII)):
        raise ValueError(f"Use a full https://www.{domain} post permalink. Short links are not fetched.")
    return f"https://www.{domain}{path}"


SCHEMA = """
CREATE TABLE IF NOT EXISTS videos (
 id TEXT PRIMARY KEY, title TEXT NOT NULL, platform TEXT NOT NULL, account TEXT NOT NULL,
 published TEXT NOT NULL, url TEXT NOT NULL, rights TEXT NOT NULL, expires TEXT NOT NULL,
 synthetic INTEGER NOT NULL DEFAULT 0, digest TEXT UNIQUE, external_id TEXT,
 status TEXT NOT NULL, error TEXT NOT NULL DEFAULT '', transcript TEXT NOT NULL,
 analysis TEXT NOT NULL DEFAULT '{}', reviewed INTEGER NOT NULL DEFAULT 0,
 hypothesis TEXT NOT NULL DEFAULT '', next_test TEXT NOT NULL DEFAULT '',
 UNIQUE(platform,external_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS credit ON videos(url) WHERE url != '';
CREATE TABLE IF NOT EXISTS snapshots (
 seq INTEGER PRIMARY KEY, video_id TEXT NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
 observed TEXT NOT NULL, source TEXT NOT NULL, views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER,
 UNIQUE(video_id,observed,source)
);
CREATE INDEX IF NOT EXISTS latest ON snapshots(video_id,observed DESC,seq DESC);
"""


class Store:
    def __init__(self, root):
        self.root = Path(root).expanduser().resolve()
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.lock = threading.RLock()
        with self.db() as db:
            db.executescript(SCHEMA)

    @contextmanager
    def db(self):
        db = sqlite3.connect(self.root/"index.sqlite3", timeout=15)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("PRAGMA secure_delete=ON")
            with db:
                yield db
        finally:
            db.close()

    def ingest(self, data, stream=None, *, synthetic=False, external_id=None):
        platform = data.get("platform")
        if platform not in ("Instagram", "TikTok"):
            raise ValueError("Choose Instagram or TikTok.")
        title = text(data.get("title"), "title", 240)
        account = text(data.get("account"), "account", 128)
        rights = text(data.get("rights"), "rights or permission basis", 1000)
        transcript = data.get("transcript", "")
        text(transcript, "supplied transcript", 24000, False)
        published = day(data.get("published")).isoformat()
        url = credit(platform, data.get("url", ""))
        if not url and stream is None and not external_id:
            raise ValueError("Attach an authorized MP4 or enter a platform post permalink.")
        try:
            retention = int(data.get("retention", 30))
        except (ValueError, TypeError):
            retention = 0
        if not 1 <= retention <= 365:
            raise ValueError("Retention must be 1–365 days.")
        expires = (today()+timedelta(days=retention)).isoformat()
        tmp = digest = None
        dest = None
        try:
            if stream is not None:
                with tempfile.NamedTemporaryFile(dir=self.root, prefix=".upload-", delete=False) as f:
                    tmp = Path(f.name)
                    size = 0
                    h = hashlib.sha256()
                    while chunk := stream.read(256*1024):
                        size += len(chunk)
                        if size > 64*1024*1024:
                            raise ValueError("Media exceeds 64 MiB.")
                        h.update(chunk)
                        f.write(chunk)
                    if size < 12:
                        raise ValueError("Empty or incomplete MP4.")
                    digest = h.hexdigest()
            with self.lock, self.db() as db:
                db.execute("BEGIN IMMEDIATE")
                matched = db.execute("""SELECT * FROM videos WHERE digest=? OR (url=? AND url!='')
                         OR (platform=? AND external_id=?)""",(digest,url,platform,external_id)).fetchall()
                if len(matched)>1:
                    raise ValueError("Media and permalink identify two different records.")
                if matched:
                    existing = matched[0]
                    if bool(existing["synthetic"]) != bool(synthetic):
                        raise ValueError("An existing record matches, but its synthetic/owner provenance differs.")
                    if digest and existing["digest"] and existing["digest"] != digest:
                        raise ValueError("This post already has different media; check the source.")
                    if existing["platform"] != platform or (url and existing["url"] and existing["url"] != url):
                        raise ValueError("Duplicate file with conflicting post attribution.")
                    if digest and existing["digest"] and existing["account"].casefold()!=account.casefold():
                        raise ValueError("This file is already attributed to a different account.")
                    vid = existing["id"]
                    if external_id:
                        db.execute("UPDATE videos SET external_id=? WHERE id=?", (external_id,vid))
                    if url and not existing["url"]:
                        db.execute("UPDATE videos SET url=? WHERE id=?", (url,vid))
                    if not digest or existing["digest"]:
                        return vid
                    db.execute("""UPDATE videos SET digest=?,status='queued',rights=?,transcript=?,reviewed=0
                                  WHERE id=?""",(digest,rights,transcript,vid))
                else:
                    vid = uuid.uuid4().hex
                    db.execute("""INSERT INTO videos(id,title,platform,account,published,url,rights,expires,
                       synthetic,digest,external_id,status,transcript) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                       (vid,title,platform,account,published,url,rights,expires,int(synthetic),digest,external_id,
                        "queued" if digest else "metadata",transcript))
                if tmp:
                    folder = self.root/vid
                    folder.mkdir(mode=0o700, exist_ok=True)
                    dest = folder/"source.mp4"
                    os.replace(tmp,dest)
                return vid
        except Exception:
            if dest:
                dest.unlink(missing_ok=True)
            raise
        finally:
            if tmp:
                tmp.unlink(missing_ok=True)

    def process_one(self):
        from .media import analyze
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM videos WHERE status='queued' ORDER BY rowid LIMIT 1").fetchone()
            if not row:
                return False
            db.execute("UPDATE videos SET status='processing' WHERE id=?", (row["id"],))
        folder = self.root/row["id"]
        try:
            result = analyze(folder/"source.mp4", folder/"frames", row["transcript"])
            for i, shot in enumerate(result["shots"]):
                shot["role"] = "hook" if i == 0 else "body" if i < len(result["shots"])-1 else "unassigned"
                if row["synthetic"] and (row["external_id"] or "").startswith("demo-"):
                    author_notes = ["An object and its name appear together on a color field.",
                                    "Three instances of the object appear in a component array.",
                                    "A figure label and enlarged object close the study. No explicit call to action."]
                    if i < len(author_notes):
                        shot["note"] = "Fixture author's outline: " + author_notes[i]
            with self.db() as db:
                db.execute("UPDATE videos SET status='ready',analysis=? WHERE id=?",
                           (json.dumps(result),row["id"]))
        except Exception as e:
            message = str(e)[:320] if isinstance(e, ValueError) else "Local analyzer failed. Check FFmpeg, permissions and disk space."
            with self.db() as db:
                db.execute("UPDATE videos SET status='failed',error=? WHERE id=?", (message,row["id"]))
        finally:
            with self.lock, self.db() as db:
                if not db.execute("SELECT 1 FROM videos WHERE id=?",(row["id"],)).fetchone():
                    shutil.rmtree(folder,ignore_errors=True)
        return True

    def delete(self, vid):
        if not re.fullmatch("[0-9a-f]{32}",vid):
            raise KeyError(vid)
        with self.lock, self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            if not db.execute("DELETE FROM videos WHERE id=?", (vid,)).rowcount:
                raise KeyError(vid)
            if (self.root/vid).exists():
                shutil.rmtree(self.root/vid)

    def maintain(self, restart=False):
        with self.lock, self.db() as db:
            if restart:
                db.execute("UPDATE videos SET status='queued' WHERE status='processing'")
                for path in self.root.glob(".upload-*"):
                    path.unlink(missing_ok=True)
            expired = list(db.execute("SELECT id FROM videos WHERE expires<=?", (today().isoformat(),)))
        for row in expired:
            try:
                self.delete(row["id"])
            except KeyError:
                pass

    def snapshots(self, rows, source):
        with self.db() as db:
            for r in rows:
                v = db.execute("SELECT published,synthetic FROM videos WHERE id=?", (r.get("id"),)).fetchone()
                if not v:
                    raise ValueError("Unknown video ID in snapshot.")
                observed = day(r.get("observed")).isoformat()
                if observed < v["published"]:
                    raise ValueError("Observation predates publication.")
                counts = []
                for k in ("views","likes","comments","shares"):
                    val = r.get(k)
                    if val is None or val == "":
                        counts.append(None)
                    elif not re.fullmatch(r"\d{1,15}",str(val),re.ASCII):
                        raise ValueError(f"{k} must be a nonnegative integer or blank.")
                    else:
                        counts.append(int(val))
                if all(x is None for x in counts):
                    raise ValueError("Snapshot has no measured counters.")
                label = "Synthetic fixture" if v["synthetic"] else source
                prev = db.execute("SELECT views,likes,comments,shares FROM snapshots WHERE video_id=? AND observed=? AND source=?",
                                  (r["id"],observed,label)).fetchone()
                if prev and tuple(prev) != tuple(counts):
                    raise ValueError("A different snapshot already exists for that source and date.")
                db.execute("INSERT OR IGNORE INTO snapshots(video_id,observed,source,views,likes,comments,shares) VALUES(?,?,?,?,?,?,?)",
                           (r["id"],observed,label,*counts))

    def csv(self, blob):
        if len(blob)>1024*1024:
            raise ValueError("CSV limit: 1 MiB.")
        reader = csv.DictReader(io.StringIO(blob.decode("utf-8-sig")))
        columns = ("id","observed","views","likes","comments","shares")
        if sorted(reader.fieldnames or [])!=sorted(columns):
            raise ValueError("CSV header: " + ",".join(columns))
        rows = list(reader)
        if not 1<=len(rows)<=2000 or any(None in r or None in r.values() for r in rows):
            raise ValueError("Supply 1–2000 complete CSV rows; leave missing counts blank.")
        self.snapshots(rows, "Owner CSV")
        return len(rows)

    def listing(self, evidence_for=None):
        with self.db() as db:
            rows = db.execute("""SELECT id,title,platform,account,published,status,reviewed,synthetic,
                        json_extract(analysis,'$.duration') duration,json_extract(analysis,'$.shots[0].frame') thumb
                        FROM videos WHERE expires>? ORDER BY rowid""",(today().isoformat(),)).fetchall()
            latest = {s["video_id"]:dict(s) for s in db.execute("""SELECT * FROM snapshots WHERE seq IN
                       (SELECT (SELECT seq FROM snapshots WHERE video_id=v.id ORDER BY observed DESC,seq DESC LIMIT 1)
                        FROM videos v)""")}
        data = []
        for row in rows:
            r = dict(row)
            r["metrics"] = latest.get(r["id"])
            if r["thumb"]:
                r["thumb"] = f"/asset/{r['id']}/frames/{r['thumb']}"
            data.append(r)
        return rank(data,evidence_for=evidence_for)

    def detail(self, vid):
        base = next((r for r in self.listing(evidence_for=vid) if r["id"] == vid),None)
        if base is None:
            raise KeyError(vid)
        with self.db() as db:
            r = db.execute("SELECT * FROM videos WHERE id=?", (vid,)).fetchone()
            if r is None:
                raise KeyError(vid)
            snaps = [dict(s) for s in db.execute("SELECT * FROM snapshots WHERE video_id=? ORDER BY observed DESC,seq DESC",(vid,))]
        a = json.loads(r["analysis"])
        for shot in a.get("shots",[]):
            shot["frame"] = f"/asset/{vid}/frames/{shot['frame']}"
        return {**base,**{k:r[k] for k in ("rights","expires","transcript","url","error","hypothesis","next_test")},
                "media":f"/asset/{vid}/source.mp4" if r["status"]=="ready" else None,
                "shots":a.get("shots",[]),"audio":a.get("audio","Not analyzed."),
                "gaps":a.get("gaps",["No decoded frames available."]), "snapshots":snaps}

    def review(self, vid, change):
        if not isinstance(change,dict) or set(change)-{"roles","reviewed","hypothesis","next_test"}:
            raise ValueError("Invalid review fields.")
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM videos WHERE id=?",(vid,)).fetchone()
            if not row:
                raise KeyError(vid)
            a = json.loads(row["analysis"])
            if "roles" in change:
                roles = change["roles"]
                if not isinstance(roles,list) or len(roles)!=len(a.get("shots",[])):
                    raise ValueError("Outline must match the detected shots.")
                for shot, edit in zip(a.get("shots",[]),roles):
                    if not isinstance(edit,dict):
                        raise ValueError("Invalid outline row.")
                    role = text(edit.get("role"),"role",12).lower()
                    if role not in {"hook","body","proof","cta","unassigned"}:
                        raise ValueError("Unknown outline role.")
                    shot.update(role="CTA" if role=="cta" else role,note=text(edit.get("note",""),"note",1600,False))
            reviewed = change.get("reviewed",bool(row["reviewed"]))
            if type(reviewed) is not bool or (reviewed and row["status"]!="ready"):
                raise ValueError("Only processed media can be marked reviewed.")
            db.execute("UPDATE videos SET reviewed=?,hypothesis=?,next_test=?,analysis=? WHERE id=?",
                       (int(reviewed),text(change.get("hypothesis",row["hypothesis"]),"hypothesis",3000,False),
                        text(change.get("next_test",row["next_test"]),"next test",3000,False),json.dumps(a),vid))
