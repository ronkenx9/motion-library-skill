#!/usr/bin/env python3
"""Measure tempo, onsets, cut-to-onset alignment, spectral bands, quiet pockets, and SFX hits.

usage: analyze_sound.py [--library DIR] <slug>

Reads videos/<slug>.mp4 (or frames/<slug>/audio.wav if present) and frames/<slug>/scene/times.txt.
Writes frames/<slug>/sound.json.

Requires ffmpeg + numpy (uses librosa when installed, otherwise falls back to pure-numpy STFT).
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path


def _load_wav_np(wav_path: Path):
    import numpy as np
    with wave.open(str(wav_path), "rb") as wf:
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    y = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    return y, sr


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("-L", "--library", default=os.environ.get("MOTION_LIBRARY", "./motion-library"))
    parser.add_argument("slug")
    args = parser.parse_args()

    if "/" in args.slug or ".." in args.slug:
        print("slug must be a single path segment", file=sys.stderr)
        return 2

    library = Path(args.library).resolve()
    video = library / "videos" / f"{args.slug}.mp4"
    out_dir = library / "frames" / args.slug
    cached_wav = out_dir / "audio.wav"
    times_path = out_dir / "scene" / "times.txt"

    if not video.is_file() and not cached_wav.is_file():
        print(f"missing video and audio.wav: {video}", file=sys.stderr)
        return 1

    try:
        import numpy as np
    except ImportError:
        print("analyze_sound.py needs numpy", file=sys.stderr)
        return 1

    out_dir.mkdir(parents=True, exist_ok=True)
    result: dict = {"slug": args.slug}

    with tempfile.TemporaryDirectory(prefix="motion-library-sound-") as tmp:
        wav = cached_wav if cached_wav.is_file() else (Path(tmp) / f"{args.slug}.wav")
        if not wav.is_file():
            subprocess.run(
                ["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", str(video), "-vn", "-ac", "1", "-ar", "22050", str(wav)],
                check=False,
            )

        if not wav.is_file() or wav.stat().st_size < 10000:
            result["audio"] = "none"
        else:
            y, sr = _load_wav_np(wav)
            dur = len(y) / sr
            hop, n_fft = 512, 1024
            win = np.hanning(n_fft)
            n_frames = max(1, 1 + (len(y) - n_fft) // hop)
            frames = np.lib.stride_tricks.as_strided(
                y, shape=(n_frames, n_fft), strides=(y.strides[0] * hop, y.strides[0])
            )
            spec = np.abs(np.fft.rfft(frames * win, axis=1))
            freqs = np.fft.rfftfreq(n_fft, 1.0 / sr)
            times = np.arange(n_frames) * (hop / sr)

            rms = np.sqrt(np.mean(frames**2, axis=1) + 1e-12)
            rdb = 20 * np.log10(rms + 1e-9)
            p90 = float(np.percentile(rdb, 90))
            p10 = float(np.percentile(rdb, 10))
            quiet_share = float(np.mean(rdb < p90 - 20.0))
            dyn_range_db = p90 - p10

            # Spectral flux onset envelope
            diff = np.maximum(0.0, np.diff(spec, axis=0, prepend=spec[:1]))
            oenv = np.sum(diff, axis=1)
            oenv_norm = oenv / (np.max(oenv) + 1e-9)

            thresh = float(np.median(oenv_norm)) + 0.16
            onsets = []
            min_gap = int(0.09 * sr / hop)
            last_i = -min_gap
            for i in range(1, len(oenv_norm) - 1):
                if oenv_norm[i] > thresh and oenv_norm[i] >= oenv_norm[i - 1] and oenv_norm[i] >= oenv_norm[i + 1]:
                    if i - last_i >= min_gap:
                        onsets.append(i)
                        last_i = i
            onset_times = times[onsets]

            # Tempo estimation (try librosa if available, else autocorrelation 65..175 BPM)
            try:
                import librosa
                tempo_bpm = round(float(np.atleast_1d(librosa.feature.tempo(onset_envelope=oenv, sr=sr, aggregate=np.median))[0]), 1)
            except Exception:
                ac = np.correlate(oenv_norm - np.mean(oenv_norm), oenv_norm - np.mean(oenv_norm), mode="full")[len(oenv_norm) - 1 :]
                fps = sr / hop
                lo_lag = max(1, int(round(fps * 60.0 / 175.0)))
                hi_lag = min(len(ac) - 1, int(round(fps * 60.0 / 65.0)))
                best_lag = lo_lag + int(np.argmax(ac[lo_lag : hi_lag + 1])) if hi_lag > lo_lag else lo_lag
                tempo_bpm = round(60.0 * fps / max(1, best_lag), 1)

            cuts = []
            if times_path.is_file():
                cuts = [float(x) for x in times_path.read_text().split() if x.strip()]
            cuts_on_onset = sum(1 for c in cuts if len(onset_times) and np.min(np.abs(onset_times - c)) <= 0.07)
            grid = np.arange(0, dur, 0.01)
            chance = float(np.mean([np.min(np.abs(onset_times - g)) <= 0.07 for g in grid])) if len(onset_times) else 0.0

            # Percussive share (temporal median harmonic/percussive separation)
            pad_s = np.pad(spec, ((3, 3), (0, 0)), mode="edge")
            harm_est = np.median([pad_s[k : k + n_frames] for k in range(7)], axis=0)
            perc_est = np.maximum(0.0, spec - harm_est)
            perc_share = float(np.sum(perc_est**2) / (np.sum(harm_est**2) + np.sum(perc_est**2) + 1e-9))

            # 3-band spectral balance
            tot_e = float(np.sum(spec**2)) + 1e-9
            bass_share = float(np.sum(spec[:, freqs < 250] ** 2) / tot_e)
            mid_share = float(np.sum(spec[:, (freqs >= 250) & (freqs < 2500)] ** 2) / tot_e)
            high_share = float(np.sum(spec[:, freqs >= 2500] ** 2) / tot_e)

            # Top 8 SFX / transient hits classified by centroid + attack shape
            top_idx = sorted(onsets, key=lambda idx: oenv_norm[idx], reverse=True)[:8]
            top_idx.sort()
            sfx_hits = []
            for idx in top_idx:
                s_vec = spec[idx]
                centroid = float(np.sum(freqs * s_vec) / (np.sum(s_vec) + 1e-9))
                low_r = float(np.sum(s_vec[freqs < 250] ** 2) / (np.sum(s_vec**2) + 1e-9))
                hi_r = float(np.sum(s_vec[freqs > 3000] ** 2) / (np.sum(s_vec**2) + 1e-9))
                pre_e = float(np.mean(rms[max(0, idx - 6) : idx])) if idx > 0 else 0.0
                cur_e = float(rms[idx])
                if low_r > 0.55:
                    kind = "bass-impact"
                elif hi_r > 0.35 and cur_e > pre_e * 1.8:
                    kind = "crisp-click/tick"
                elif pre_e > cur_e * 0.55 and centroid > 900:
                    kind = "whoosh/swell"
                elif centroid > 1800:
                    kind = "bright-chime/ping"
                else:
                    kind = "mid-hit/pop"
                sfx_hits.append({"t": round(float(times[idx]), 2), "kind": kind, "centroid_hz": int(centroid)})

            # Quiet pockets (>= 0.35s below p90 - 18 dB)
            is_q = rdb < (p90 - 18.0)
            pockets = []
            start_q = None
            for i, q in enumerate(is_q):
                if q and start_q is None:
                    start_q = times[i]
                elif not q and start_q is not None:
                    if times[i] - start_q >= 0.35:
                        pockets.append([round(float(start_q), 1), round(float(times[i]), 1)])
                    start_q = None
            if start_q is not None and dur - start_q >= 0.35:
                pockets.append([round(float(start_q), 1), round(float(dur), 1)])

            result.update(
                audio="yes",
                duration_s=round(dur, 1),
                tempo_bpm=tempo_bpm,
                onsets_per_s=round(len(onset_times) / dur, 2) if dur else None,
                cuts=len(cuts),
                cuts_on_onset=cuts_on_onset,
                cut_onset_share=round(cuts_on_onset / len(cuts), 2) if cuts else None,
                chance_share=round(chance, 2),
                percussive_share=round(perc_share, 2),
                quiet_share=round(quiet_share, 2),
                dynamic_range_db=round(dyn_range_db, 1),
                bands={"bass": round(bass_share, 2), "mid": round(mid_share, 2), "high": round(high_share, 2)},
                quiet_pockets=pockets[:5],
                top_sfx_hits=sfx_hits,
            )

    (out_dir / "sound.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
