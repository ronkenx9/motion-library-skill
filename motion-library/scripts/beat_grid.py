# Beat grid of a music window: tempo by onset autocorrelation, phase by best fit; prints BPM, beat length, first beat and beat times.
# usage: python beat_grid.py <audio> [start_s] [dur_s]   (numpy + ffmpeg). Start the bed at start_s + phase so beat 1 lands on frame 1.
import subprocess, numpy as np
import sys
if len(sys.argv) > 3 and float(sys.argv[3]) < 30: print('note: windows under 30 s give less reliable tempo')
if len(sys.argv) < 2: sys.exit('usage: beat_grid.py <audio> [start_s] [dur_s]')
SONG = sys.argv[1]; START = sys.argv[2] if len(sys.argv) > 2 else '0'; DUR = sys.argv[3] if len(sys.argv) > 3 else '40'
SR, HOP, N = 22050, 256, 1024
y = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-ss', START, '-t', DUR, '-i', SONG, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32)
w = np.hanning(N); n = 1 + (len(y) - N) // HOP
S = np.log1p(10 * np.abs(np.stack([np.fft.rfft(y[i * HOP:i * HOP + N] * w) for i in range(n)])))
fl = np.concatenate([[0], np.maximum(0, np.diff(S, axis=0)).sum(1)]); fl -= fl.mean()
fps = SR / HOP
ac = np.correlate(fl, fl, 'full')[len(fl) - 1:]
lo, hi = int(fps * 60 / 180), int(fps * 60 / 95)   # 95-180 BPM: avoids locking onto a 2/3 or 1/2 multiple
lag = lo + np.argmax(ac[lo:hi]); bpm = 60 * fps / lag
# refine around lag with parabolic fit
a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]; lagf = lag + 0.5 * (a - c) / (a - 2 * b + c); bpm = 60 * fps / lagf
period = lagf / fps
best = max(np.arange(0, period, 0.005), key=lambda ph: sum(fl[int((ph + k * period) * fps)] for k in range(int(38 / period)) if int((ph + k * period) * fps) < len(fl)))
print('BPM', round(bpm, 2), 'beat', round(period, 4), 's  phase', round(best, 3))
print('beats', [round(float(best + k * period), 3) for k in range(0, 80)])
