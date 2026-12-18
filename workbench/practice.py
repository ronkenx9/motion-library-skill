"""Make a rights-cleared practice upload and a dated one-row CSV template."""
import argparse
import csv
import subprocess
import tempfile
from datetime import timedelta
from pathlib import Path

from .demo_media import generate
from .store import today


def make(folder):
    folder.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as temp:
        src = Path(temp)/"relay.mp4"
        generate(src,1)
        subprocess.run(["ffmpeg","-nostdin","-loglevel","error","-i",str(src),"-vf","hue=h=45",
                        "-an","-threads","1","-c:v","libx264","-pix_fmt","yuv420p",
                        str(folder/"relay-color-study.mp4")],check=True)
    publication = today()-timedelta(days=12)
    with (folder/"practice-metrics.csv").open("w",newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["id","observed","views","likes","comments","shares"])
        writer.writerow(["REPLACE_WITH_RECORD_ID",publication+timedelta(days=7),10000,1020,40,60])
    print(f"Practice upload: {folder.resolve()}\nTikTok · Form Bureau · publication {publication}\n"
          "Choose Synthetic practice record. These invented counters are not actual platform results.")


if __name__=="__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder",type=Path,help="New folder only; existing files are never replaced.")
    make(parser.parse_args().folder)
