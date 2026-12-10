import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


SCRIPTS = Path(__file__).resolve().parents[1] / "motion-library" / "scripts"


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.library = Path(tmp.name)

    def run_command(self, *args):
        result = subprocess.run(args, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        return result.stdout

    def make_video(self, video, *inputs):
        video.parent.mkdir(parents=True, exist_ok=True)
        self.run_command("ffmpeg", "-v", "error", *inputs, "-c:v", "libx264", video)

    def test_extract_counts_zero_cuts(self):
        self.make_video(
            self.library / "videos" / "continuous.mp4",
            "-f", "lavfi", "-i", "color=red:s=320x180:r=30:d=4",
        )
        self.run_command("bash", SCRIPTS / "extract.sh", "-L", self.library, "continuous")
        stats = json.loads((self.library / "frames" / "continuous" / "stats.json").read_text())
        self.assertEqual(stats["scene_cuts"], 0)
        self.assertTrue((self.library / "sheets" / "continuous.jpg").is_file())

    def test_saved_video_survives_original_removal_and_archive_move(self):
        source = self.library / "private clip.mp4"
        self.make_video(source, "-f", "lavfi", "-i", "testsrc2=s=64x64:r=6:d=1")
        original = source.read_bytes()
        root = self.library / "collection"
        cli = [sys.executable, SCRIPTS / "saved_videos.py", "--library"]
        add = ["add", "clip", source, "--title", "Local clip", "--tag", "ease",
               "--source", "Original fixture"]
        self.run_command(*cli, root, *add)
        self.assertNotEqual(subprocess.run([*cli, root, *add], capture_output=True).returncode, 0)
        source.unlink()
        relocated = root.rename(self.library / "relocated")
        self.assertEqual(self.run_command(*cli, relocated, "list", "--tag", "EASE").strip(),
                         "clip\tLocal clip\tease\tOriginal fixture")
        saved = Path(self.run_command(*cli, relocated, "get", "clip").strip())
        self.assertEqual(saved.read_bytes(), original)
        self.run_command("ffmpeg", "-v", "error", "-xerror", "-i", saved, "-f", "null", "-")

    def test_saved_archive_rejects_nonvideo(self):
        source = self.library / "broken.mp4"
        source.write_bytes(b"not a movie")
        cli = [sys.executable, SCRIPTS / "saved_videos.py", "--library", self.library]
        result = subprocess.run([*cli, "add", "bad", source, "--title", "Bad",
                                 "--tag", "test", "--source", "Fixture"], capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.run_command(*cli, "list"), "")
        self.assertFalse((self.library / "saved-videos" / "bad").exists())

    def test_extract_counts_detected_cuts(self):
        self.make_video(
            self.library / "videos" / "hard-cut.mp4",
            "-f", "lavfi", "-i", "color=black:s=320x180:r=30:d=2",
            "-f", "lavfi", "-i", "color=white:s=320x180:r=30:d=2",
            "-filter_complex", "[0:v][1:v]concat=n=2:v=1",
        )
        self.run_command("bash", SCRIPTS / "extract.sh", "-L", self.library, "hard-cut")
        stats = json.loads((self.library / "frames" / "hard-cut" / "stats.json").read_text())
        self.assertEqual(stats["scene_cuts"], 1)

    def test_short_background_audio_preserves_all_video_frames(self):
        self.make_video(
            self.library / "videos" / "shot.mp4",
            "-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=2",
        )
        audio = self.library / "music.wav"
        self.run_command("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=duration=0.3", audio)
        shots = self.library / "shots.txt"
        shots.write_text("shot 0 2 | Keep the whole edit\n")
        out = self.library / "out"
        self.run_command(
            sys.executable, SCRIPTS / "make_ripomatic.py", "-L", self.library,
            shots, out, "--audio", audio,
        )
        info = json.loads(self.run_command(
            "ffprobe", "-v", "error", "-count_frames",
            "-show_entries", "stream=codec_type,nb_read_frames,duration", "-of", "json",
            out / "ripomatic.mp4",
        ))
        streams = {stream["codec_type"]: stream for stream in info["streams"]}
        self.assertEqual(int(streams["video"]["nb_read_frames"]), 60)
        self.assertAlmostEqual(float(streams["audio"]["duration"]), 2, delta=0.03)
        self.assertTrue((out / "ripomatic_sheet.jpg").is_file())

    def test_onboard_empty_or_partially_populated_library(self):
        for breakdowns, sheets in ((0, 0), (1, 0), (1, 1)):
            with self.subTest(breakdowns=breakdowns, sheets=sheets):
                for folder, name, count in (
                    ("breakdowns", "test film.md", breakdowns),
                    ("sheets", "test film.jpg", sheets),
                ):
                    if count:
                        (self.library / folder).mkdir(exist_ok=True)
                        (self.library / folder / name).touch()
                output = self.run_command("bash", SCRIPTS / "onboard.sh", "-L", self.library)
                self.assertIn(f"Breakdowns: {breakdowns}  |  Contact sheets: {sheets}", output)
                self.assertIn("Quick-Start Workflow", output)
