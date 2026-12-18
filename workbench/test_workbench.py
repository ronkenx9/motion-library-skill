import io
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path

from workbench.app import brief, create_app
from workbench.demo_media import generate
from workbench.store import Store, today


class Workflow(unittest.TestCase):
    def setUp(self):
        self.tmp = self.enterContext(tempfile.TemporaryDirectory())
        self.store = Store(Path(self.tmp)/"library")
        self.client = create_app(self.store).test_client()
        self.h = {"X-Cut-Index":"1"}
        self.published = (today()-timedelta(days=9)).isoformat()
        self.observed = (today()-timedelta(days=2)).isoformat()
        self.fields = dict(platform="TikTok",account="Local test studio",published=self.published,
                           title="Permissioned study",rights="Original test artwork")

    def fresh(self, **extra):
        res = self.client.post("/api/videos",data={**self.fields,**extra},headers=self.h)
        self.assertEqual(res.status_code,202,res.json)
        return res.json["id"]

    def detail(self, vid):
        return self.client.get(f"/api/videos/{vid}").json

    def test_upload_worker_csv_rank_edit_export_delete(self):
        file = Path(self.tmp)/"practice.mp4"
        generate(file,0)
        with file.open("rb") as stream:
            vid = self.fresh(file=(stream,"../practice.mp4"),transcript="Owner-supplied text")
        self.assertEqual(self.detail(vid)["status"],"queued")
        self.assertTrue(self.store.process_one())
        v = self.detail(vid)
        self.assertEqual(v["status"],"ready",v["error"])
        self.assertEqual(v["transcript"],"Owner-supplied text")
        self.assertEqual(len(v["shots"]),3)
        for path in (v["media"],v["thumb"]):
            with self.client.get(path) as res:
                self.assertEqual(res.status_code,200)
        self.assertIsNone(v["score"])
        peers = [self.fresh(url=f"https://www.tiktok.com/@local/video/{i+100}") for i in range(5)]
        lines = ["id,observed,views,likes,comments,shares", f"{vid},{self.observed},1000,55,3,2",
                 *[f"{p},{self.observed},1000,15,3,2" for p in peers]]
        csv = "\n".join(lines).encode()
        for _ in range(2):
            res = self.client.post("/api/metrics",data={"file":(io.BytesIO(csv),"counts.csv")},headers=self.h)
            self.assertEqual(res.json,{"imported":6})
        best = self.client.get("/api/videos").json["videos"][0]
        self.assertEqual((best["id"],best["score"],best["cohort_n"],best["outlier"]),(vid,3,5,True))
        path = f"/api/videos/{vid}"
        changes = {"roles":[dict(role="hook",note="Names the object."),dict(role="body",note="Array of three."),
                            dict(role="unassigned",note="No explicit CTA.")],"reviewed":True,
                   "hypothesis":"Opening contrast may change interest.","next_test":"Compare two opening palettes."}
        saved = self.client.patch(path,json=changes,headers=self.h)
        self.assertEqual(saved.status_code,200,saved.json)
        self.assertEqual(len(saved.json["snapshots"]),1)
        export = self.client.get(path+"/brief")
        for expected in ["Names the object.", "3.00×", "Owner CSV", "Compare two opening palettes.","Sequence is not causation"]:
            self.assertIn(expected,export.text)
        with file.open("rb") as stream:
            self.assertEqual(self.fresh(file=(stream,"copy.mp4")),vid)
        self.assertEqual(self.client.delete(path,headers=self.h).status_code,200)
        self.assertFalse((self.store.root/vid).exists())
        self.assertEqual(self.client.get(v["thumb"]).status_code,404)
        self.assertEqual(self.client.get(path).status_code,404)
        with self.store.db() as db:
            self.assertFalse(db.execute("SELECT 1 FROM snapshots WHERE video_id=?",(vid,)).fetchone())

    def test_metadata_attach_failure_expiry_and_recovery(self):
        url = "https://instagram.com/reel/abc/?utm_source=test"
        vid = self.fresh(platform="Instagram",url=url)
        self.assertEqual(self.detail(vid)["status"],"metadata")
        self.assertEqual(self.fresh(platform="Instagram",url=url,file=(io.BytesIO(b"not a video at all"),"film.mp4")),vid)
        with self.store.db() as db:
            db.execute("UPDATE videos SET status='processing' WHERE id=?",(vid,))
        self.store.maintain(restart=True)
        self.store.process_one()
        self.assertEqual(self.detail(vid)["status"],"failed")
        self.assertIn("MP4",self.detail(vid)["error"])
        with self.store.db() as db:
            db.execute("UPDATE videos SET expires=? WHERE id=?",(today().isoformat(),vid))
        self.assertEqual(self.client.get("/api/videos").json["videos"],[])
        self.store.maintain()
        self.assertFalse((self.store.root/vid).exists())

    def test_rejects_untrusted_writes_urls_and_atomic_bad_csv(self):
        for url in ["http://127.0.0.1/file","https://www.tiktok.com@elsewhere.invalid/@x/video/1","file:///movie"]:
            self.assertEqual(self.client.post("/api/videos",data={**self.fields,"url":url},headers=self.h).status_code,400)
        self.assertEqual(self.client.post("/api/videos",data=self.fields).status_code,403)
        self.assertEqual(self.client.get("/api/videos",headers={"Host":"elsewhere.invalid"}).status_code,400)
        vid = self.fresh(url="https://www.tiktok.com/@local/video/1")
        csv = f"id,observed,views,likes,comments,shares\n{vid},{self.observed},500,10,2,0\nbad,{self.observed},500,10,2,0"
        res = self.client.post("/api/metrics",data={"file":(io.BytesIO(csv.encode()),"bad.csv")},headers=self.h)
        self.assertEqual(res.status_code,400)
        self.assertEqual(self.detail(vid)["snapshots"],[])
        self.assertIn("No decoded frames",brief(self.detail(vid)))
