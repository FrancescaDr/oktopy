// ------------------------------------------------------------------ embeddings (results/umaps, oktopy celltypes)
const UMAP = D.umaps || {};
const umapState = {by: "class", r: 1.5, fs: 12, labels: true, size: 560};  // dataset page: colour, dot size (px), label size, labels on the plot, width
// colour options: [key, menu text, code array in the json, names array in the json]
const UMAP_BY = [["class", "cell class", "c", "classes"], ["authors", "authors' label", "a", "authors"], ["disease", "diagnosis", "d", "disease"], ["donor", "donor", "o", "donors"], ["sex", "sex", "s", "sex"]];
const umapBy = by => UMAP_BY.find(b => b[0] === by) || UMAP_BY[0];
const umapHas = (u, by) => { const [, , k, n] = umapBy(by); return Array.isArray(u[k]) && u[k].length === u.x.length && (u[n] || []).length > 0; };
function umapCanvas(ds, w, h, o = {}) { return UMAP[ds] ? `<canvas class="umap${o.main ? " main" : ""}" data-umap="${esc(ds)}" data-by="${esc(o.by || "class")}" width="${w}" height="${h}" style="width:${w}px;height:${h}px;max-width:100%"></canvas>` : ""; }
const UMAP_CAT = ["#1d4f91", "#c2571a", "#1f7a4d", "#6a3fa0", "#bf3b3b", "#b39c3e", "#2a8a99", "#8a5a33", "#d15c94", "#5c6670", "#7fadde", "#e8a06c", "#80c59b", "#ab8fd4", "#db7470", "#cfbb68"];
function umapColors(u, by) {
  if (by === "class") return u.classes.map(cellCol);
  const l = u[umapBy(by)[3]] || [];
  if (by === "sex") return l.map(x => /^(f|female|w)$/i.test(x) ? "#c2571a" : /^(m|male)$/i.test(x) ? "#1d4f91" : "#c9ccd1");
  return l.map((x, i) => /^(other|unknown|nan)$/i.test(x) ? "#c9ccd1" : by === "disease" && /control|healthy|pbs|saline|water|oil|vehicle/i.test(x) ? "#8f949c" : UMAP_CAT[i % UMAP_CAT.length]);
}
// dots: squares below 2 px, discs from 2 px (so every step of the slider shows); one path per colour
function umapDots(g, pts, cols, d) {
  const by = {}; for (const [x, y, k] of pts) (by[k] ??= []).push(x, y);
  for (const [k, xy] of Object.entries(by)) { g.fillStyle = cols[k] || "#999";
    if (d < 2) { for (let i = 0; i < xy.length; i += 2) g.fillRect(xy[i] - d / 2, xy[i + 1] - d / 2, d, d); continue; }
    g.beginPath(); for (let i = 0; i < xy.length; i += 2) { g.moveTo(xy[i] + d / 2, xy[i + 1]); g.arc(xy[i], xy[i + 1], d / 2, 0, 2 * Math.PI); } g.fill(); }
}
function drawUmaps() {
  document.querySelectorAll("canvas.umap").forEach(cv => {
    const u = UMAP[cv.dataset.umap]; if (!u || !cv.getContext) return;
    let by = cv.dataset.by || "class"; if (!umapHas(u, by)) by = "class";
    const key = umapBy(by)[2], cols = umapColors(u, by);
    const dpr = window.devicePixelRatio || 1, W = +cv.getAttribute("width"), H = +cv.getAttribute("height");
    cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext("2d"); g.setTransform?.(1, 0, 0, 1, 0, 0); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
    const pad = 4, s = Math.min((W - 2 * pad) / 1000, (H - 2 * pad) / 1000), ox = pad + (W - 2 * pad - 1000 * s) / 2, oy = pad + (H - 2 * pad - 1000 * s) / 2;
    const main = cv.classList.contains("main"), d = main ? umapState.r : W > 300 ? 1.6 : 1.1; g.globalAlpha = main ? .8 : .75;
    const pts = []; for (let i = 0; i < u.x.length; i++) pts.push([ox + u.x[i] * s, oy + (1000 - u.y[i]) * s, u[key][i]]);
    umapDots(g, pts, cols, d);
    g.globalAlpha = 1;
    const names = u[umapBy(by)[3]] || [];
    if (main && umapState.labels && names.length <= 40) {  // each group's name at its median position
      const at = {}; for (let i = 0; i < u.x.length; i++) (at[u[key][i]] ??= []).push(i);
      const med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
      g.font = `500 ${umapState.fs}px ${getComputedStyle(document.body).getPropertyValue("--sans") || "sans-serif"}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      for (const [k, l] of Object.entries(at)) { if (l.length < u.x.length * .004 || /^(other|unknown)$/i.test(names[k] || "")) continue;
        const x = ox + med(l.map(i => u.x[i])) * s, y = oy + (1000 - med(l.map(i => u.y[i]))) * s, t = names[k];
        g.lineWidth = 3.5; g.strokeStyle = "rgba(255,255,255,.92)"; g.strokeText(t, x, y); g.fillStyle = "#16181d"; g.fillText(t, x, y); }
    }
    cv._pts = {ox, oy, s};
  });
}
document.addEventListener("mousemove", e => { const cv = e.target.closest?.("canvas.umap"); if (!cv || !cv._pts) return;
  const u = UMAP[cv.dataset.umap], b = cv.getBoundingClientRect(), {ox, oy, s} = cv._pts, x = e.clientX - b.left, y = e.clientY - b.top;
  let best = -1, bd = 64; for (let i = 0; i < u.x.length; i++) { const dx = ox + u.x[i] * s - x, dy = oy + (1000 - u.y[i]) * s - y, dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; best = i; } }
  const row = (by, t) => umapHas(u, by) ? `<br>${t}: ${esc(u[umapBy(by)[3]][u[umapBy(by)[2]][best]])}` : "";
  cv.setAttribute("data-tip", best < 0 ? "" : `<b>${esc(u.classes[u.c[best]])}</b>${row("authors", "authors")}${row("disease", "diagnosis")}${row("donor", "donor")}${row("sex", "sex")}`); }, true);
function umapLegend(ds, by) {
  const u = UMAP[ds]; if (!u) return "";
  if (!umapHas(u, by)) by = "class";
  const [, , key, nm] = umapBy(by), l = u[nm] || [], cols = umapColors(u, by);
  const n = {}; u[key].forEach(i => n[i] = (n[i] || 0) + 1);
  return `<div class="legend">${l.map((x, i) => [x, i]).filter(([, i]) => n[i]).sort((a, b) => n[b[1]] - n[a[1]]).map(([x, i]) => `<span>${by === "class" ? glyph(x, 13) : `<i style="background:${cols[i]}"></i>`}${esc(x)}</span>`).join("")}</div>`;
}
function umapSection(id) {
  const u = UMAP[id]; if (!u) return "";
  const leid = (u.authors || []).length && u.authors.every(x => /^(leiden_|other$)/.test(x));
  const opts = UMAP_BY.filter(([k]) => umapHas(u, k)).map(([k, t]) => [k, k === "authors" && leid ? "Leiden cluster" : t]), by = umapHas(u, umapState.by) ? umapState.by : "class";
  return `<section class="card umsec" data-ds="${esc(id)}"><div class="sechead"><div><h2>Cells of this dataset</h2><p>${u.x.length.toLocaleString()} of ${(u.n_cells_total || u.x.length).toLocaleString()} cells in a 2-D embedding (${esc(u.source)}). Cell classes keep the same colour on every page.</p></div>
    <div class="controls">Colour by <select data-umctl="by">${opts.map(([k, t]) => `<option value="${k}" ${k === by ? "selected" : ""}>${t}</option>`).join("")}</select></div></div>
    <div class="umctl"><label>Dot size <input type="range" data-umctl="r" min="0.5" max="7" step="0.5" value="${umapState.r}"></label>
    <label>Label size <input type="range" data-umctl="fs" min="9" max="22" step="1" value="${umapState.fs}"></label>
    <label><input type="checkbox" data-umctl="labels" ${umapState.labels ? "checked" : ""}> Names on the plot</label>
    <label>Plot size <select data-umctl="size">${[[460, "small"], [560, "medium"], [760, "large"]].map(([v, t]) => `<option value="${v}" ${v === umapState.size ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
    <div class="two" style="grid-template-columns:${umapState.size > 600 ? "minmax(0,3fr) minmax(0,1fr)" : ""}"><div>${umapCanvas(id, umapState.size, Math.round(umapState.size * .82), {by, main: true})}</div><div class="umleg" style="font-size:${umapState.fs}px">${umapLegend(id, by)}</div></div></section>`;
}
// controls of the dataset page's embedding: delegated, so they work however the page was drawn
function umapControl(el, type) {
  const k = el.dataset.umctl;
  if (el.type === "range" && type === "change") return;  // a range reports every step on "input"
  if (k === "r") umapState.r = +el.value;
  else if (k === "fs") { umapState.fs = +el.value; document.querySelectorAll(".umleg").forEach(x => x.style.fontSize = el.value + "px"); }
  else if (k === "labels") umapState.labels = el.checked;
  else if (k === "by" || k === "size") {
    if (k === "by") umapState.by = el.value; else umapState.size = +el.value;
    const sec = el.closest("section.umsec"); if (sec) { const w = document.createElement("div"); w.innerHTML = umapSection(sec.dataset.ds); sec.replaceWith(w.firstElementChild); }
  }
  drawUmaps();
}
["input", "change"].forEach(t => document.addEventListener(t, e => { const el = e.target.closest?.("[data-umctl]"); if (el && (t === "input") === (el.type === "range")) umapControl(el, t); }));
