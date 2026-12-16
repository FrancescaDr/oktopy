// ------------------------------------------------------------------ figures: icons, cell-type colours, landing page,
// methods, embeddings. Drawn here (no external images): species icons, one glyph per cell lineage, a lung and a
// brain outline; colours are the same for a cell type on every page and in every embedding.
const ICON = {
  human: (s = 14) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 16 16" aria-label="human"><circle cx="8" cy="4.3" r="3" fill="currentColor"/><path d="M2.6 16c0-5.2 2.4-7 5.4-7s5.4 1.8 5.4 7z" fill="currentColor"/></svg>`,
  mouse: (s = 14) => `<svg class="ico" width="${Math.round(s * 1.45)}" height="${s}" viewBox="0 0 23 16" aria-label="mouse"><path d="M4.2 10.6c-2.6.2-3.8 1.9-3.1 3.6" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linecap="round"/><ellipse cx="10.5" cy="10" rx="7" ry="4.6" fill="currentColor"/><circle cx="17" cy="8.6" r="3.4" fill="currentColor"/><circle cx="15.6" cy="4.9" r="2.2" fill="currentColor"/><circle cx="18.6" cy="8" r=".7" fill="#fff"/><path d="M20.2 9.4l2.2-.4M20.2 10.3l2.1.5" stroke="currentColor" stroke-width=".6"/></svg>`,
  lung: (s = 120) => `<svg class="organ" width="${s}" height="${Math.round(s * .86)}" viewBox="0 0 140 120" aria-label="lungs"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M70 6v40M70 46l-14 12M70 46l14 12M56 58l-8 14M56 58l-2 18M84 58l8 14M84 58l2 18"/><path d="M60 40C44 36 26 48 18 74c-7 22-6 38 6 40 14 2 28-4 34-14 4-8 4-30 2-60z"/><path d="M80 40c16-4 34 8 42 34 7 22 6 38-6 40-14 2-28-4-34-14-4-8-4-30-2-60z"/></g></svg>`,
  brain: (s = 120) => `<svg class="organ" width="${s}" height="${Math.round(s * .8)}" viewBox="0 0 140 112" aria-label="brain"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M70 14c-10-8-28-8-36 4-14-2-26 10-22 24-10 8-8 26 4 30-2 14 12 24 26 20 6 8 20 10 28 2z"/><path d="M70 14c10-8 28-8 36 4 14-2 26 10 22 24 10 8 8 26-4 30 2 14-12 24-26 20-6 8-20 10-28 2z"/><path d="M70 14v80M44 40c8 2 12 8 12 16M96 40c-8 2-12 8-12 16M36 70c8-4 16-2 20 4M104 70c-8-4-16-2-20 4"/></g></svg>`
};
const spIcon = (s, size) => s === "mouse" || s === "rat" ? ICON.mouse(size) : ICON.human(size);
// cell lineages: a regular expression on the cell-type name, a glyph and a ramp of related colours
const LINEAGE = [
  ["epithelial", /\bAT[12]\b|alveol|transitional|basal|secret|cilia|club|goblet|epith|basaloid|PNEC|ionocyte|keratin|hepatocyte|cholangio|enterocyte/i, ["#1d4f91", "#3570b4", "#5891d2", "#7fadde", "#a3c6e8", "#2a5f73", "#4b8399"]],
  ["stromal", /fibro|myofib|smooth|pericyte|mesothel|stromal|mesench|lipofib|SMC/i, ["#9a4a12", "#c2571a", "#da7b3c", "#e8a06c", "#b8862e", "#8a5a33"]],
  ["endothelial", /endoth|lymphatic|vascul|capillar|venous|arter/i, ["#8e1f2f", "#bf3b3b", "#db7470"]],
  ["myeloid", /macroph|monocyt|dendrit|\bmast|neutro|microglia|granulo|myeloid|\bDC\b|eosin|basophil/i, ["#4b2a7a", "#6a3fa0", "#8b66bf", "#ab8fd4", "#c9b6e5", "#7b4f8f"]],
  ["lymphoid", /T cell|\bNK\b|B cell|plasma|lymph|ILC|\bT\b/i, ["#1f6b45", "#2f8c5b", "#53aa79", "#80c59b", "#acdcbd"]],
  ["neural", /neuron|astro|oligo|OPC|glia|ependym|interneuron/i, ["#6b5a1d", "#8c7527", "#b39c3e", "#cfbb68", "#5d6b2a"]]];
const lineageOf = c => (LINEAGE.find(([, re]) => re.test(c || "")) || ["other"])[0];
const CELLCOL = (() => { const m = {}, n = {};
  for (const c of [...CELLS, ...new Set(D.claims.flatMap(x => split(x.cell_types)))]) { if (c === "ALL" || c === "All" || m[c]) continue;
    const L = LINEAGE.find(([, re]) => re.test(c)); if (!L) { m[c] = "#8f949c"; continue; }
    const k = n[L[0]] || 0; m[c] = L[2][k % L[2].length]; n[L[0]] = k + 1; }
  return m; })();
const cellCol = c => CELLCOL[c] || "#8f949c";
const GLYPH = {  // 20 x 20, drawn in the cell type's colour
  epithelial: c => `<path d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5z" fill="${c}" opacity=".9"/><circle cx="10" cy="10" r="2.6" fill="#fff" opacity=".85"/>`,
  stromal: c => `<path d="M1.5 12.5C6 7 13 5.5 18.5 7.5 14 13 7 14.5 1.5 12.5z" fill="${c}" opacity=".9"/><ellipse cx="10" cy="10" rx="2.6" ry="1.4" transform="rotate(-18 10 10)" fill="#fff" opacity=".85"/>`,
  endothelial: c => `<path d="M2 13c3-5 13-5 16 0" stroke="${c}" stroke-width="3.4" fill="none" stroke-linecap="round"/><ellipse cx="10" cy="9.2" rx="2.3" ry="1.1" fill="#fff" opacity=".9"/>`,
  myeloid: c => `<path d="M10 2.5c3 0 4 2 6 2.7 2 1.6 1.4 4 1.6 5.8.3 2.8-1.6 5.6-4.4 6.4-2.4.9-4.7.4-6.9-.8-2.6-1.4-4-4-3.5-6.8.4-2.6 2.6-3.8 3.6-5.4.9-1.2 2.2-1.9 3.6-1.9z" fill="${c}" opacity=".9"/><path d="M7.5 9.5c1-2 4-2 5 0-.6 1.6-1.6 1-2.5 1.8-.9-.8-1.9-.2-2.5-1.8z" fill="#fff" opacity=".85"/>`,
  lymphoid: c => `<circle cx="10" cy="10" r="6.5" fill="${c}" opacity=".9"/><circle cx="10.6" cy="9.6" r="4.4" fill="#fff" opacity=".55"/>`,
  neural: c => `<g stroke="${c}" stroke-width="1.6" stroke-linecap="round"><path d="M10 10 3 4M10 10l7-5M10 10l-6 7M10 10l7 6M10 10V2"/></g><circle cx="10" cy="10" r="4" fill="${c}"/>`,
  other: c => `<circle cx="10" cy="10" r="6.5" fill="${c}" opacity=".85"/>`};
const glyph = (cell, s = 18) => `<svg class="glyph" width="${s}" height="${s}" viewBox="0 0 20 20" aria-hidden="true">${GLYPH[lineageOf(cell)](cellCol(cell))}</svg>`;
const ARROW = {up: "↑", down: "↓", none: "–"};

// the lens the landing page reads evidence through: a per-test grouping (models kept apart), else species. Each
// column's species comes from the datasets its tests used (a column with both is "mixed"); human columns first, then
// mixed, then every model on its own, each by the number of claims it holds.
const LENS = (() => { const by = GRPD.by || {};
  const k = Object.keys(by).find(k => by[k] === "contrast") || (by.species ? "species" : null);
  if (!k) return null;
  const n = {}, sps = {};
  for (const g of (GRPD.group || [])) if (g.grouping === k) { n[g.grp] = (n[g.grp] || 0) + 1;
    for (const d of split(String(g.datasets || "").replace(/,/g, ";"))) if (DS[d]) (sps[g.grp] ??= new Set()).add(spOfD(DS[d]) === "human" ? "human" : "mouse"); }
  const sp = Object.fromEntries(Object.keys(n).map(g => [g, sps[g] ? (sps[g].size > 1 ? "mixed" : [...sps[g]][0]) : /mouse|murine|bleo|silica|sftpc|mus\b/i.test(g) ? "mouse" : "human"]));
  const SR = {human: 0, mixed: 1, mouse: 2};
  const cols = Object.keys(n).filter(g => n[g] >= 3 && !/^not[ _]?(reported|available)$/i.test(g)).sort((a, b) => SR[sp[a]] - SR[sp[b]] || n[b] - n[a] || a.localeCompare(b));
  return {key: k, cols, sp, n}; })();
const lensSp = g => LENS?.sp?.[g] || (/mouse|murine|bleo|silica|sftpc|mus\b/i.test(g) ? "mouse" : "human");
const lensShort = g => g.replace(/^(human|mouse):\s*/i, "");
// a column header short enough for a 50px column (two lines at most); the full name is on hover
const lensAbbr = g => { const t = lensShort(g).replace(/\s*\([^)]*\)\s*/g, " ").replace(/\bversus\b/gi, "vs").replace(/\s+/g, " ").trim();
  if (t.length <= 12) return t;
  return t.split(/[\s,]+/).filter(w => w && !/^(of|the|and|after|in|on)$/i.test(w)).map(w => w.length > 6 ? w.slice(0, 4) + "." : w).reduce((a, w) => a.length + w.length < 18 ? (a ? a + " " : "") + w : a.endsWith("…") ? a : a + "…", ""); };
const lensIcon = (g, s = 11) => lensSp(g) === "mixed" ? "" : spIcon(lensSp(g), s);
const CALLCOL = {holds: "var(--good)", opposite: "var(--crit)", "not shown": "var(--none)", "effect found": "var(--crit)"};

// waffle: one square per claim, by verdict, in rows of a band
function waffle(list, o = {}) {
  const per = o.per || 40, sz = o.size || 9, gap = 2, sorted = list.slice().sort((a, b) => ratingScore(a) - ratingScore(b));
  const rows = Math.ceil(sorted.length / per), W = per * (sz + gap), H = rows * (sz + gap);
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="max-width:100%">${sorted.map((c, i) => `<rect x="${(i % per) * (sz + gap)}" y="${Math.floor(i / per) * (sz + gap)}" width="${sz}" height="${sz}" fill="${VCOL(c.verdict)}"${attr(tip(c.id, [esc(c.verdict || "Untested"), esc(c.statement)]), "#claim/" + enc(c.id))}/>`).join("")}</svg>`;
}
const vCounts = list => { const n = {}; for (const c of list) n[c.verdict || "Untested"] = (n[c.verdict || "Untested"] || 0) + 1; return VORDER.filter(v => n[v]).map(v => [v, n[v]]); };
const vbarMini = (list, w = 120) => { const t = list.length || 1; return `<span class="vmini" style="width:${w}px">${vCounts(list).map(([v, n]) => `<i style="width:${100 * n / t}%;background:${VCOL(v)}" title="${esc(v)}: ${n}"></i>`).join("")}</span>`; };

// cell types x evidence lens: claims about each cell type and how they fared
function cellFigure() {
  const pub = D.claims.filter(c => !isF(c));
  const cellsUsed = [...new Set(pub.flatMap(c => split(c.cell_types)))].filter(c => c !== "All" && c !== "ALL");
  const order = LINEAGE.map(l => l[0]).concat(["other"]);
  const rows = cellsUsed.sort((a, b) => order.indexOf(lineageOf(a)) - order.indexOf(lineageOf(b)) || (CELLS.indexOf(a) + 1 || 99) - (CELLS.indexOf(b) + 1 || 99));
  const cols = SPLIT ? SPECIES : ["all"];
  const of = (cell, sp) => pub.filter(c => split(c.cell_types).includes(cell) && (sp === "all" || spOfC(c).includes(sp)));
  const dir = l => { const comp = l.filter(c => c.claim_type === "composition" && /^Supported$|Partly/.test(c.verdict || ""));
    const u = comp.filter(c => c.direction === "up").length, d = comp.filter(c => c.direction === "down").length;
    return u > d ? `<b class="arr up" title="share up in ${u} supported composition claim(s)">↑</b>` : d > u ? `<b class="arr down" title="share down in ${d} supported composition claim(s)">↓</b>` : u ? `<b class="arr" title="supported claims disagree">↕</b>` : `<b class="arr" style="color:var(--untested)">·</b>`; };
  let lastL = "";
  return `<div class="cellfig"><div class="cfh"><span></span>${cols.map(sp => `<span>${sp === "all" ? "claims" : spIcon(sp, 13) + " " + esc(spName(sp))}</span>`).join("")}</div>
  ${rows.map(cell => { const L = lineageOf(cell), head = L !== lastL ? `<div class="cfl">${esc(L === "other" ? "other cells" : L + " cells")}</div>` : ""; lastL = L;
    return head + `<div class="cfr" data-href="#cell/${enc(cell)}"><span class="cfn">${glyph(cell)}${esc(cell)}</span>${cols.map(sp => { const l = of(cell, sp);
      return `<span class="cfc">${l.length ? `${dir(l)}${vbarMini(l, Math.min(150, 14 + l.length * 7))}<i class="cfk">${l.length}</i>` : `<i class="cfk" style="color:var(--untested)">–</i>`}</span>`; }).join("")}</div>`; }).join("")}</div>`;
}

// statements ranked strongest first, one rule on every page: supported, partly supported, contested, inconclusive,
// contradicted (or not supported), not yet tested; then by certainty, then by the number of informative tests
const styVRank = v => { v = String(v || "").toLowerCase();
  return /established|^supported|when pooled|loss supported/.test(v) ? 0 : /^partly|loss yes/.test(v) ? 1 : /^contested/.test(v) ? 2
    : /not yet tested|^untested/.test(v) ? 5 : /contradict|not supported|^largely not|^not\b|does not/.test(v) ? 4 : 3; };
const styCert = s => { const i = CORDER.indexOf((SYN_ST[s.statement_id] || s).certainty); return i < 0 ? 4 : i; };
const styScore = s => styVRank(s.verdict) * 5 + styCert(s);
const styOrder = list => list.slice().sort((a, b) => styScore(a) - styScore(b) || ((SYN_ST[b.statement_id] || b).tests || 0) - ((SYN_ST[a.statement_id] || a).tests || 0) || String(a.statement_id).localeCompare(String(b.statement_id)));
const STY_MEM = {}; for (const m of (SYNTH?.members || [])) (STY_MEM[m.statement_id] ??= []).push(m.claim_id);
const styLensCalls = (s, g) => (STY_MEM[s.statement_id] || []).map(id => GRP_OF[id]?.[LENS?.key]?.[g]).filter(Boolean);

// consensus statements as a figure: glyph, verdict, the statement (two lines, full text on hover) and how its member
// claims fared in each lens column (context only). Only the columns where the listed statements were tested are
// drawn, at a fixed width, so the grid never wraps; a wide grid scrolls inside the figure. Options: top (rows shown
// before "show all", default 10), group (statement -> sub-heading), sort (false keeps the given order), cols.
function stmtFigure(list, o = {}) {
  const rows = o.sort === false ? list.slice() : styOrder(list);
  const cellOfS = s => { const n = {}; for (const id of (STY_MEM[s.statement_id] || [])) for (const t of split(C[id]?.cell_types)) n[t] = (n[t] || 0) + 1; return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const cols = !LENS ? [] : o.cols || LENS.cols.filter(g => rows.some(s => styLensCalls(s, g).length));
  const sep = cols.map((g, i) => i > 0 && lensSp(g) !== lensSp(cols[i - 1]));
  const lensCell = (s, g) => { const l = styLensCalls(s, g);
    if (!l.length) return `<span class="ldot" style="--c:var(--untested)" title="${esc(lensShort(g))}: not tested"></span>`;
    const n = {}; l.forEach(x => n[x.call] = (n[x.call] || 0) + 1); const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
    return `<span class="ldot on" style="--c:${CALLCOL[top] || "var(--none)"}" title="${esc(lensShort(g))}: ${Object.entries(n).map(([k, v]) => `${v} claim${v > 1 ? "s" : ""} ${k}`).join(", ")}"></span>`; };
  const head = `<div class="sth"><span></span><span>Verdict</span><span>Statement</span><span class="stn">Claims</span>${cols.map((g, i) => `<span class="lc${sep[i] ? " sep" : ""}" title="${esc(g)}">${lensIcon(g)}<em>${esc(lensAbbr(g))}</em></span>`).join("")}</div>`;
  const row = s => { const cell = cellOfS(s), y = SYN_ST[s.statement_id] || s, full = s.statement || s.short || "";
    return `<div class="str" data-href="#statement/${enc(s.statement_id)}" title="${esc(full)}"><span class="stg">${cell ? glyph(cell, 18) : ""}</span>
      <span class="stv"><span class="vtag" style="--c:${VERDICT_TXT(s.verdict)}">${esc(s.verdict)}</span>${y.certainty ? `<span class="stc">${esc(y.certainty)} certainty</span>` : ""}</span>
      <span class="stt">${s.short && s.short !== full ? `<b>${esc(s.short)}</b> <span class="sub">${esc(full)}</span>` : esc(full)}</span>
      <span class="stn">${y.members ?? ""}<i>${y.papers ? `${y.papers} stud${y.papers == 1 ? "y" : "ies"}` : ""}</i></span>${cols.map((g, i) => `<span class="lc${sep[i] ? " sep" : ""}">${lensCell(s, g)}</span>`).join("")}</div>`; };
  const items = []; let last = null;
  rows.forEach(s => { const g = o.group ? o.group(s) : null; if (o.group && g !== last) { items.push({h: `<div class="stgh">${esc(g)}</div>`}); last = g; } items.push({h: row(s), s: 1}); });
  const top = o.top || 10, nS = rows.length; let shown = 0, cut = items.length;
  if (nS > top + 2) for (let i = 0; i < items.length; i++) { if (items[i].s && ++shown > top) { cut = i; break; } }
  const html = l => l.map(x => x.h).join("");
  return `<div class="stfig" style="--lc:${cols.length}"><div class="stscroll"><div class="stgrid">${head}${html(items.slice(0, cut))}${cut < items.length ? `<details class="stmore"><summary>Show all ${nS} statements</summary>${html(items.slice(cut))}</details>` : ""}</div></div></div>`;
}

const PIPE = () => { const s = D.stats, nt = D.evidence.filter(e => e.o !== "not_testable").length;
  const steps = [["Papers", s.papers, "main single-cell studies"], ["Claims", s.claims, "conclusions, each a testable record"], ["Datasets", s.datasets, "harmonised, donors as the unit"], ["Tests", nt.toLocaleString(), "informative donor-level re-tests"], ["Ratings", s.tested, "claims with a verdict and certainty"]];
  return `<div class="pipe">${steps.map(([t, n, d], i) => `<div class="pstep"><b>${n}</b><span class="pt">${t}</span><span class="pd">${d}</span></div>${i < steps.length - 1 ? `<span class="parr">→</span>` : ""}`).join("")}</div>`; };

