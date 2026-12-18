"""Cut Index: single-owner, loopback-only web service and maintenance commands."""
import argparse
import fcntl
import logging
import os
import re
import threading
import time
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from flask import Flask, abort, jsonify, make_response, request, send_from_directory
from werkzeug.exceptions import HTTPException

from .store import Store, today


def brief(v):
    m = v["metrics"]
    lines = [f"# Research brief: {v['title']}", "",
             f"Record: {v['id']} | {v['platform']} / {v['account']} | published {v['published']}",
             f"Origin: {'SYNTHETIC demonstration, not actual performance' if v['synthetic'] else 'Owner library'}",
             f"Permission: {v['rights']}", f"Credit: {v['url'] or 'Owner file (no permalink)'}",
             f"Review: {'reviewed by owner' if v['reviewed'] else 'draft; roles are suggestions, not detected intent'}",
             "", "## Comparison", v["reason"], f"Other eligible peers: {v['cohort_n']}; confidence: {v['confidence']}."]
    if m:
        lines.extend([f"Snapshot: {m['observed']} ({m['source']}).",
                      ", ".join(f"{key}: {m[key] if m[key] is not None else 'missing'}" for key in ("views","likes","comments","shares"))])
    if v["score"] is not None:
        lines.append(f"Interaction rate / peer median: {v['score']:.2f}×.")
    for peer in v.get("comparators",[]):
        lines.append(f"- Peer {peer['id']}: {peer['title']}, {peer['rate']:.2%}, snapshot {peer['observed']}.")
    lines += ["", "## Chronological evidence (seconds)", ""]
    for s in v["shots"]:
        lines += [f"- {s['start']:.2f}–{s['end']:.2f} · {s['role']} · {s['observation']}",
                  f"  Interpretation / note: {s['note'] or 'Not supplied.'}"]
    lines += [f"Audio: {v['audio']}",f"Evidence gaps: {'; '.join(v['gaps'])}",
              f"Transcript (owner supplied; not verified or time-aligned): {v['transcript'] or 'Not supplied.'}",
              "", "## Hypothesis (not a finding)", v["hypothesis"] or "Not yet entered. Which observable choice might change viewer behavior?",
              "", "## Next test", v["next_test"] or "Choose one variable to change; hold the audience, measurement window and remaining edit constant.",
              "", "Descriptive comparison only. Sequence is not causation; views and interactions do not measure sales.",
              "Private owner handoff. No media is embedded; delete exported copies separately."]
    return "\n".join(lines)+"\n"


def create_app(store):
    app = Flask(__name__)
    app.config.update(MAX_CONTENT_LENGTH=65*1024*1024,MAX_FORM_MEMORY_SIZE=150000,MAX_FORM_PARTS=20,
                      TRUSTED_HOSTS=["localhost","127.0.0.1",*filter(None,os.getenv("CUT_ALLOWED_HOSTS","").split(","))])

    @app.before_request
    def guard():
        if request.method not in {"GET","HEAD","OPTIONS"} and request.headers.get("X-Cut-Index")!="1":
            abort(403, "Write requests require the same-origin workbench client.")

    @app.after_request
    def headers(response):
        response.headers.update({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
            "Content-Security-Policy":"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'",
            "Referrer-Policy":"no-referrer"})
        return response

    @app.errorhandler(KeyError)
    def missing(_):
        return jsonify(error="Record not found."),404

    @app.errorhandler(ValueError)
    def invalid(e):
        return jsonify(error=str(e)),400

    @app.errorhandler(HTTPException)
    def http_error(e):
        return jsonify(error=e.description),e.code

    @app.get("/")
    def dashboard():
        return app.send_static_file("index.html")

    @app.get("/api/videos")
    def listing():
        rows = store.listing()
        return jsonify(videos=rows,demo=any(r["synthetic"] for r in rows))

    @app.post("/api/videos")
    def ingest():
        file = request.files.get("file")
        vid = store.ingest(request.form,file.stream if file and file.filename else None,
                           synthetic=request.form.get("synthetic")=="1")
        return jsonify(id=vid),202

    @app.get("/api/videos/<vid>")
    def detail(vid):
        return jsonify(store.detail(vid))

    @app.patch("/api/videos/<vid>")
    def review(vid):
        store.review(vid, request.get_json())
        return jsonify(store.detail(vid))

    @app.delete("/api/videos/<vid>")
    def remove(vid):
        store.delete(vid)
        return jsonify(deleted=vid)

    @app.post("/api/metrics")
    def metrics():
        f = request.files.get("file")
        if not f:
            raise ValueError("Choose a UTF-8 CSV file.")
        count = store.csv(f.stream.read(1024*1024+1))
        return jsonify(imported=count)

    @app.get("/asset/<vid>/<path:filename>")
    def asset(vid,filename):
        if not re.fullmatch("[0-9a-f]{32}",vid):
            abort(404)
        with store.db() as db:
            r = db.execute("SELECT 1 FROM videos WHERE id=? AND status='ready' AND expires>?",(vid,today().isoformat())).fetchone()
        if r is None or not (filename=="source.mp4" or re.fullmatch(r"frames/[A-Za-z0-9_-]+\.jpg",filename)):
            abort(404)
        return send_from_directory(store.root/vid,filename,conditional=True)

    @app.get("/api/videos/<vid>/brief")
    def export(vid):
        resp = make_response(brief(store.detail(vid)))
        resp.headers.update({"Content-Type":"text/markdown; charset=utf-8",
                             "Content-Disposition":f'attachment; filename="cut-index-{vid[:8]}.md"'})
        return resp

    return app


def seed(store):
    from .demo_media import generate, STUDIES
    series = [s[0] for s in STUDIES]
    with TemporaryDirectory(dir=store.root) as tmp:
        for i,title in enumerate(series):
            published = today()-timedelta(days=20-i)
            platform = "TikTok" if i<6 else "Instagram"
            with store.db() as db:
                existing = db.execute("SELECT id,published FROM videos WHERE platform=? AND external_id=?",
                                      (platform,f"demo-{i}")).fetchone()
            if existing:
                vid, published = existing["id"],date.fromisoformat(existing["published"])
            else:
                p = Path(tmp)/f"{i}.mp4"
                generate(p,i)
                with p.open("rb") as stream:
                    vid = store.ingest({"platform":platform,"account":"Form Bureau","title":f"{title} / {i+1:02}",
                        "published":published.isoformat(),"rights":"Original locally generated demonstration film.",
                        "retention":"90"},stream,synthetic=True,external_id=f"demo-{i}")
            store.snapshots([dict(id=vid,observed=(published+timedelta(days=7)).isoformat(),views=10000+100*i,
                                  likes=[1250,280,260,330,265,305,880,290,310,274,300,305][i],
                                  comments=30+i,shares=20+i)],"Synthetic fixture")
            if i==0 and not existing:
                store.review(vid,{"hypothesis":"A strong change of shape in the opening may prompt closer inspection.",
                                  "next_test":"Make two original openings that differ only in shape contrast. Compare interactions per view after seven days with a matched audience."})
    while store.process_one():
        pass
    with store.db() as db:
        failed = db.execute("SELECT error FROM videos WHERE synthetic=1 AND external_id LIKE 'demo-%' AND status='failed' LIMIT 1").fetchone()
        if failed:
            raise SystemExit("A demonstration film failed analysis: " + failed["error"])


def run_worker(store):
    last = 0.
    while True:
        try:
            if time.monotonic()-last>30 or not last:
                store.maintain()
                last = time.monotonic()
            if store.process_one():
                continue
        except Exception:
            logging.exception("Local queue operation failed")
        time.sleep(1)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data",default=os.getenv("CUT_DATA","~/.local/share/cut-index"))
    sub = parser.add_subparsers(dest="cmd",required=True)
    serve = sub.add_parser("serve")
    serve.add_argument("--port",type=int,default=7361)
    sub.add_parser("seed")
    sync = sub.add_parser("sync")
    sync.add_argument("platform",choices=["instagram","tiktok"])
    sync.add_argument("--rights",required=True,help="Your permission basis for these records")
    args = parser.parse_args()
    store = Store(args.data)
    if args.cmd == "sync":
        from .connectors import sync, ConnectorError
        platform = {"instagram":"Instagram","tiktok":"TikTok"}[args.platform]
        try:
            rows = sync(args.platform)
            for row in rows:
                vid = store.ingest({**row,"platform":platform,"rights":args.rights},external_id=row["external_id"])
                if any(row.get(k) is not None for k in ("views","likes","comments","shares")):
                    store.snapshots([{**row,"id":vid}],f"{platform} API")
        except (ValueError,ConnectorError) as e:
            parser.exit(1,f"Sync stopped: {e}\n")
        print(f"Imported or matched {len(rows)} authorized metadata records. No media downloaded.")
        return
    with (store.root/".worker.lock").open("a") as lock:
        try:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            parser.exit(1,"Another worker is using this data directory. Stop it before seeding or restarting.\n")
        store.maintain(restart=True)
        if args.cmd == "seed":
            seed(store)
            print("Synthetic library processed.")
            return
        from waitress import serve
        threading.Thread(target=run_worker,args=(store,),daemon=True).start()
        serve(create_app(store),host="127.0.0.1",port=args.port,max_request_body_size=65*1024*1024)


if __name__=="__main__":
    main()
