"use strict";
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const paths = {
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  plus: "M12 5v14M5 12h14",
  x: "m6 6 12 12M18 6 6 18",
  sliders: "M3 7h5m4 0h9M3 17h10m4 0h4M8 4v6m9 4v6",
  film: "M3 5h18v14H3zM7 5v14m10-14v14M3 9h4m-4 6h4m10-6h4m-4 6h4",
  trend: "m3 17 6-6 4 4 8-10m-7 0h7v7",
  check: "m5 12 4 4 10-11",
  layers: "m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5",
  play: "m8 5 11 7-11 7z",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  clock: "M12 7v5l4 2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0",
  download: "M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4",
};
const icon = (k) =>
  `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`;
$$("[data-icon]").forEach((i) => (i.outerHTML = icon(i.dataset.icon)));
const safeURL = (s, local = true) => {
  try {
    if (!s) return "";
    const u = new URL(s, location.origin);
    return /^https?:$/.test(u.protocol) &&
      (!local || u.origin === location.origin)
      ? esc(u.href)
      : "";
  } catch {
    return "";
  }
};
const img = (src, alt = "") =>
  safeURL(src) ? `<img alt="${esc(alt)}" src="${safeURL(src)}">` : icon("film");
const num = (x) => (x == null ? "—" : Number(x).toLocaleString());
const lift = (x) => (x == null ? "—" : Number(x).toFixed(2) + "×");
const pct = (x) => (x == null ? "—" : (100 * x).toFixed(2) + "%");
const time = (s, precise = false) =>
  s == null
    ? "—"
    : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}${precise ? "." + Math.floor((s % 1) * 10 + 1e-7) : ""}`;
const state = {
  videos: [],
  selected: null,
  video: null,
  queue: "all",
  tab: "Evidence",
  ticket: 0,
  dirty: false,
};
const apiPath = (id) => "/api/videos/" + encodeURIComponent(id);
async function api(path, method = "GET", body) {
  const h = method === "GET" ? {} : { "X-Cut-Index": "1" };
  if (body && !(body instanceof FormData)) {
    h["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  const r = await fetch(path, { method, headers: h, body });
  let j;
  try {
    j = await r.json();
  } catch {}
  if (!r.ok) throw Error(j?.error || `Request failed (${r.status})`);
  return j;
}
let toastTimer, pollTimer;
function toast(msg) {
  $("#notice").textContent = msg;
  $("#notice").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#notice").hidden = true), 3500);
}
function totals() {
  const v = state.videos;
  $("#stats").innerHTML = [
    ["Indexed videos", v.length, "film"],
    ["Outliers", v.filter((x) => x.outlier).length, "trend"],
    ["To review", v.filter((x) => !x.reviewed).length, "layers"],
    ["Reviewed", v.filter((x) => x.reviewed).length, "check"],
  ]
    .map(
      ([label, n, k]) =>
        `<div class="metric"><span class="metric-label">${label.toUpperCase()}</span><strong>${String(n).padStart(2, "0")}</strong><span class="metric-icon">${icon(k)}</span></div>`,
    )
    .join("");
}
function visible() {
  let q = $("#search").value.trim().toLowerCase(),
    p = $("#platform").value;
  return state.videos.filter(
    (v) =>
      (p === "All platforms" || p === v.platform) &&
      `${v.title} ${v.account}`.toLowerCase().includes(q) &&
      (state.queue === "all" ||
        (state.queue === "outliers" ? v.outlier : !v.reviewed)),
  );
}
function rows() {
  let vs = visible();
  $("#queue").innerHTML =
    vs
      .map(
        (v) =>
          `<button class="queue-row" data-id="${esc(v.id)}" aria-current="${state.selected === String(v.id)}"><span class="rank">${String(state.videos.indexOf(v) + 1).padStart(2, "0")}</span><span class="thumb">${img(v.thumb)}</span><span class="row-info"><b>${esc(v.title)}</b><small>${esc(v.account)} · ${esc(v.platform)}</small></span><span class="row-score">${lift(v.score)}</span></button>`,
      )
      .join("") ||
    `<div class="empty">${state.videos.length ? "No matching videos. Adjust your filters." : "Your queue is empty. Add a video to start."}</div>`;
  $$("[data-q]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.q === state.queue)),
  );
}
async function load({ initial = false, selectId } = {}) {
  clearTimeout(pollTimer);
  const j = await api("/api/videos");
  state.videos = [...j.videos].sort(
    (a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity),
  );
  $("#dataset").textContent = j.demo ? (state.videos.every(v => v.synthetic) ? "SYNTHETIC DEMO" : "MIXED LIBRARY · INCLUDES DEMOS") : "OWNER WORKSPACE";
  totals();
  rows();
  let selected = selectId ?? state.selected;
  if (!state.videos.some((v) => String(v.id) === String(selected)))
    selected = state.videos[0]?.id;
  if (
    selected != null &&
    (initial ||
      selectId != null ||
      String(selected) !== state.selected ||
      (!state.dirty && ["processing", "queued"].includes(state.video?.status)))
  )
    await selectVideo(String(selected));
  else if (selected == null) {
    state.selected = null;
    state.video = null;
    $("#detail").innerHTML =
      '<div class="empty">Select an indexed video to inspect its evidence.</div>';
  }
  if (state.videos.some((v) => ["queued", "processing"].includes(v.status)))
    pollTimer = setTimeout(() => load().catch((e) => toast(e.message)), 2500);
}
async function selectVideo(id) {
  const ticket = ++state.ticket;
  state.selected = id;
  state.video = null;
  state.dirty = false;
  state.tab = "Evidence";
  rows();
  $("#detail").textContent = "Loading evidence…";
  try {
    const data = await api(apiPath(id));
    if (ticket !== state.ticket) return;
    state.video = data;
    detail();
  } catch (e) {
    if (ticket === state.ticket) $("#detail").textContent = e.message;
  }
}
async function refreshDetail(id) {
  const ticket = ++state.ticket;
  const data = await api(apiPath(id));
  if (ticket !== state.ticket || state.selected !== id || state.dirty) return;
  state.video = data;
  detail();
}
function detail() {
  const v = state.video;
  if (!v) return;
  $("#detail").innerHTML =
    `<div class="detail-head"><h2>${esc(v.title)}</h2>${v.outlier ? `<span class="badge positive">${icon("trend")} OUTLIER</span>` : ""}</div><div class="detail-sub"><span class="pill">${esc(v.platform)}</span><b>${esc(v.account)}</b><span>·</span><span>${esc(v.published || "No publish date")}</span><span class="record-id" title="Video ID">ID: ${esc(v.id)}</span>${v.synthetic ? "<span>· Demo</span>" : ""}</div>
<figure class="stage">${v.thumb ? img(v.thumb, `Preview of ${v.title}`) : !v.media ? `<span>${esc(v.status === "metadata" ? "Linked reference · No media" : "No preview available")}</span>` : ""}${v.media ? `<button class="play" id="play" aria-label="Play video">${icon("play")}</button>` : ""}<span class="film-label">FIG. ${String(state.videos.findIndex((x) => String(x.id) === state.selected) + 1).padStart(2, "0")} / SOURCE</span>${v.duration != null ? `<span class="film-label time">${time(v.duration)}</span>` : ""}</figure>
<div class="ins-tabs" aria-label="Inspector views">${["Evidence", "Performance", "Review"].map((t) => `<button data-tab="${t}" aria-pressed="${t === state.tab}">${t}</button>`).join("")}</div><div id="pane"></div>`;
  pane();
}
const roles = ["unassigned", "hook", "body", "proof", "CTA"];
function evidence(v) {
  return `<div class="section-title"><h3>Shot breakdown</h3><span class="small-mono">${String(v.shots?.length || 0).padStart(2, "0")} SHOTS</span></div><p class="sub">Measured frames in order. Select a still to play from its start; roles are suggestions until reviewed.</p>${v.status !== "ready" ? `<div class="rule-note">${esc({ metadata: "Link saved as metadata only. No video frames were captured.", queued: "Queued for analysis.", processing: "Processing source media…", failed: `Analysis failed: ${v.error || "Unable to read this source."}` }[v.status] || v.status)}</div>` : ""}
<form id="evidence-form">${(v.shots || []).map((s, i) => `<article class="shot"><button type="button" class="seek-shot" data-seek="${Number(s.start)}" aria-label="Play from ${time(s.start,true)}">${s.frame ? img(s.frame, "Frame " + (i + 1)) : icon("film")}</button><div><div class="small-mono">${time(s.start, true)} – ${time(s.end, true)} &nbsp; / &nbsp; ${esc(s.role || "UNASSIGNED").toUpperCase()}</div><p>${esc(s.observation || "No visual observation recorded.")}</p>${s.note ? `<p class="muted">${esc(s.note)}</p>` : ""}<details><summary>Edit role &amp; note</summary><div class="fields"><label>Role<select name="role">${roles.map((r) => `<option ${r.toLowerCase() === String(s.role || "unassigned").toLowerCase() ? "selected" : ""}>${r}</option>`).join("")}</select></label><label>Evidence note<textarea name="note" maxlength="1600">${esc(s.note)}</textarea></label></div></details></div></article>`).join("")}${v.shots?.length ? '<div class="actions"><button>Save evidence</button></div>' : ""}</form><div class="block"><h3>Source notes</h3><p class="bodytext">Audio: ${esc(v.audio || "No audio evidence recorded.")}</p>${v.transcript ? `<details><summary>Owner-supplied transcript · not time-aligned</summary><p class="bodytext pre">${esc(v.transcript)}</p></details>` : ""}${(v.gaps || []).map((x) => `<p class="bodytext muted">${esc(x)}</p>`).join("")}</div>`;
}
const fact = (k, x) =>
  `<div><span class="small-mono">${esc(k.toUpperCase())}</span><b>${esc(x ?? "—")}</b></div>`;
function performance(v) {
  let m = v.metrics;
  return `<div class="section-title"><h3>Cohort comparison</h3></div><div class="fact-grid block">${fact("Relative lift", lift(v.score))}${fact("Interactions / views", pct(v.rate))}${fact("Other peers", num(v.cohort_n))}${fact("Confidence", v.confidence)}</div><p class="rule-note">${esc(v.reason || "No comparison available yet.")}</p><p class="bodytext muted">Rate = (likes + comments + shares) ÷ views. Lift is relative to the median of comparable posts, not revenue or causal impact.</p>${v.comparators?.length ? `<details><summary>Comparable posts (${v.comparators.length})</summary>${v.comparators.map(p => `<p class="bodytext">${esc(p.title)} · ${pct(p.rate)} · ${esc(p.observed)}</p>`).join("")}</details>` : ""}<div class="section-title"><h3>Latest snapshot</h3></div>${m ? `<div class="fact-grid block">${["views", "likes", "comments", "shares", "observed", "source"].map((k) => fact(k, typeof m[k] === "number" ? num(m[k]) : m[k])).join("")}</div>` : '<p class="bodytext muted">No metrics recorded. Import an owner-provided CSV to compare performance.</p>'}<details><summary>Snapshot history (${(v.snapshots || []).length})</summary>${(v.snapshots || []).map((s) => `<p class="bodytext">${esc(s.observed)} · ${esc(s.source)} · ${num(s.views)} views · ${num(s.likes)} likes · ${num(s.comments)} comments · ${num(s.shares)} shares</p>`).join("")}</details>`;
}
function review(v) {
  return `<div class="section-title"><h3>Owner review</h3><span class="badge">${v.reviewed ? "REVIEWED" : "TO REVIEW"}</span></div><p class="sub">Separate what you observed from what you want to test.</p><form id="review-form" class="fields block"><label>Creative hypothesis<textarea name="hypothesis" maxlength="3000">${esc(v.hypothesis)}</textarea></label><label>Next test<textarea name="next_test" maxlength="3000">${esc(v.next_test)}</textarea></label><div><label class="check-label"><input type="checkbox" name="reviewed" ${v.status === "ready" ? "" : "disabled"} ${v.reviewed ? "checked" : ""}>Mark as reviewed</label></div><div class="actions"><button class="accent">Save review</button><a class="btn" href="${apiPath(v.id)}/brief" download>${icon("download")} Download brief</a></div></form><div class="section-title"><h3>Source record</h3></div><div class="fact-grid block">${fact("Video ID", v.id)}${fact("Retention expiry", v.expires)}${fact("Rights / permission", v.rights)}${fact("Status", v.status)}</div>${safeURL(v.url, false) ? `<p class="bodytext"><a href="${safeURL(v.url, false)}" target="_blank" rel="noopener noreferrer">Open source link ↗</a></p>` : ""}<button id="delete" class="warn">Delete video</button>`;
}
function pane() {
  const v = state.video;
  $("#pane").innerHTML =
    state.tab === "Evidence"
      ? evidence(v)
      : state.tab === "Performance"
        ? performance(v)
        : review(v);
  $$("[data-tab]").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.tab === state.tab)),
  );
}
function discard() {
  return !state.dirty || window.confirm("Discard unsaved edits?");
}
$("#queue").onclick = (e) => {
  let b = e.target.closest("[data-id]");
  if (!b || !discard()) return;
  selectVideo(b.dataset.id);
  if (matchMedia("(max-width:700px)").matches) $("#inspector").scrollIntoView();
};
$("#queue-tabs").onclick = (e) => {
  let b = e.target.closest("[data-q]");
  if (b) {
    state.queue = b.dataset.q;
    rows();
  }
};
$("#filters").onclick = () => {
  let b = $("#filter-box");
  b.hidden = !b.hidden;
  $("#filters").setAttribute("aria-expanded", String(!b.hidden));
};
$("#search").oninput = rows;
$("#platform").onchange = rows;
$("#detail").oninput = () => {
  state.dirty = true;
};
$("#detail").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.tab && b.dataset.tab !== state.tab && discard()) {
    state.dirty = false;
    state.tab = b.dataset.tab;
    pane();
  }
  if (b.id === "play" || b.hasAttribute("data-seek")) {
    const s = $(".stage");
    if (!s.querySelector("video")) {
      s.innerHTML = `<video controls playsinline src="${safeURL(state.video.media)}"></video>`;
    }
    const video = s.querySelector("video");
    if (b.hasAttribute("data-seek")) {
      video.currentTime = Number(b.dataset.seek);
      s.scrollIntoView({block:"center"});
    }
    video.play().catch(() => toast("Use the player controls to start playback."));
  }
  if (b.id === "delete") openModal("delete");
};
$("#detail").onsubmit = async (e) => {
  e.preventDefault();
  let f = e.target,
    id = state.video.id;
  let data =
    f.id === "review-form"
      ? {
          reviewed: f.elements.reviewed.checked,
          hypothesis: f.elements.hypothesis.value,
          next_test: f.elements.next_test.value,
        }
      : {
          roles: $$(".shot", f).map((s) => ({
            role: $("select", s).value,
            note: $("textarea", s).value,
          })),
        };
  e.submitter.disabled = true;
  try {
    await api(apiPath(id), "PATCH", data);
    if (state.selected === id) {
      state.dirty = false;
      await refreshDetail(id);
    }
    await load();
    toast("Changes saved.");
  } catch (err) {
    toast(err.message);
  } finally {
    e.submitter.disabled = false;
  }
};
const modal = $("#modal"),
  modeTabs = (mode) =>
    `<div class="tabs"><button data-mode="upload" aria-pressed="${mode === "upload"}">Upload file</button><button data-mode="link" aria-pressed="${mode === "link"}">Save link</button></div>`;
function openModal(mode) {
  let body = $("#modal-body");
  if (mode === "delete") {
    body.innerHTML = `<h2>Delete video?</h2><p>The source record, analysis and metrics for <strong>${esc(state.video.title)}</strong> will be removed. This cannot be undone.</p><form data-form="delete"><p class="error" role="alert"></p><div class="actions"><button class="warn">Delete permanently</button><button type="button" data-cancel>Cancel</button></div></form>`;
  } else if (mode === "metrics") {
    body.innerHTML = `<h2>Import metrics</h2><p>Upload dated snapshots from an owner-provided CSV. Find a video's ID under Review → Source record.</p><form class="fields" data-form="metrics"><label>Metrics CSV<input name="file" type="file" accept=".csv,text/csv" required></label><a class="btn" download="cut-index-metrics.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent(`id,observed,views,likes,comments,shares\n${state.selected || "VIDEO_ID"},${new Date().toISOString().slice(0, 10)},1000,50,3,2\n`)}">Download example CSV</a><p class="help">Example counts are illustrative. Replace them with your own measured values before importing.</p><p class="error" role="alert"></p><button class="accent">Import CSV</button></form>`;
  } else {
    body.innerHTML = `<h2>Add video</h2>${modeTabs(mode)}<form data-form="${mode}" class="fields">${mode === "upload" ? '<label>Video file (MP4, ≤64 MiB, ≤3 min)<input type="file" accept="video/mp4,.mp4" name="file" required></label><label>Post permalink (optional)<input type="url" name="url" placeholder="Match an existing reference or authorized post"></label>' : '<label>Source link<input type="url" name="url" placeholder="TikTok or Instagram URL" required></label><span class="help">Links are metadata only. No video is fetched.</span>'}<label>Title<input name="title" maxlength="200" required></label><div class="input-grid"><label>Platform<select name="platform"><option>TikTok</option><option>Instagram</option></select></label><label>Account<input name="account" required></label></div><div class="input-grid"><label>Published<input type="date" name="published" required></label><label>Retention (days)<input type="number" name="retention" min="1" max="365" value="30" required></label></div><label>Rights / permission<input name="rights" placeholder="Describe your ownership or permission" required></label><label>Transcript (optional)<textarea name="transcript"></textarea></label><label class="check-label"><input type="checkbox" name="synthetic" value="1">Synthetic practice record (keep separate from real metrics)</label><p class="error" role="alert"></p><button class="accent">${mode === "upload" ? "Add & analyze" : "Save link"}</button></form>`;
  }
  if (!modal.open) modal.showModal();
}
$("#add").onclick = () => openModal("upload");
$("#import").onclick = () => openModal("metrics");
$("#close").onclick = () => modal.close();
$("#modal-body").onclick = (e) => {
  let b = e.target.closest("button");
  if (b?.dataset.mode) openModal(b.dataset.mode);
  if (b?.hasAttribute("data-cancel")) modal.close();
};
$("#modal-body").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target,
    mode = f.dataset.form,
    button = e.submitter,
    err = $(".error", f);
  button.disabled = true;
  err.textContent = "";
  try {
    if (mode === "delete") {
      await api(apiPath(state.video.id), "DELETE");
      state.dirty = false;
      state.selected = null;
      state.video = null;
      await load();
      toast("Video deleted.");
    } else if (mode === "metrics") {
      await api("/api/metrics", "POST", new FormData(f));
      await load();
      if (state.selected && !state.dirty) await refreshDetail(state.selected);
      toast("Metrics imported.");
    } else {
      if (!discard()) return;
      const j = await api("/api/videos", "POST", new FormData(f));
      await load({ selectId: j.id });
      toast("Video added.");
    }
    modal.close();
  } catch (x) {
    err.textContent = x.message;
  } finally {
    button.disabled = false;
  }
};
load({ initial: true }).catch((e) => {
  $("#queue").textContent = `Library unavailable: ${e.message}`;
  $("#detail").textContent = "Reload to try again.";
});
