# Scan reference windows for sound-effect hits: onset time, strength, character (from spectrum + decay),
# and save a frame at each hit so the on-screen event can be paired with the sound.
# usage: python scan_sfx_refs.py refs.txt out_dir   (needs numpy + ffmpeg; MOTION_LIBRARY points at the library)
import json, os, subprocess, sys
import numpy as np

LIB = os.environ.get('MOTION_LIBRARY', './motion-library').rstrip('/') + '/videos/'
if len(sys.argv) < 3:
    sys.exit('usage: scan_sfx_refs.py refs.txt out_dir   (refs.txt lines: "<slug or /path.mp4> <start_s> <dur_s> <what we borrow it for>")')
OUT = sys.argv[2]
REFS = []
for line in open(sys.argv[1]):
    line = line.strip()
    if not line or line.startswith('#'): continue
    parts = line.split(None, 3)
    REFS.append((parts[0], float(parts[1]), float(parts[2]), parts[3] if len(parts) > 3 else ''))
SR = 22050; HOP = 256; NFFT = 1024


def load(path, ss, t):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(ss), '-t', str(t), '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def scan(y):
    if len(y) < NFFT: return []
    win = np.hanning(NFFT); n = 1 + (len(y) - NFFT) // HOP
    S = np.abs(np.stack([np.fft.rfft(y[i * HOP:i * HOP + NFFT] * win) for i in range(n)]))
    freqs = np.fft.rfftfreq(NFFT, 1 / SR)
    logS = np.log1p(S * 10)
    flux = np.maximum(0, np.diff(logS, axis=0)).sum(axis=1); flux = np.concatenate([[0], flux])
    rms = np.sqrt((S ** 2).mean(axis=1))
    thr = np.median(flux) + 2.2 * flux.std()
    hits = []
    last = -999
    for i in range(1, n - 1):
        if flux[i] > thr and flux[i] >= flux[i - 1] and flux[i] >= flux[i + 1] and i - last > int(0.08 * SR / HOP):
            seg = S[i:i + int(0.25 * SR / HOP)]
            cen = float((seg.mean(axis=0) * freqs).sum() / (seg.mean(axis=0).sum() + 1e-9))
            low = float(seg[:, freqs < 200].sum() / (seg.sum() + 1e-9))
            hi = float(seg[:, freqs > 4000].sum() / (seg.sum() + 1e-9))
            # decay: frames until rms drops below 30% of the peak
            pk = rms[i]; j = i
            while j < n - 1 and rms[j] > 0.3 * pk and j - i < int(2.0 * SR / HOP): j += 1
            dur = (j - i) * HOP / SR
            # tonal: peakiness of the spectrum
            spec = seg.mean(axis=0); tonal = float(spec.max() / (spec.mean() + 1e-9))
            kind = ('thump/boom' if low > 0.45 else 'tick/click' if (dur < 0.12 and cen > 2500) else
                    'whoosh/swish' if (dur > 0.25 and hi > 0.18) else 'chime/tonal' if tonal > 40 else
                    'pop/tap' if dur < 0.18 else 'hit/swell')
            hits.append({'t': round(i * HOP / SR, 3), 'strength': round(float(flux[i] / thr), 2), 'kind': kind,
                         'centroid_hz': int(cen), 'decay_s': round(dur, 2), 'low': round(low, 2), 'high': round(hi, 2)})
            last = i
    return hits


os.makedirs(OUT, exist_ok=True)
report = {}
for src, ss, dur, use in REFS:
    path = src if src.startswith('/') else LIB + src + '.mp4'
    slug = os.path.splitext(os.path.basename(path))[0][:24]
    y = load(path, ss, dur)
    hits = scan(y)
    hits = sorted(hits, key=lambda h: -h['strength'])[:10]; hits.sort(key=lambda h: h['t'])
    for k, h in enumerate(hits):
        fn = f'{OUT}/{slug}_{k:02d}_{h["t"]:.2f}.jpg'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(ss + h['t']), '-i', path, '-frames:v', '1', '-vf', 'scale=320:-1', fn])
        h['frame'] = os.path.basename(fn)
    report[slug] = {'use': use, 'window': [ss, ss + dur], 'hits': hits}
    print(f'\n== {slug}  ({use})  {ss}-{ss + dur}s')
    for h in hits: print(f"  {h['t']:5.2f}s  {h['kind']:13s} x{h['strength']:<5} {h['centroid_hz']:5d}Hz  decay {h['decay_s']}s")
json.dump(report, open(f'{OUT}/report.json', 'w'), indent=1)
for slug, r in report.items():
    shots = [f'{OUT}/{h["frame"]}' for h in r['hits']]
    if shots:
        ins = sum([['-i', s] for s in shots], [])
        n = len(shots)
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y'] + ins + ['-filter_complex', ''.join(f'[{i}]scale=320:180[v{i}];' for i in range(n)) + ''.join(f'[v{i}]' for i in range(n)) + f'hstack={n}' if n > 1 else 'null', f'{OUT}/sheet_{slug}.jpg'])
print('sheets in', OUT)
