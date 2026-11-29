# Full-screen gradient wipe between two clips (X "2.7" film). usage: python gradient_wipe.py <clip_a> <clip_b> <frames> <out.mp4>
# behind the band is the next clip, ahead of it the previous one. Both clips keep their own camera turn underneath.
# usage: python make_wipe.py <clip_a> <clip_b> <frames> <out.mp4>   (numpy + ffmpeg; 1920x1080 @30)
import subprocess, sys, numpy as np
A, B, N, OUT = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
W, H = 1920, 1080


def frames(path, first, n):
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True).stdout)
    ss = max(0.0, dur - n / 30.0) if first == 'tail' else 0.0
    raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-ss', f'{ss:.4f}', '-i', path, '-frames:v', str(n), '-vf', 'fps=30,scale=1920:1080',
                          '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    a = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3).astype(np.float32)
    return a[:n] if len(a) >= n else np.concatenate([a, np.repeat(a[-1:], n - len(a), 0)])


fa, fb = frames(A, 'tail', N), frames(B, 'head', N)
X = np.arange(W, dtype=np.float32)[None, :, None]
BLUE = np.array([29, 155, 240], np.float32); WHITE = np.array([255, 255, 255], np.float32)
BAND = 520
p = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '30', '-i', '-',
                      '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', OUT], stdin=subprocess.PIPE)
for i in range(N):
    u = (i + 0.5) / N; u = u * u * (3 - 2 * u)
    edge = -BAND + u * (W + 2 * BAND)                       # leading edge of the band
    behind = np.clip((edge - BAND * 0.5 - X) / (BAND * 0.25), 0, 1)   # 1 = next clip
    im = fa[i] * (1 - behind[0]) + fb[i] * behind[0]
    d = (edge - X) / BAND                                   # 0 at the leading edge .. 1 at the trailing edge
    inside = ((d >= 0) & (d <= 1)).astype(np.float32)
    glow = inside * np.clip(np.sin(np.clip(d, 0, 1) * np.pi), 0, 1) ** 0.8
    col = WHITE * (1 - np.clip(d * 1.6, 0, 1)) + BLUE * np.clip(d * 1.6, 0, 1)
    im = im * (1 - glow[0] * 0.92) + col[0] * glow[0] * 0.92
    p.stdin.write(np.clip(im, 0, 255).astype(np.uint8).tobytes())
p.stdin.close(); p.wait(); print('wipe', N)
