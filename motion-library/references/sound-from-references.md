# Sound from references: same event, same kind of sound

Rule: every sound effect needs a cause you can see on screen. To pick *which* sound, look at what the references play on the same kind of event and match it. This was the X "2.7" method (owner direction, 2026-11-27).

## 1. Scan the reference windows

`scripts/scan_sfx_refs.py` takes a list of `slug start duration use` lines and does this for each window:
- detects hits (spectral-flux onsets);
- tags each hit with a rough kind from its spectrum and decay (`tick/click`, `pop/tap`, `thump/boom`, `whoosh/swish`, `chime/tonal`, `hit/swell`);
- saves the frame at every hit, plus one contact sheet per reference.

```
python scripts/scan_sfx_refs.py refs.txt out_dir      # refs.txt lines: framer-assemble 1.8 4.0 page assembles
```

These are whole mixes, so music and effects can't be separated. **Pair each hit with its frame:** a hit that lines up with a visible event is an effect, and a regular one on the beat is probably the music. The X ref recording had no audio track at all, so its event borrowed the nearest sibling reference's sounds.

## 2. Build the event map (what the references taught us)

| Event on screen | What the references play | Our sound |
|---|---|---|
| A pull-back reveal | Google Pixel: a long low swell | Low subby whoosh |
| A turn finishing / a title landing | Google: a whoosh, then a soft thump | Swoosh + thunk |
| Text typing | Google: a short tonal tick per letter; Framer: soft | A real key press per letter, loud, music dipped |
| A UI click or tap | Google click, Notion tap: a short dry hit | Mouse click / analog UI button |
| Chart axis and labels appearing | OpenAI bars: soft tonal ticks | Digital tick, quiet |
| Bars rising / a value snapping | OpenAI: a whoosh, then a hard hit on the payoff | Slide → thunk + pop |
| Blocks or cards landing | Framer: a pop per card | Bubble or punchy pop, staggered |
| A word or style change | Apple Creator: a short swish per change | Short swoosh |
| A carousel or slot rolling | Slack pill: a swish per item, a pop on landing | Swish per word, pop on the last |
| Swipes through photos | Figma: soft hits (owner: make it smooth and watery) | Short faded organic swish |
| A chat message sends / a reply lands | OpenAI chip: a soft tonal pop | Bubbly UI select / bubble pop |
| A white or full-screen flood | AirPods: airy swell into a low thump | Low whoosh + thunk |
| Logo strokes forming | Notion: a hit on the open | Swooshes for the slashes, swell for the stroke, thunk + pop on the lock |
| Every seam (drop, spin, wipe) | Google turn whoosh | A swoosh on the move |

## 3. Place cues in scene time, not in film time

- Write each cue in the scene's own frame numbers: `put('thunk', t('s6', 156), -6)`.
- A `t(scene, frame)` helper maps scene frames through the same retime factors and seam overlaps that the picture uses, so a retime never knocks sound off picture.
- Typing goes through `typed(scene, first_frame, n_letters)`. It places one randomised key per letter (with the odd skipped key), and it records the window so the music ducks under it by about 45%.

## 4. Mix to the premium-sound numbers

- Music bed: start the track on a beat (find it with `scripts/beat_grid.py`), sitting under the effects.
- The product's own audio, such as the race clip, plays full while it fills the frame. It goes small and band-limited ("from the phone") once it's inside the UI, then fades.
- Read the final mix with `ffmpeg -af ebur128=peak=true`: about −15 LUFS integrated, −1.5 dBFS peak. The first X mix hit −9 LUFS because the song was too hot, and nothing could be heard over it.
- Sources: Sonniss GDC (lossless), the owner's Epidemic pack, and real recordings (CC0 keyboard). Nothing synthesised and nothing pitch-shifted. If the sound library connector has expired, say so and use the closest real recording.

## 5. Hand-off

Keep a `SFX_PLAN.md` next to the film that maps each event → reference → file. The owner asks where sounds came from.
