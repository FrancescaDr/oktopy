// ------------------------------------------------------------------ embeddings (results/umaps, oktopy.atlas)
const UMAP = D.umaps || {};
const umapState = {by: "class", r: 1.6, fs: 12, labels: true, size: 560};  // dataset page: colour, dot size, label size, labels on the plot, width
function umapCanvas(ds, w, h, o = {}) { return UMAP[ds] ? `<canvas class="umap${o.main ? " main" : ""}" data-umap="${esc(ds)}" data-by="${esc(o.by || "class")}" width="${w}" height="${h}" style="width:${w}px;height:${h}px;max-width:100%"></canvas>` : ""; }
const UMAP_CAT = ["#1d4f91", "#c2571a", "#1f7a4d", "#6a3fa0", "#bf3b3b", "#b39c3e", "#2a8a99", "#8a5a33", "#d15c94", "#5c6670", "#7fadde", "#e8a06c", "#80c59b", "#ab8fd4", "#db7470", "#cfbb68"];
function umapColors(u, by) {
  if (by === "class") return u.classes.map(cellCol);
  const l = by === "authors" ? u.authors : u.disease;
  return l.map((x, i) => /^(other|unknown)$/i.test(x) ? "#c9ccd1" : by === "disease" && /control|healthy|pbs|saline|water|oil/i.test(x) ? "#8f949c" : UMAP_CAT[i % UMAP_CAT.length]);
}
function drawUmaps() {
  document.querySelectorAll("canvas.umap").forEach(cv => {
    const u = UMAP[cv.dataset.umap]; if (!u || !cv.getContext) return;
    const by = cv.dataset.by || "class", key = by === "class" ? "c" : by === "authors" ? "a" : "d", cols = umapColors(u, by);
    const dpr = window.devicePixelRatio || 1, W = +cv.getAttribute("width"), H = +cv.getAttribute("height");
    cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext("2d"); g.scale(dpr, dpr); g.clearRect(0, 0, W, H);
    const pad = 4, sx = (W - 2 * pad) / 1000, sy = (H - 2 * pad) / 1000, s = Math.min(sx, sy), ox = pad + (W - 2 * pad - 1000 * s) / 2, oy = pad + (H - 2 * pad - 1000 * s) / 2;
    const main = cv.classList.contains("main"), r = main ? umapState.r : W > 300 ? 1.6 : 1.1; g.globalAlpha = .75;
    for (let i = 0; i < u.x.length; i++) { g.fillStyle = cols[u[key][i]] || "#999"; g.fillRect(ox + u.x[i] * s - r / 2, oy + (1000 - u.y[i]) * s - r / 2, r, r); }
    g.globalAlpha = 1;
    const names = by === "class" ? u.classes : by === "authors" ? u.authors : u.disease;
    if (main && umapState.labels && names.length <= 40) {  // each group's name at its median position
      const pts = {}; for (let i = 0; i < u.x.length; i++) (pts[u[key][i]] ??= []).push(i);
      const med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
      g.font = `500 ${umapState.fs}px ${getComputedStyle(document.body).getPropertyValue("--sans") || "sans-serif"}`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
      for (const [k, l] of Object.entries(pts)) { if (l.length < u.x.length * .004) continue;
        const x = ox + med(l.map(i => u.x[i])) * s, y = oy + (1000 - med(l.map(i => u.y[i]))) * s, t = names[k];
        g.lineWidth = 3.5; g.strokeStyle = "rgba(255,255,255,.92)"; g.strokeText(t, x, y); g.fillStyle = "#16181d"; g.fillText(t, x, y); }
    }
    cv._pts = {ox, oy, s};
  });
}
document.addEventListener("mousemove", e => { const cv = e.target.closest?.("canvas.umap"); if (!cv || !cv._pts) return;
  const u = UMAP[cv.dataset.umap], b = cv.getBoundingClientRect(), {ox, oy, s} = cv._pts, x = e.clientX - b.left, y = e.clientY - b.top;
  let best = -1, bd = 64; for (let i = 0; i < u.x.length; i++) { const dx = ox + u.x[i] * s - x, dy = oy + (1000 - u.y[i]) * s - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
  cv.setAttribute("data-tip", best < 0 ? "" : `<b>${esc(u.classes[u.c[best]])}</b><br>authors: ${esc(u.authors[u.a[best]])}<br>${esc(u.disease[u.d[best]])}`); }, true);
function umapLegend(ds, by) {
  const u = UMAP[ds]; if (!u) return "";
  const l = by === "class" ? u.classes : by === "authors" ? u.authors : u.disease, cols = umapColors(u, by), key = by === "class" ? "c" : by === "authors" ? "a" : "d";
  const n = {}; u[key].forEach(i => n[i] = (n[i] || 0) + 1);
  return `<div class="legend">${l.map((x, i) => [x, i]).filter(([, i]) => n[i]).sort((a, b) => n[b[1]] - n[a[1]]).map(([x, i]) => `<span>${by === "class" ? glyph(x, 13) : `<i style="background:${cols[i]}"></i>`}${esc(x)}</span>`).join("")}</div>`;
}
function umapSection(id) {
  const u = UMAP[id]; if (!u) return "";
  return `<section class="card"><div class="sechead"><div><h2>Cells of this dataset</h2><p>${u.x.length.toLocaleString()} of ${u.n_cells_total.toLocaleString()} cells shown in a UMAP (${esc(u.source)}). Colours: the harmonised cell classes, the same on every page, or the authors' own labels, or the diagnosis.</p></div>
    <div class="controls">Colour by <select onchange="umapState.by=this.value;rerender()">${[["class", "cell class"], ["authors", "authors' labels"], ["disease", "diagnosis"]].map(([k, t]) => `<option value="${k}" ${k === umapState.by ? "selected" : ""}>${t}</option>`).join("")}</select></div></div>
    <div class="umctl"><label>Dot size <input type="range" min="0.5" max="6" step="0.25" value="${umapState.r}" oninput="umapState.r=+this.value;drawUmaps()"></label>
    <label>Label size <input type="range" min="9" max="22" step="1" value="${umapState.fs}" oninput="umapState.fs=+this.value;document.querySelectorAll('.umleg').forEach(x=>x.style.fontSize=this.value+'px');drawUmaps()"></label>
    <label><input type="checkbox" ${umapState.labels ? "checked" : ""} onchange="umapState.labels=this.checked;drawUmaps()"> Names on the plot</label>
    <label>Plot size <select onchange="umapState.size=+this.value;rerender()">${[[460, "small"], [560, "medium"], [760, "large"]].map(([v, t]) => `<option value="${v}" ${v === umapState.size ? "selected" : ""}>${t}</option>`).join("")}</select></label></div>
    <div class="two" style="grid-template-columns:${umapState.size > 600 ? "minmax(0,3fr) minmax(0,1fr)" : ""}"><div>${umapCanvas(id, umapState.size, Math.round(umapState.size * .82), {by: umapState.by, main: true})}</div><div class="umleg" style="font-size:${umapState.fs}px">${umapLegend(id, umapState.by)}</div></div></section>`;
}

