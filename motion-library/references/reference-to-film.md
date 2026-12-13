# From references to a finished film (the X "2.7" workflow)

This is how the X "2.7" spec ad was made from the reference library, end to end, including what the owner corrected along the way. It's a 45 s Blender film, working files in `~/Desktop/x-ui-spec-ad/blender/xfilm/`. Use it as the default way to turn references into a film. Each step names the tool or file that did the job.

## 1. Pick references by beat, not by brand

1. **Write the story first in plain text**, one line per beat (hook → proof → feature → feature → payoff → end card). The owner approves the text before anything is built. Answer questions in text when asked to.
2. **For each beat, find the reference that already solves that motion problem.** Search the whole library, not just the clips you already know:
   - `technique-families.md` lists about 82 videos by technique, with timestamps.
   - The local `videos/` folder holds the downloaded ones.
   - Fetch any missing ones with `scripts/fetch.sh` (zsh needs `${=pair}` to split "slug url" pairs).
3. **Make a ripomatic before building anything.** Cut the chosen reference windows together in story order using `scripts/make_ripomatic.py` (`python3 scripts/make_ripomatic.py -L ~/brain/motion-library ripomatic/shots.txt ripomatic/ --audio assets/audio/bg_track.wav`). It validates shot bounds, normalizes every clip to 1080p 30fps with `setpts=PTS-STARTPTS` (preventing frozen keyframes), verifies motion variance, and outputs `ripomatic.mp4` + `ripomatic_sheet.jpg`. The owner reacts to the ripomatic, not to a description.
4. **When the owner hands you a recording of the real product** (a screen recording of the real UI), it overrides your rebuild. Study it frame by frame and match its behaviour:
   - the X photo carousel is a horizontal strip with the next photo peeking, ‹ › buttons and position dashes;
   - the Chat dock floats bottom-right with a Grok button above it.

## 2. Study each reference frame by frame

- Pull 6–10 fps frames over the exact window (`ffmpeg -ss … -t … -vf fps=…,tile=…`) and **measure**:
  - the object's share of the frame width;
  - where it sits;
  - camera height and lens feel (front-on, level, long lens = no keyboard visible);
  - hold lengths;
  - easing.
- Write what you measured before building. A typical miss: the Apple laptop shot is dead front-on at eye level with the lid at 48% of the frame width, and our first versions looked down at the keyboard.
- Compare side by side (reference | ours) at the same frames before calling a shot done.

**When a feature rearranges existing material, let the eye follow one item through the change.** In [Cinetic Films’ independent Writing Tools study](https://leonxlnx.github.io/cinetic-films/Apple-Writing-Tools.mp4#t=25,32), the important words are already readable inside the paragraph. The surrounding prose peels away; those words become the list. Two attractive screenshots dissolved together would show the endpoints but lose where the result came from.

Try it with a different operation: on a dispatch board, an operator sorts a queue by urgency. Hold the queue long enough to find ticket **K-27** in third place. Move that same ticket layer into first place as its neighbours make room; keep its ID readable, then hold the settled order. Use the product’s actual sort order. If the real UI jumps instantly, stage the travelling ticket as an explanatory insert, not as a purported recording of the interaction.

Test the cut without narration at delivery size: can you identify the first ticket after sorting **and point to where it started**? If you can answer only the first half, delay the camera move or separate crossing rows so the ticket never disappears. Skip this move when the output is genuinely new; don’t invent an input match.

## 3. Build assets first, separately, from real sources

- **Devices:** real models (iPhone 14 Pro, MacBook Pro 14 glb), recoloured in the shader:
  - graphite phone: HueSaturation on the base texture;
  - space-black laptop: multiply plus lower metallic, so grazing Fresnel doesn't turn the deck silver.
  - A laptop lid can be opened to exactly vertical by parenting the lid meshes to a hinge empty.
- **UI:** rebuild the real UI as HTML with the brand font and render it with headless Chrome. Each state is one screenshot, and a state machine in the URL hash drives typing, sent, dots and reply. Real icons come from the style pack. Never draw UI with code primitives.
- **Photos and logos:** from the sources the owner names (Pinterest, Pexels portraits, Simple Icons for brand logos). If a site needs a login, ask the owner to sign in in the browser pane. Don't go round the login.
- **Privacy:** before using a recording, cut out DMs, notifications and anything that isn't the owner's (a bank SMS screenshot was in one). Use only the owner's own feed and posts.

## 4. Stage everything in Blender (one script per scene)

- One `sceneN.py` per beat, rendered headless (`blender -b --python sceneN.py -- out.mp4 all`). Test with a few still frames (`-- out_ 30,60,90`) and read the stills before any full render.
- Type and UI go on emissive planes (image sequences for typing and state changes).
- Use `DITHERED` blend for anything that must hold depth of field, and `BLENDED` for soft shadows.
- Camera: lens shift keeps a level camera, so verticals stay straight. Motion blur is on (`motion_blur_shutter` 1.2–1.3 on spins and swipes).
- **Shared finishing helpers** (`xfx.py`):
  - `sweep()`: the gradient text reveal, left to right with an X-blue leading edge, used on every line;
  - `retime()`: scales every keyframe and remaps image sequences, so a scene can be slowed or sped on the beat.
- Render on the Omen when it's reachable (pull worker + token transfer server). Otherwise render on the Mac, and check the network first: an IP change silently breaks the link.

## 5. Transitions: every seam is a move, never a cut

| Seam type | Build |
|---|---|
| Drop and rise | The camera travels down out of scene A; scene B's camera starts above and comes down, so the new elements rise in. Same direction on both sides. |
| Spin | Scene A orbits or turns 90° to edge-on at the cut; scene B starts edge-on and turns in. Add motion blur. |
| Built → real | A gradient light band sweeps the screen and leaves the real recording behind it (`make_s3` screens). |
| Hard hand-offs | A full-screen gradient wipe (`make_wipe.py`: an X-blue → white band, the next clip revealed behind it) on top of the camera turn, or an `xfade=hblur` dissolve of 0.4 s. |
| Chip → button | The bar collapses into its chip in place, then the chip expands into the button in the same spot. The camera holds; it moves only after the action has landed. |

## 6. Pace: readable first, then on the beat

- Measure the music's tempo (`scripts/beat_grid.py`; here 131 BPM, one beat every 0.458 s). Author scenes in whole beats and land cuts on beats.
- **The owner rejected "fit it into 30 s" when it made beats unreadable.** Readable wins: 40–45 s was fine. Slow one beat at a time with `retime()`.
- One action at a time. Don't overlap the morph, the click and the camera move: the chip expands → the click → *then* the camera moves.
- Typing runs at about one letter per frame, with a real key sound per letter.

## 7. Sound: take it from the references

See `sound-from-references.md`. In short: scan each reference window, pair every hit with what's on screen at that moment, then give our matching event the same kind of sound at the same moment. Typing is loud, with the music dipping under it.

## 8. Assemble, check, deliver

- An assembly script joins the scenes (wipes and dissolves at the seams) and builds the full mix (`sfx_mix.py`), then muxes. Always run ffmpeg with `-nostdin` in background jobs: without it, a background mix hung for hours.
- Check every cut with an EBU R128 reading (aim for about −15 LUFS, peak −1.5 dBFS) and a contact sheet of the whole film, then look at the sheet before sending.
- Never render unless the owner asked for it. Show stills first, then the render once asked.
- To deliver 4K, upscale the final 1080p cut with Lanczos to 3840×2160 and say it's an upscale. A native 4K render means re-rendering every scene.

## Owner corrections from this film (rules)

1. Keep the proportion they liked. Don't zoom out to make room; move the object instead (shift the phone right or low).
2. A black phone on black needs steady rim light the whole time, not only during spins.
3. Replace redundant beats: the laptop must not repeat the phone's line. Show something new (the real recording).
4. A screen-filling photo backdrop did not work. A half phone low in frame with a curved image wall behind it did.
5. Grok has to *do* something readable: a reply under the post in big type, typed out, not a bot animation.
6. Logo intros: build from the logo's own geometry (hairlines → strokes swell → the gap stays). Glows and generic light streaks were rejected.
7. Swipe sounds should be smooth and soft (a short organic swish), not card flicks.
