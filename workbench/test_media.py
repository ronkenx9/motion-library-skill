import hashlib
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from workbench.demo_media import STUDIES, _frame, generate
from workbench.media import MAX_BYTES, analyze


class MediaTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.video = self.root / "owner study.mp4"
        self.frames = self.root / "frames"

    def test_refuses_symlink_non_media_and_oversize(self):
        self.video.write_text("#EXTM3U\n")
        with self.assertRaises(ValueError):
            analyze(self.video, self.frames)
        link = self.root / "alias.mp4"
        link.symlink_to(self.video)
        with self.assertRaises(ValueError):
            analyze(link, self.frames)
        with self.video.open("wb") as source:
            source.truncate(MAX_BYTES + 1)
        with self.assertRaises(ValueError):
            analyze(self.video, self.frames)
        self.assertFalse(self.frames.exists())

    def test_twelve_distinct_hero_objects(self):
        heroes = {_frame(i, 18).crop((160, 146, 480, 407)).convert("L").tobytes() for i in range(len(STUDIES))}
        self.assertGreaterEqual(len({hashlib.sha256(h).digest() for h in heroes}), 12)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg tools required")
    def test_demo_has_evidence_for_three_shots(self):
        generate(self.video, 6)
        text = "Owner's note.\nVerbatim."
        result = analyze(self.video, self.frames, text)
        self.assertAlmostEqual(result["duration"], 4.5)
        self.assertEqual(result["transcript"], text)
        self.assertIn("No audio stream", result["audio"])
        shots = result["shots"]
        self.assertEqual(len(shots), 3)
        for i, shot in enumerate(shots):
            self.assertAlmostEqual(shot["start"], i * 1.5, delta=.21)
            self.assertEqual(shot["end"], shots[i+1]["start"] if i+1 < len(shots) else result["duration"])
            self.assertIn("suggested", shot["role"])
            self.assertIn("mean RGB", shot["observation"])
            with Image.open(self.frames / shot["frame"]) as image:
                image.verify()

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg tools required")
    def test_constant_frame_with_audio_not_invented_speech_or_cuts(self):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                        "color=black:size=100x80:duration=1", "-f", "lavfi", "-i",
                        "anullsrc", "-t", "1", "-threads", "1", "-c:v", "libx264",
                        "-c:a", "aac", str(self.video)], check=True, timeout=15)
        result = analyze(self.video, self.frames)
        self.assertEqual(len(result["shots"]), 1)
        self.assertIn("aac", result["audio"])
        self.assertEqual(result["transcript"], "")
        self.assertTrue(any("No owner transcript" in gap for gap in result["gaps"]))


if __name__ == "__main__":
    unittest.main()
