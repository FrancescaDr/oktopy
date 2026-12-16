// --- Across datasets (oktopy survey): composition, consensus DEGs and recurring modules found in the data, no claims.
// Data: D.survey from oktopy.survey.atlas_data; the page state lives in the hash: #survey?g=<group>&c=<class>&d=<class>&m=<module>
const SVY = D.survey || null;
navAdd("survey", "Across datasets", 110, !SVY);
const svyRowsCache = {};
function svyRows(name) {  // columnar lists -> records (once)
  if (svyRowsCache[name]) return svyRowsCache[name];
  const t = (SVY && SVY[name]) || {}, ks = Object.keys(t), n = ks.length ? t[ks[0]].length : 0, out = [];
  for (let i = 0; i < n; i++) { const r = {}; for (const k of ks) r[k] = t[k][i]; r.model = r.model || ""; out.push(r); }
  return (svyRowsCache[name] = out);
}
const svyKey = g => [g.species, g.model || "", g.region, g.contrast].join("|");
const svyCap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const svySp = g => g.model ? svyCap(g.model.replace(/^\s*(\w+):\s*/, "$1: ")) : svyCap(spName(g.species));
const svyCon = c => TESTS[c] || String(c).replace(/_/g, " ");
const svyGroupLabel = g => `${svySp(g)} · ${g.region} · ${svyCon(g.contrast)}`;
const svyIn = (r, g) => r.species === g.species && (r.model || "") === (g.model || "") && r.region === g.region && r.contrast === g.contrast;
const svyFac = f => f === "sex" ? "male vs female" : f === "age" ? "age" : f === "stage" ? (F.stage_label || SVY?.params?.stage || "stage") : svyCon(f);
function svyHref(st, change) { const q = Object.assign({}, st, change); for (const k of Object.keys(q)) if (q[k] == null || q[k] === "") delete q[k]; return "#survey?" + new URLSearchParams(q).toString(); }
const svyLegend = () => `<div class="legend">${["Supported", "Partly supported", "Inconclusive"].map(v => `<span><i style="background:${VCOL(v)}"></i>${v}</span>`).join("")}<span class="sub">filled dot: FDR &lt; ${SVY.params.fdr ?? 0.05}</span></div>`;

function svyCompSection(g, st) {
  const pooled = svyRows("comp").filter(r => r.level === "pooled" && svyIn(r, g)).sort((a, b) => b.est - a.est);
  if (!pooled.length) return `<section class="card"><h2>Composition</h2><div class="empty">No class was measured in ${SVY.params.min_datasets || 2} or more datasets of this group (sorted datasets are left out).</div></section>`;
  const sel = pooled.find(r => r.cell_class === st.c) || [...pooled].sort((a, b) => (a.fdr ?? 1) - (b.fdr ?? 1))[0];
  const rows = pooled.map(r => ({label: cname(r.cell_class), est: r.est, lo: r.est - 1.96 * r.se, hi: r.est + 1.96 * r.se, sig: r.fdr < (SVY.params.fdr ?? .05),
    color: VCOL(r.verdict), labelHref: "#cell/" + enc(r.cell_class), href: svyHref(st, {c: r.cell_class}), note: `${r.k_same}/${r.k} · I² ${Math.round(100 * (r.i2 || 0))}%`,
    tip: tip(cname(r.cell_class), [`pooled logit difference <b>${f2(r.est)}</b> (${f2(r.est - 1.96 * r.se)} to ${f2(r.est + 1.96 * r.se)})`, `FDR ${fp(r.fdr)} · I² ${Math.round(100 * (r.i2 || 0))}%`, `${r.k_same} of ${r.k} datasets in this direction`, `<b>${esc(r.verdict)}</b>, ${esc((r.certainty || "").toLowerCase())} certainty`, "click: the datasets"])}));
  const per = svyRows("comp").filter(r => r.level === "dataset" && svyIn(r, g) && r.cell_class === sel.cell_class).sort((a, b) => b.est - a.est);
  const prow = per.map(r => ({label: r.dataset, est: r.est, lo: r.est - 1.96 * r.se, hi: r.est + 1.96 * r.se, sig: r.p < 0.05, labelHref: "#dataset/" + enc(r.dataset),
    note: `${r.n_case} vs ${r.n_ref}`, tip: tip(r.dataset, [`${esc(cname(sel.cell_class))}: ${(100 * r.prop_case).toFixed(1)}% in cases, ${(100 * r.prop_ref).toFixed(1)}% in reference`, `logit difference <b>${f2(r.est)}</b>, p ${fp(r.p)}`, `${r.n_case} case and ${r.n_ref} reference units`])}));
  prow.push({label: "Pooled (random effects)", est: sel.est, lo: sel.est - 1.96 * sel.se, hi: sel.est + 1.96 * sel.se, sig: sel.fdr < (SVY.params.fdr ?? .05), color: VCOL(sel.verdict), note: `I² ${Math.round(100 * (sel.i2 || 0))}%`});
  return `<section class="card"><div class="sechead"><div><h2>Composition</h2><p>Each class's share of nuclei per donor, ${esc(svyCon(g.contrast))}, pooled over datasets.</p></div></div>
  ${svyLegend()}<div class="two"><div>${forest(rows, {width: 620, labelW: 190, noteW: 92, axis: "difference in logit share (case − reference)"})}
  <p class="note">Reading: a dot right of zero means the class makes up a larger share of nuclei in cases; the bar is the 95% interval of the pooled estimate, the note gives datasets in the pooled direction and I². Click a row for its datasets.</p></div>
  <div><h3>${esc(cname(sel.cell_class))} in each dataset</h3>${forest(prow, {width: 520, labelW: 170, noteW: 64, axis: "difference in logit share"})}
  <p class="note">Reading: one row per dataset (case vs reference units on the right); the last row is the pooled estimate. ${ratingBadge(sel)}</p></div></div></section>`;
}

function svyStrip(rows, st) {  // consensus DEGs per class: down to the left, up to the right
  const W = 620, LW = 190, RH = 21, H = rows.length * RH + 30, mx = Math.max(1, ...rows.flatMap(r => [r.n_up, r.n_down])), half = (W - LW - 20) / 2, x0 = LW + 10 + half;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
  rows.forEach((r, i) => { const y = i * RH, wu = half * r.n_up / mx, wd = half * r.n_down / mx, on = r.cell_class === st.d;
    s += `<rect x="0" y="${y}" width="${W}" height="${RH}" fill="${on ? "var(--accent-soft)" : "transparent"}"${attr(tip(cname(r.cell_class), [`<b>${r.n_up}</b> consensus up, <b>${r.n_down}</b> down`, `${r.n_genes} genes tested in ${SVY.params.min_datasets || 2}+ datasets (up to ${r.k_max})`, "click: its genes"]), svyHref(st, {d: r.cell_class}))}/>`;
    s += `<text x="${LW}" y="${y + RH / 2 + 4}" text-anchor="end" class="link"${attr(null, "#cell/" + enc(r.cell_class))}>${esc(cname(r.cell_class))}</text>`;
    if (wd) s += `<rect x="${x0 - wd}" y="${y + 4}" width="${wd}" height="${RH - 8}" fill="${css("--neg")}" pointer-events="none"/>`;
    if (wu) s += `<rect x="${x0}" y="${y + 4}" width="${wu}" height="${RH - 8}" fill="${css("--pos")}" pointer-events="none"/>`;
    if (r.n_down) s += `<text x="${x0 - wd - 4}" y="${y + RH / 2 + 4}" text-anchor="end" class="sub" pointer-events="none">${r.n_down}</text>`;
    if (r.n_up) s += `<text x="${x0 + wu + 4}" y="${y + RH / 2 + 4}" class="sub" pointer-events="none">${r.n_up}</text>`; });
  s += `<line class="zero" x1="${x0}" x2="${x0}" y1="0" y2="${H - 26}"/><text x="${x0 - 8}" y="${H - 8}" text-anchor="end">← lower in cases</text><text x="${x0 + 8}" y="${H - 8}">higher in cases →</text>`;
  return s + "</svg>";
}

function svyVolcano(genes) {
  const W = 520, H = 300, L = 44, B = 34, T = 10, R = 12;
  const ext = niceMax(Math.max(0.5, ...genes.map(r => Math.abs(r.est))) * 1.05), ymax = niceMax(Math.max(2, ...genes.map(r => -Math.log10(Math.max(r.fdr, 1e-300)))) * 1.05);
  const x = v => L + (v + ext) / (2 * ext) * (W - L - R), y = v => T + (1 - v / ymax) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
  for (const t of ticks(-ext, ext)) s += `<line class="gr" x1="${x(t)}" x2="${x(t)}" y1="${T}" y2="${H - B}"/><text x="${x(t)}" y="${H - B + 14}" text-anchor="middle">${+t.toFixed(2)}</text>`;
  for (const t of ticks(0, ymax)) s += `<line class="gr" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${+t.toFixed(1)}</text>`;
  s += `<line class="zero" x1="${x(0)}" x2="${x(0)}" y1="${T}" y2="${H - B}"/><text x="${(L + W) / 2}" y="${H - 4}" text-anchor="middle">pooled log2 fold change</text><text transform="translate(11,${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">−log10 FDR</text>`;
  const ord = [...genes].sort((a, b) => (b.verdict === "Supported") - (a.verdict === "Supported"));
  for (const r of ord.reverse()) s += `<circle cx="${x(Math.max(-ext, Math.min(ext, r.est)))}" cy="${y(Math.min(ymax, -Math.log10(Math.max(r.fdr, 1e-300))))}" r="3.6" fill="${VCOL(r.verdict)}" fill-opacity=".85"${attr(tip(r.gene, [`log2 FC <b>${f2(r.est)}</b>, FDR ${fp(r.fdr)}`, `${r.k_same} of ${r.k} datasets in this direction (${r.k_sig} significant alone)`, `I² ${Math.round(100 * (r.i2 || 0))}% · <b>${esc(r.verdict)}</b>`]), "#gene/" + enc(r.gene))}/>`;
  const lab = [...genes].sort((a, b) => a.fdr - b.fdr).slice(0, 10);
  for (const r of lab) s += `<text x="${x(Math.max(-ext, Math.min(ext, r.est))) + 5}" y="${y(Math.min(ymax, -Math.log10(Math.max(r.fdr, 1e-300)))) - 4}" style="font-style:italic" pointer-events="none">${esc(r.gene)}</text>`;
  return s + "</svg>";
}

function svyDeSection(g, st) {
  const summ = svyRows("de_summary").filter(r => svyIn(r, g) && r.cell_class !== "ALL" || svyIn(r, g) && r.cell_class === "ALL").filter(r => r.n_up + r.n_down > 0)
    .sort((a, b) => (b.n_up + b.n_down) - (a.n_up + a.n_down));
  if (!summ.length) return `<section class="card"><h2>Consensus genes</h2><div class="empty">No gene changes in the same direction in ${SVY.params.min_datasets || 2}+ datasets of this group at FDR &lt; ${SVY.params.fdr ?? 0.05}.</div></section>`;
  const d = summ.find(r => r.cell_class === st.d) ? st.d : summ[0].cell_class, st2 = Object.assign({}, st, {d});
  const genes = svyRows("de").filter(r => svyIn(r, g) && r.cell_class === d);
  const chips = dir => genes.filter(r => r.verdict === "Supported" && (dir > 0 ? r.est > 0 : r.est < 0)).sort((a, b) => a.fdr - b.fdr).slice(0, 24)
    .map(r => `<a class="svy-g" href="#gene/${enc(r.gene)}" data-tip="${esc(tip(r.gene, [`log2 FC ${f2(r.est)}, FDR ${fp(r.fdr)}`, `${r.k_same}/${r.k} datasets`]))}">${esc(r.gene)}<small>${r.k_same}/${r.k}</small></a>`).join("") || `<span class="sub">none</span>`;
  return `<section class="card"><div class="sechead"><div><h2>Consensus genes</h2><p>Genes changed in the same direction in most datasets of the group (edgeR per dataset, pooled per gene).</p></div></div>
  <div class="two"><div>${svyStrip(summ.slice(0, 30), st2)}<p class="note">Reading: bars count consensus genes per cell class (meta FDR &lt; ${SVY.params.fdr ?? 0.05} and the same direction in ≥ ${Math.round(100 * (SVY.params.dir_share ?? .75))}% of the datasets, at least ${SVY.params.min_datasets || 2}); click a class to see its genes.</p></div>
  <div><h3>${esc(cname(d))}</h3>${genes.length ? svyVolcano(genes) : `<div class="empty">No rated genes.</div>`}${svyLegend()}<p class="note">Reading: each dot is a gene, right = higher in cases, up = more significant across datasets; colour is its rating. Click a gene for its page.</p></div></div>
  <div class="two"><div><h3>Up in ${esc(CASES)} (top by FDR, datasets agreeing / tested)</h3><div class="svy-chips">${chips(1)}</div></div><div><h3>Down in ${esc(CASES)}</h3><div class="svy-chips">${chips(-1)}</div></div></div></section>`;
}

function svyMatrix(mods, dsets, rec, st) {  // module x dataset: Jaccard of the dataset's own module with the consensus genes
  const cw = 30, ch = 22, LW = 250, CH = 110, W = LW + dsets.length * cw + 70, H = CH + mods.length * ch + 6;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
  dsets.forEach((d, j) => { s += `<text transform="translate(${LW + j * cw + cw / 2},${CH - 6}) rotate(-45)" class="link"${attr(null, "#dataset/" + enc(d))}>${esc(d)}</text>`; });
  mods.forEach((m, i) => { const y = CH + i * ch, on = m.module_id === st.m;
    s += `<text x="${LW - 8}" y="${y + ch / 2 + 4}" text-anchor="end" class="link" style="${on ? "font-weight:600" : ""}"${attr(tip(m.label, [`${m.n_genes} genes; in ${m.k_datasets} of ${m.n_datasets_with_class} datasets`]), svyHref(st, {m: m.module_id}))}>${esc(m.label)}</text>`;
    dsets.forEach((d, j) => { const r = rec[m.module_id + "|" + d], x = LW + j * cw;
      if (!r) { s += `<rect x="${x + 1}" y="${y + 1}" width="${cw - 2}" height="${ch - 2}" fill="var(--bg)" stroke="var(--grid)"/>`; return; }
      const v = r.member ? r.jaccard : 0;
      s += `<rect x="${x + 1}" y="${y + 1}" width="${cw - 2}" height="${ch - 2}" fill="${r.member ? mix(css("--accent-soft"), css("--accent"), Math.min(1, v / 0.6)) : css("--mid")}"${attr(tip(`${m.label} · ${d}`, [r.member ? `found here: Jaccard <b>${f2(v)}</b> with the consensus genes` : "class measured, module not found"]), svyHref(st, {m: m.module_id}))}/>`; }); });
  return s + "</svg>";
}

function svyModSection(g, st) {
  const mods = (SVY.modules || []).filter(m => m.species === g.species && (m.model || "") === (g.model || "") && m.region === g.region);
  if (!mods.length) return `<section class="card"><h2>Recurring gene modules</h2><div class="empty">No co-expression module recurred in ${SVY.params.min_datasets || 2}+ datasets of ${esc(svySp(g))} ${esc(g.region)}.</div></section>`;
  const ids = new Set(mods.map(m => m.module_id)), rec = {}, ds = new Set();
  for (const r of svyRows("recurrence")) if (ids.has(r.module_id)) { rec[r.module_id + "|" + r.dataset] = r; ds.add(r.dataset); }
  const dsets = DSORDER.filter(d => ds.has(d)).concat([...ds].filter(d => !DSORDER.includes(d)));
  const mm = svyRows("module_meta").filter(r => ids.has(r.module_id)), MM = {};
  for (const r of mm) MM[r.module_id + "|" + r.factor] = r;
  const facs = [...new Set(mm.map(r => r.factor))].sort((a, b) => (b === g.contrast) - (a === g.contrast) || ["sex", "age", "stage"].indexOf(a) - ["sex", "age", "stage"].indexOf(b) || a.localeCompare(b));
  const sel = mods.find(m => m.module_id === st.m) || mods[0];
  const heat = heatmap(mods.map(m => ({key: m.module_id, label: m.label, href: svyHref(st, {m: m.module_id})})), facs.map(f => ({key: f, label: svyFac(f)})),
    (r, c) => { const x = MM[r.key + "|" + c.key]; return x ? {v: x.est, sig: x.fdr < (SVY.params.fdr ?? .05), tip: tip(`${r.label} · ${svyFac(c.key)}`, [`pooled ${["age", "stage"].includes(c.key) ? "Fisher z of Spearman ρ" : "Hedges' g"} <b>${f2(x.est)}</b>, FDR ${fp(x.fdr)}`, `${x.k_same}/${x.k} datasets in this direction · I² ${Math.round(100 * (x.i2 || 0))}%`, `<b>${esc(x.verdict)}</b>`]), href: svyHref(st, {m: r.key})} : null; },
    {cw: 56, labelW: 250, colH: 120, max: 1});
  const genes = (SVY.module_genes || {})[sel.module_id] || [];
  const selFac = facs.map(f => MM[sel.module_id + "|" + f]).filter(Boolean);
  return `<section class="card"><div class="sechead"><div><h2>Recurring gene modules</h2><p>Genes that rise and fall together across donors within a cell class, found separately in each dataset and kept when they recur.</p></div></div>
  <div class="two"><div><h3>Where each module was found</h3>${svyMatrix(mods, dsets, rec, st)}<p class="note">Reading: a blue cell means the dataset's own module overlaps the consensus genes (darker = larger Jaccard overlap); grey = the class was measured but the module was not found; blank = class not measured.</p></div>
  <div><h3>What the module scores track</h3>${facs.length ? heat : `<div class="empty">No association could be tested.</div>`}<p class="note">Reading: red = higher module score in cases (or in males, or with age or stage), blue = lower; a dot marks pooled FDR &lt; ${SVY.params.fdr ?? 0.05}.</p></div></div>
  <h3>${esc(sel.label)}: ${sel.n_genes} genes, in ${sel.k_datasets} of ${sel.n_datasets_with_class} datasets</h3>
  <div class="svy-chips">${genes.map(x => `<a class="svy-g" href="#gene/${enc(x)}">${esc(x)}</a>`).join("")}${sel.n_genes > genes.length ? `<span class="sub">and ${sel.n_genes - genes.length} more</span>` : ""}</div>
  ${selFac.length ? `<p class="mtxt">${selFac.map(x => `${esc(svyFac(x.factor))}: ${ratingBadge(x)} (${f2(x.est)}, FDR ${fp(x.fdr)})`).join(" · ")}</p>` : ""}
  <p class="note">Module of <a href="#cell/${enc(sel.cell_class)}">${esc(cname(sel.cell_class))}</a>; genes ordered by how many datasets' modules hold them.</p></section>`;
}

pages.survey = (a) => {
  if (!SVY) return `<div class="empty">The survey has not been run for this ${esc(NOUN)} (oktopy survey).</div>`;
  const q = a && typeof a === "object" ? a : {};
  const G = SVY.groups || [];
  if (!G.length) return `<h1>Across datasets</h1><div class="empty">No comparison had ${SVY.params.min_datasets || 2} or more datasets.</div>`;
  const gi = Math.max(0, G.findIndex(g => svyKey(g) === q.g)), g = G[gi], st = {g: svyKey(g), c: q.c || "", d: q.d || "", m: q.m || ""};
  // the tiles count the comparison on screen only: human results and a mouse model's are never added together
  const inGroup = r => (r.species || "") === (g.species || "") && (r.model || "") === (g.model || "");
  const n = {}; for (const r of (SVY.counts || []).filter(inGroup)) { n[r.kind] = n[r.kind] || {}; n[r.kind][r.verdict] = (n[r.kind][r.verdict] || 0) + r.n; }
  const sup = k => (n[k] || {})["Supported"] || 0;
  const nMod = (SVY.modules || []).filter(inGroup).length;
  const opts = G.map((x, i) => `<option value="${esc(svyKey(x))}"${i === gi ? " selected" : ""}>${esc(svyGroupLabel(x))}</option>`).join("");
  const sp = [...new Set(G.map(svySp))];
  return `<h1>Across datasets</h1>
  <p class="lead">What the harmonised datasets show when compared directly, without any paper's claim: cell-type shares, genes and gene modules that change the same way in several datasets. Each result is rated by one fixed rule and kept apart from the ratings of published claims.</p>
  <p class="mtxt">The four numbers below are for <b>${esc(svySp(g))}</b> alone; pick another comparison to see its own.</p><div class="tiles"><div class="tile"><b>${sup("composition")}</b><span>composition changes supported</span></div><div class="tile"><b>${sup("de_gene").toLocaleString()}</b><span>consensus genes supported</span></div>
  <div class="tile"><b>${nMod}</b><span>recurring gene modules</span></div><div class="tile"><b>${sup("module")}</b><span>module associations supported</span></div></div>
  <section class="card"><div class="sechead"><div><h2>${esc(svyGroupLabel(g))}</h2><p>Datasets are pooled only within one species, model, tissue and comparison (${sp.map(esc).join(", ")}); mouse models are never pooled.</p></div>
  <div class="controls"><select class="svy-sel" aria-label="Comparison" onchange="location.hash=svyHref({g:this.value},{})">${opts}</select></div></div></section>
  ${svyCompSection(g, st)}${svyDeSection(g, st)}${svyModSection(g, st)}
  <section class="card"><h2>How these are rated</h2><p class="mtxt">Each pooled result gets a verdict from one rule: <b>Supported</b> when the pooled FDR is below ${SVY.params.fdr ?? 0.05} and at least ${Math.round(100 * (SVY.params.dir_share ?? .75))}% of the datasets (and at least two) point the same way; <b>Partly supported</b> when only one of the two holds (or FDR &lt; 0.25 with the agreement met); otherwise <b>Inconclusive</b>. Certainty starts high with three or more datasets (moderate with two) and drops for heterogeneity (I² above ${Math.round(100 * (SVY.params.i2_high ?? .5))}% and above 75%), for disagreeing datasets and for a partial verdict. These are descriptions of the data, not tests of anyone's claim; they never enter a claim's rating.</p></section>`;
};
