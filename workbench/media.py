"""Local, bounded visual evidence extraction from short MP4 videos."""

import io
import json
import math
import os
import shutil
import subprocess
import tempfile
import time
import sys
from array import array
from fractions import Fraction
from pathlib import Path

from PIL import Image


MAX_BYTES = 64 * 1024 * 1024
MAX_SECONDS = 180
MAX_SHOTS = 16
RATE = 5
SAMPLE_BYTES = 24 * 16 * 3


def _run(tool, args, deadline, cap):
    binary = shutil.which(tool)
    if not binary:
        raise ValueError(f"{tool} is required for local media analysis.")
    command = [binary, *args]
    limiter = shutil.which("prlimit")
    if limiter:
        command = [limiter, "--as=2147483648", "--cpu=25", f"--fsize={cap}", "--", *command]
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise ValueError("Media analysis timed out.")
    with tempfile.TemporaryFile() as output:
        try:
            result = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=output,
                                    stderr=subprocess.DEVNULL, timeout=min(remaining, 28))
        except subprocess.TimeoutExpired:
            raise ValueError("Media analysis timed out.") from None
        if result.returncode or output.tell() > cap:
            raise ValueError("Cannot decode this MP4 within the media limits.")
        output.seek(0)
        return output.read(cap + 1)


def _input(path):
    return ["-v", "error", "-max_alloc", "134217728", "-protocol_whitelist", "file",
            "-f", "mov", "-enable_drefs", "0", "-use_absolute_path", "0",
            "-probesize", "5000000", "-analyzeduration", "3000000", "-i", str(path)]


def analyze(path: Path, frames_dir: Path, transcript: str = "") -> dict:
    """Analyze a regular local MP4. frames_dir must be an owner-controlled directory."""
    if path.is_symlink() or not path.is_file() or not 0 < path.stat().st_size <= MAX_BYTES:
        raise ValueError("Choose a regular MP4 file no larger than 64 MiB.")
    if not isinstance(transcript, str) or len(transcript) > 32_000:
        raise ValueError("Owner transcript must be at most 32,000 characters.")
    with path.open("rb") as stream:
        if stream.read(12)[4:8] != b"ftyp":
            raise ValueError("This file is not a supported MP4.")
    deadline = time.monotonic() + 75
    source = _input(path.resolve())
    entries = ("stream=codec_type,codec_name,width,height,avg_frame_rate,duration,channels,"
               "sample_rate:stream_disposition=attached_pic:format=duration")
    metadata = _run("ffprobe", [*source, "-show_entries", entries, "-of", "json"],
                    deadline, 65536)
    try:
        info = json.loads(metadata)
        streams = info["streams"]
        video = next(s for s in streams if s["codec_type"] == "video")
        duration = float(video.get("duration", info["format"]["duration"]))
        total = float(info["format"]["duration"])
        width, height = video["width"], video["height"]
        fps = Fraction(video["avg_frame_rate"])
    except (StopIteration, KeyError, ValueError, TypeError, ZeroDivisionError):
        raise ValueError("No usable video stream or timing found.") from None
    if not (len(streams) <= 8 and 0 < duration <= MAX_SECONDS and 0 < total <= MAX_SECONDS
            and 0 < width <= 4096 and 0 < height <= 4096 and width * height <= 4096 * 2160
            and 0 < fps <= 120 and not video["disposition"]["attached_pic"]
            and video["codec_name"] in {"h264", "hevc", "mpeg4", "av1", "vp9"}):
        raise ValueError("Unsupported codec, duration, dimensions, stream count or frame rate.")
    decoding = ["-nostdin", "-threads", "1", "-filter_threads", "1", "-max_pixels", "8847360"]
    track = ["-map", "0:v:0", "-an", "-sn", "-dn"]
    count = max(1, math.ceil(duration * RATE))
    samples = _run("ffmpeg", [*decoding, *source, *track, "-vf", f"fps={RATE}:round=up,scale=24:16",
                               "-frames:v", str(count), "-pix_fmt", "rgb24", "-threads", "1",
                               "-f", "rawvideo", "pipe:1"], deadline, count * SAMPLE_BYTES + 1)
    if not samples or len(samples) % SAMPLE_BYTES:
        raise ValueError("No complete video frames decoded.")
    previous = samples[:SAMPLE_BYTES]
    changes = []
    frame_deltas = []
    for offset in range(SAMPLE_BYTES, len(samples), SAMPLE_BYTES):
        current = samples[offset:offset + SAMPLE_BYTES]
        delta = sum(abs(a - b) for a, b in zip(previous, current)) / SAMPLE_BYTES
        frame_deltas.append(delta)
        if delta >= 32:
            changes.append((delta, offset // SAMPLE_BYTES / RATE))
        previous = current
    cuts = []
    for _, t in sorted(changes, reverse=True):
        if min(abs(t - other) for other in [0, duration, *cuts]) >= .35:
            cuts.append(t)
            if len(cuts) == MAX_SHOTS - 1:
                break
    bounds = [0., *sorted(cuts), duration]
    audio_stream = next((s for s in streams if s["codec_type"] == "audio"), None)
    audio = ("No audio stream detected." if not audio_stream else
             f"Audio stream: {audio_stream.get('codec_name', 'unknown codec')}, "
             f"{audio_stream.get('channels', '?')} channel(s), "
             f"{audio_stream.get('sample_rate', '?')} Hz. Metadata only; not listened to.")
    gaps = ["Cuts are estimated on a 0.2 s sampling grid; flashes can split shots and similar shots can merge.",
            "Roles are positional suggestions, not verified product claims, speech, or calls to action."]
    if not transcript.strip():
        gaps.append("No owner transcript supplied; speech and on-screen copy have not been transcribed.")
    if len(cuts) == MAX_SHOTS - 1:
        gaps.append("Shot limit reached; weaker visual changes may not be represented.")
    if audio_stream:
        try:
            raw = _run("ffmpeg", [*decoding,*source,"-map","0:a:0","-vn","-sn","-dn","-t",str(duration),
                                  "-ac","1","-ar","8000","-f","s16le","pipe:1"],
                       deadline, math.ceil(duration*8000)*2+32768)
            pcm = array("h")
            pcm.frombytes(raw)
            if sys.byteorder != "little":
                pcm.byteswap()
            if pcm:
                peak = max(map(abs,pcm))/32768
                rms = math.sqrt(sum(x*x for x in pcm)/len(pcm))/32768
                db = lambda v: f"{20*math.log10(v):.1f} dBFS" if v else "digital silence"
                audio = f"Measured mono downmix (8 kHz): RMS {db(rms)}, peak {db(peak)}. {audio.split('. Metadata')[0]}. Not listened to."
        except ValueError:
            gaps.append("Audio stream present; no decoded level measurement available.")
    shots = []
    frames_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=frames_dir) as scratch:
        for i, (start, end) in enumerate(zip(bounds, bounds[1:])):
            at = (start + end) / 2
            seek = max(start, at - min(.5, 1 / float(fps)))
            thumb = _run("ffmpeg", [*decoding, "-ss", f"{seek:.6f}", *source, *track,
                         "-vf", "scale=480:480:force_original_aspect_ratio=decrease,setsar=1",
                         "-frames:v", "1", "-q:v", "4", "-threads", "1", "-c:v", "mjpeg",
                         "-f", "image2pipe", "pipe:1"], deadline, 524288)
            if not thumb:
                raise ValueError("Could not extract a representative frame.")
            rgb = Image.open(io.BytesIO(thumb)).convert("RGB").resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
            r, g, b = rgb
            level = round(.2126 * r + .7152 * g + .0722 * b)
            frame = f"shot-{i + 1:02}.jpg"
            (Path(scratch) / frame).write_bytes(thumb)
            movement = frame_deltas[math.ceil(start*RATE):max(0,math.ceil(end*RATE)-1)]
            change = (f" Mean within-segment frame change {sum(movement)/len(movement):.1f}/255 at 5 samples/s."
                      if movement else "")
            shots.append({"start": start, "end": end, "frame": frame,
                          "observation": f"Sampled frame: mean RGB #{r:02X}{g:02X}{b:02X}; estimated brightness {level}/255.{change}",
                          "role": ("Opening / suggested hook" if not i else
                                   "Closing / suggested payoff" if i == len(bounds) - 2 else
                                   "Middle / suggested development"),
                          "note": f"{end - start:.2f} s segment; still sampled near {at:.2f} s. Review role in playback."})
        for shot in shots:
            os.replace(Path(scratch) / shot["frame"], frames_dir / shot["frame"])
    return dict(duration=duration, audio=audio, shots=shots, gaps=gaps, transcript=transcript)
