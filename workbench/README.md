# Cut Index

A private creative research desk for one owner. Study a rights-cleared short film, compare its dated interaction counts with comparable posts, and export a testable brief with timecoded evidence. No subscriptions, publishing jobs, remote models, scraping, or account credentials are needed. A saved link is not a downloaded video. A relative outlier is not evidence of sales or of what caused its performance.

## Run locally

From the **directory containing `workbench/`** (the repository root or extracted source bundle). Use Linux or macOS, Python 3.11+, FFmpeg with `libx264`, and ffprobe. On Windows use WSL2; native Windows is not supported. The tested environment was Ubuntu with Python 3.12. For Ubuntu, the system packages are `python3-venv` and `ffmpeg`; on macOS install Python and FFmpeg via your normal package manager.

**Quick start:** `bash workbench/start-demo.sh` installs the Python requirements into a project-local virtual environment, seeds original demonstration videos, and starts the loopback server. Or do the same steps yourself below.

```sh
python3 -m venv workbench/.venv
. workbench/.venv/bin/activate
python -m pip install -r workbench/requirements.txt
ffmpeg -version
ffprobe -version
python -m workbench.app --data "$HOME/.local/share/cut-index-demo" seed
python -m workbench.app --data "$HOME/.local/share/cut-index-demo" serve
```

Open **http://127.0.0.1:7361** on the same machine. The seed command creates 12 original short films, decodes their 36 shot samples and adds **invented** performance snapshots; it does not contact either platform. Stop with Ctrl+C. Run `serve` again with the same `--data` to resume. For your own separate empty library omit `seed` and use a different `--data` path. `CUT_DATA` is the corresponding environment default. Keep data outside git and outside public or automatically shared folders. No files are published by this app.

## First study: upload → rank → brief

1. Open **Aperture / 01**. In the seeded library its 1,300 invented interactions on 10,000 views give a 13% interaction rate. **Performance** compares it to five other TikTok studies, not the Instagram posts. Examine the cohort and the source/date before calling it interesting.
2. Make a new original practice asset from the same source code, in a new directory:
   ```sh
   python -m workbench.practice "$HOME/cut-index-practice"
   ```
   This prints a publication date and creates an MP4 and a **simulated** metrics CSV. Run shortly after seeding so the practice snapshot is comparable.
3. **Add video → Upload file**: choose `relay-color-study.mp4`; use title *Relay color study*, platform **TikTok**, account **Form Bureau**, the printed publication date, and rights basis *Original generated practice video*. **Check Synthetic practice record**. Choose retention and submit. The app queues the job and refreshes after processing. Three estimated segments should appear. Nothing leaves the machine.
4. Copy the new record ID from the inspector into `practice-metrics.csv` in place of `REPLACE_WITH_RECORD_ID`. **Import metrics**. The study now has a dated, simulated 11.2% rate (1,120 actions / 10,000 views) and six comparable peers in a freshly seeded workspace. Before the import it had frames, **not** a score.
5. Select a shot thumbnail to play at its start. In **Evidence** edit a role and note: e.g., describe what changes at the first cut. Call a shot *proof* or *CTA* only if the footage supports it; *unassigned* is a valid result. Save evidence. In **Review**, enter a hypothesis and a one-variable next test; mark reviewed and save. **Download brief** exports chronology, measurements, peer references, limitations and your proposed test.
6. For a real study, repeat with your own authorized media and cumulative counts in the separate owner library. Use consistent account labels, traffic mix and metric definitions. A public link alone produces a **metadata** record, never fetched. To attach a file later, upload the MP4 with the same post permalink. A local export/authorized original is still required after an API sync.

### Owner CSV

UTF-8, exactly these six headers. The UI downloads an example. Use UTC dates (`YYYY-MM-DD`); blank means unknown, zero means measured zero. A partially known snapshot can be stored but may not be rankable.

```csv
id,observed,views,likes,comments,shares
REPLACE_WITH_RECORD_ID,2026-12-08,10000,1020,40,60
```

Each row is cumulative as of observation, **not** a daily delta. The CSV is one transaction: invalid rows roll back that file. Reimporting identical rows is safe. A conflicting value for the same post, day and source is rejected rather than silently overwriting evidence. Supply a new dated observation for a later reading. A record's latest dated snapshot is used as a whole; ties use most recently added source, never a mixture of counters. The operator is responsible for raw export provenance and authorization; keep the original export privately. There is no automatic measurement of views.

### Optional account metadata

Read [PLATFORMS.md](PLATFORMS.md) **before connecting**. With an already authorized token provided privately through the process environment:

```sh
python -m workbench.app --data "$HOME/.local/share/cut-index-owner" sync instagram --rights "My authorized professional account"
```

`sync tiktok` is the equivalent for an eligible TikTok integration. These are bounded, read-only, first-page metadata adapters, not a hosted OAuth app. TikTok's app review rules exclude private/personal apps. Instagram Login here targets professional accounts, and its basic media fields do not supply views/shares. Without real access the tested path is file + CSV; mocked connector tests are not live verification. CLI imports commit per record; if a row fails, earlier completed records remain, and repeating identical imports is safe.

## How the pieces fit

| Component | Read it to learn |
|---|---|
| `static/index.html`, `app.js`, `style.css` | Same-origin dashboard, filters, forms, local player, editable roles, explicit hypothesis and next test. No frontend build or remote resources. |
| `app.py` | Flask routes, Waitress on IPv4 loopback, worker lifecycle, CLI, Markdown export. A single worker claims jobs from SQLite. |
| `store.py` | Rights and date validation, generated IDs, duplicate matching, ownership of file paths, atomic CSV writes, review persistence and retention. |
| `media.py`, [MEDIA.md](MEDIA.md) | Bounded FFmpeg decoding, visual transitions, mean frame change, actual frame samples, audio presence/levels and limitations. |
| `ranking.py`, [RANKING.md](RANKING.md) | Leave-one-out peer selection, rate, median-relative score, robust outlier guards and abstention. |
| `connectors.py`, [PLATFORMS.md](PLATFORMS.md) | Explicit optional tokens, fixed official APIs, counters, scopes, access and terms. |
| `demo_media.py`, `practice.py` | Drawing and encoding original fixture films. No collected social-media clips. |

**Follow one request:** `POST /api/videos` validates fields, creates a `queued` row and moves the upload into its ID directory. The worker atomically claims the row as `processing`. Successful decode stores measured evidence and marks it `ready`; invalid input records `failed` with a safe reason. A link without media is `metadata`. Restart requeues interrupted work; only one server/seed process may claim a data directory. A review is separate from processing status. Failures don't count as successful analyses. For unsupported media, delete the failed entry after checking the reason and reupload a compatible, rights-cleared H.264 MP4.

**Storage dictionary**

| Location / fields | Meaning |
|---|---|
| `index.sqlite3` / `videos.id`, `external_id`, `digest`, `url` | Random local post ID; optional provider post ID; SHA-256 of file bytes; canonical platform permalink (credit only). Repeat byte-identical upload or same post URL/provider ID matches a record. Conflicting known media/post attribution is rejected, not merged. No perceptual duplicate detection. |
| `platform`, `account`, `title`, `published`, `synthetic` | Owner/API attribution, publication date and real vs simulated cohort boundary. A synthetic post never provides evidence for a real post's score. |
| `rights`, `expires` | Operator's permission basis and UTC expiry date, default 30 days (demo seed 90). These fields record a claim, not proof of a license. |
| `status`, `error`, `analysis` | Worker state, failure reason, JSON duration/audio/gaps and shot array. Each shot has seconds `[start,end)`, JPEG basename, measured observation, editable role/note. The final boundary is video duration. |
| `transcript`, `hypothesis`, `next_test`, `reviewed` | Optional verbatim owner-supplied text (not verified or automatically aligned); interpretation and next experiment; explicit human review flag. |
| `snapshots` | `video_id`, UTC observation date, provenance (`Owner CSV`, provider API or `Synthetic fixture`), nullable cumulative integer counters, insertion sequence. Referenced rows cascade on delete. |
| `<id>/source.mp4`, `<id>/frames/*.jpg` | Local source bytes and derived stills. Served only through checked asset routes for ready, unexpired records. |
| Computed API fields | `rate`: actions per view; `score`: multiple of peer median; `cohort_n`: other eligible posts; `outlier`, `reason`, `confidence`: triage signals. Detail includes comparator records. See the methodology for thresholds. |

**Private operation.** The service has no multi-user login: do not bind it to a LAN/public interface, open a standard/public tunnel, or accept unknown uploads. Use local OS permissions and updated FFmpeg. The owner can access private data via their local process; CSRF and Host checks are not a substitute for authentication. Keep a backup only where permitted: stop the server and copy the whole data directory. Delete a video in **Review** to remove the row, snapshots, source and stills. Expiry hides the record/asset and the running worker periodically purges it; while the app is stopped, bytes remain until next startup. Separately delete exports, original files and backups. No secure-erasure guarantee for SSDs or snapshots.

### Tests and next exercises

```sh
python -m unittest discover -s workbench -v
```

`test_ui_race.py` drives the dashboard in a local Chromium and is skipped unless `pip install -r workbench/requirements-dev.txt` has been run and `chromium` or `google-chrome` is on `PATH`. It delays a detail response after a save, selects another video meanwhile, and checks that the late response cannot take over the inspector, where a save or delete would then hit the wrong record.

`test_workbench.py` follows a real generated upload through the API, FFmpeg processing, six-row CSV, rank, evidence review, brief, dedupe and deletion. Other tests cover signal extraction, cohort abstention and mocked API responses. To learn by changing it:

- Vary one shot transition and rerun `test_media.py`. Which missed cuts and false positives does the 5 Hz sampling grid permit?
- Change a snapshot's age or remove its denominator in a copy of `test_ranking.py`. Explain **why the score disappears** before changing a threshold.
- Introduce paid/organic provenance as an explicit cohort key before mixing boosted and organic posts. Add a regression test proving they cannot be peers.

Not implemented: semantic video understanding, speech/OCR, model uploads, conversion attribution, automated downloads, campaign generation, publishing or ad buying. For larger libraries, move ranking off the read path (currently quadratic), add schema migrations and authenticated roles before hosting, and run decoders in isolated resource-limited workers. For more platform metrics, verify eligibility, scopes, retention and definitions first; do not substitute zeros for unavailable data.
