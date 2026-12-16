// The Overview tab is gone (0.10): Home has the summary, the question box and "How solid is the published literature";
// this page stays, without a tab, for the pooled figures and the reference knowledge (linked from Home and Methods),
// so old #overview/<section> links keep working; #overview/sec-lit goes to its new place on Home.
const OV_MOVED = {"sec-lit": "#home/sec-lit", ask: "#ask"};
pages.overview = () => {
  const s = D.stats, kf = F.key_findings || [];
  const h = location.hash.slice(1).split("?")[0].split("/"), anc = h[0] === "overview" ? decodeURIComponent(h[1] || "") : "";
  if (OV_MOVED[anc]) { setTimeout(() => location.replace(OV_MOVED[anc]), 0); return pages.home(); }
  return `<div class="crumb"><a href="#home">${esc(F.crumb || F.title || "Home")}</a> › Figures and reference</div>
  <h1>Figures across datasets and reference knowledge</h1>
  <p class="lead">${s.datasets} datasets harmonised with donors as the unit, and the ${s.claims} main claims of ${s.papers} studies re-tested in their own data and in the other datasets. This page gathers the pooled figures and what other kinds of evidence have established; <a href="#home/sec-lit">how solid the literature is by theme</a> is on the home page.</p>
  ${secSpecies()}
  ${kf.length ? `<h3>Key findings</h3><div class="findings">${kf.map(f => `<div class="finding" data-href="${esc(f.href || "#claims")}"><span class="k">${esc(f.label || "")}</span><span class="t">${esc(f.title || "")}</span><div class="sub">${esc(f.text || "")}</div></div>`).join("")}</div>` : ""}
  ${secFindings()}${secBackground()}${secComposition()}${secProgrammes()}${secBrain()}${secStages()}${secSpec()}${secGenetics()}${secData()}`;
};
// a long list as two columns, the first n items shown and the rest behind "show all"
const ovList = (items, n = 8) => `<ul class="stlist ov2">${items.slice(0, n).join("")}</ul>${items.length > n ? `<details class="ovmore"><summary class="sub">Show all ${items.length}</summary><ul class="stlist ov2">${items.slice(n).join("")}</ul></details>` : ""}`;
// --- species: human and mouse evidence side by side ([tests] match_species)
function secSpecies() {
  if (!SPLIT) return "";
  const pub = D.claims.filter(c => !isF(c));
  return `<section class="card" id="sec-species"><div class="sechead"><div><h2>${SPECIES.map(spName).join(" and ")} evidence, kept apart</h2><p>Each claim is re-tested only in datasets of its own species, so a mouse finding is never counted as human evidence or the reverse. Below, for each species: how its claims fared, and the consensus statements the claims add up to (the statements are the quickest way into the atlas).</p></div></div>
  <div class="legend">${rsegs(pub).map(g => `<span><i style="background:${g.color}"></i>${g.label}</span>`).join("")}</div>
  <div class="spgrid">${SPECIES.map(sp => { const cl = pub.filter(c => spOfC(c).length === 1 && spOfC(c)[0] === sp), ds = D.datasets.filter(d => spOfD(d) === sp), st = D.statements.filter(s => stmtSp(s) === sp);
    return `<div><h3>${spPill(sp)}${cl.length} claims · ${ds.length} datasets · ${ds.reduce((a, d) => a + (+d.n_donors || 0), 0).toLocaleString()} ${sp === "human" ? "donors" : "animals or donors"}</h3>
    ${stacked([{label: "claims", href: "#claims?species=" + sp, segs: rsegs(cl)}], {width: 560, labelW: 70})}
    ${st.length ? `<div class="sub" style="margin:10px 0 2px">${st.length} consensus statements</div>${ovList(st.map(s => `<li data-href="#statement/${enc(s.statement_id)}"><span class="badge"><i style="background:${VERDICT_COL(s.verdict)}"></i>${esc(s.verdict)}</span> ${esc(s.short || s.statement)}</li>`), 6)}` : ""}
    <div class="note"><a href="#claims?species=${enc(sp)}">All ${spName(sp).toLowerCase()} claims →</a>${st.length ? ` · <a href="${SYNTH ? "#summary" : "#consensus?species=" + enc(sp)}">${spName(sp)} statements →</a>` : ""}</div></div>`; }).join("")}</div>
  ${(() => { const x = D.statements.filter(s => stmtSp(s) === "across"), n = pub.filter(c => spOfC(c).length > 1).length; return x.length || n ? `<div class="note">${n ? `${n} claims span species. ` : ""}${x.length ? `${x.length} statements compare species: <a href="${SYNTH ? "#summary/sum-across" : "#consensus?species=across"}">across species →</a>` : ""}</div>` : ""; })()}</section>`;
}
// --- this study's findings, rated like published claims
function secFindings() {
  const fs = D.claims.filter(isF).sort((a, b) => ratingScore(a) - ratingScore(b));
  if (!fs.length) return "";
  const rows = fs.map(c => ({label: c.statement.length > 70 ? c.statement.slice(0, 68) + "…" : c.statement, est: c.est, lo: c.lo, hi: c.hi, sig: /^Supported/.test(c.verdict),
    color: /^Supported/.test(c.verdict) ? css("--good") : /Contradicted/.test(c.verdict) ? css("--crit") : css("--none"), href: "#claim/" + enc(c.id),
    tip: tip(c.statement, [`${esc(c.verdict)}, ${esc((c.certainty || "").toLowerCase())} certainty`, `pooled SMD ${f2(c.est)} (${f2(c.lo)} to ${f2(c.hi)}), ${c.k_cohorts} cohorts`, esc(c.reasons || "")]),
    note: `${c.verdict} · ${(c.certainty || "").toLowerCase()}`}));
  return `<section class="card" id="sec-findings"><div class="sechead"><div><h2>This study's findings, rated like any claim</h2><p>${fs.length} findings of the re-analysis, each linked to the results table that produced it and rated with the same rules as the published claims. Effect: pooled standardised mean difference, positive = in the stated direction (for no-difference findings, the raw effect; the shaded band marks the ±0.2 equivalence margin).</p></div></div>
  <div style="overflow-x:auto">${forest(rows, {width: 1180, labelW: 470, rowH: 24, axis: "pooled effect (SMD), positive = as stated", max: 1.2, noteW: 170, band: 0.2})}</div></section>`;
}
// --- composition
const compState = {contrast: MAIN, denom: "all nuclei"};
function compRows(cells, scope, st = compState) {
  return cells.map(c => { const r = D.comp.find(x => x.contrast === st.contrast && x.denominator === st.denom && x.scope === scope && x.cell_class === c);
    return {label: cname(c), est: r?.est, lo: r ? r.est - 1.96 * r.se : null, hi: r ? r.est + 1.96 * r.se : null, sig: r && r.fdr < 0.05, href: "#cell/" + enc(c),
      tip: r ? tip(`${cname(c)} · ${scope}`, [`difference in logit share <b>${f2(r.est)}</b> (CI ${f2(r.est - 1.96 * r.se)} to ${f2(r.est + 1.96 * r.se)})`, `FDR ${fp(r.fdr)} · ${r.k} datasets · I² ${pct(r.I2, 1)}%`]) : tip(cname(c), ["not estimated"])}; });
}
function secComposition() {
  if (!D.comp.length) return "";
  const scopes = (F.comp_scopes || [...new Set(D.comp.map(r => r.scope))]);
  const cells = CELLS.filter(c => D.comp.some(r => r.cell_class === c && r.denominator === compState.denom && r.contrast === compState.contrast));
  return `<section class="card" id="sec-comp"><div class="sechead"><div><h2>Which cells change</h2><p>Change in each cell type's share of nuclei, ${esc(CASES)} vs controls, pooled across datasets (random effects). Left of zero: fewer in ${esc(CASES)}; right: more.</p></div>
    <div class="controls"><select onchange="compState.denom=this.value;rerender()">${["all nuclei", "non-neuronal nuclei", "all neurons"].map(d => `<option ${d === compState.denom ? "selected" : ""}>${d}</option>`).join("")}</select>
    <select onchange="compState.contrast=this.value;rerender()">${[...new Set(D.comp.map(r => r.contrast))].map(k => `<option value="${esc(k)}" ${compState.contrast === k ? "selected" : ""}>${esc(TESTS[k] || k)}</option>`).join("")}</select></div></div>
    ${sigLegend}<div class="two" style="grid-template-columns:1fr 1fr">${scopes.map(sc => `<div><div class="pill">${esc(sc)}</div>${forest(compRows(cells, sc), {width: 560, labelW: 150, rowH: 23, axis: "Δ logit share (case − control)"})}</div>`).join("")}</div></section>`;
}
// --- programme heatmap
const progState = {test: MAIN};
function secProgrammes() {
  if (!D.prog.length) return "";
  const cells = progCells(), progs = orderedProgs().filter(p => D.prog.some(r => r.programme === p && r.test === progState.test));
  let last = null; const rows = progs.map(p => { const g = PROG[p].group; const r = {key: p, label: pname(p), href: "#programme/" + enc(p), group: g !== last ? g : null}; last = g; return r; });
  const cols = cells.map(c => ({key: c, label: cname(c), href: "#cell/" + enc(c)}));
  const isCorr = [F.stage_test || "stage", "age", "post-mortem interval"].includes(progState.test);
  return `<section class="card" id="sec-prog"><div class="sechead"><div><h2>What changes inside the cells</h2><p>Transcriptional programmes (rows) scored per donor in each cell type (columns), then compared ${esc(TESTS[progState.test])} and pooled across datasets. Red = higher in ${esc(CASES)}, blue = lower. Click a row or column to explore it.</p></div>
    <div class="controls"><select onchange="progState.test=this.value;rerender()">${Object.entries(TESTS).map(([k, v]) => `<option value="${k}" ${k === progState.test ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div></div>
    ${divLegend("lower in " + CASES, "higher in " + CASES, isCorr ? "Fisher z of the correlation" : "Hedges' g")}<span class="legend">● FDR &lt; 0.05</span>
    <div style="overflow-x:auto">${heatmap(rows, cols, (r, c) => { const x = progRow(r.key, c.key, progState.test); return x && {v: x.est, sig: x.fdr < 0.05, tip: progTip(x), href: "#programme/" + enc(r.key) + "/" + enc(c.key)}; }, {max: isCorr ? 0.4 : 0.8, labelW: 300})}</div></section>`;
}
// --- brain
const brainState = {prog: (D.region[0] || {}).programme, cell: "ALL"};
function brainVals(prog, cell) { const v = {}; for (const r of D.region.filter(r => r.programme === prog && r.cell_class === cell)) v[r.site] = {v: r.est, p: r.p, donors: r.donors, tip: tip(`${r.site} · ${pname(prog)} · ${cname(cell)}`, [`Hedges' g <b>${f2(r.est)}</b> (CI ${f2(r.est - 1.96 * r.se)} to ${f2(r.est + 1.96 * r.se)}), p ${fp(r.p)}`, `${r.donors} donors · ${esc(split(r.datasets).join(", "))}`])}; return v; }
function brainControls(st, cb) {
  const progs = [...new Set(D.region.map(r => r.programme))], cells = CELLS.filter(c => D.region.some(r => r.programme === st.prog && r.cell_class === c));
  if (!cells.includes(st.cell)) st.cell = cells[0];
  return `<div class="controls"><select onchange="${cb}.prog=this.value;rerender()">${progs.map(p => `<option value="${esc(p)}" ${p === st.prog ? "selected" : ""}>${esc(pname(p))}</option>`).join("")}</select>
  <select onchange="${cb}.cell=this.value;rerender()">${cells.map(c => `<option value="${esc(c)}" ${c === st.cell ? "selected" : ""}>${esc(cname(c))}</option>`).join("")}</select></div>`;
}
function secBrain() {
  if (!D.region.length || !D.anat.length) return "";
  const v = brainVals(brainState.prog, brainState.cell), ranked = Object.entries(v).sort((a, b) => b[1].v - a[1].v);
  return `<section class="card" id="sec-brain"><div class="sechead"><div><h2>Where in the brain</h2><p>Case–control difference per brain region, pooled over the datasets that sampled it. Dark outline: p &lt; 0.05.${F.site_stage_note ? " " + esc(F.site_stage_note) : ""} Hover or click a structure.</p></div>${brainControls(brainState, "brainState")}</div>
  ${divLegend("lower in " + CASES, "higher in " + CASES, "Hedges' g")}
  ${brain(v, {max: 1, extra: `<h3>Ranked</h3>${hbars(ranked.map(([s, x]) => ({label: s, v: x.v, sig: x.p < 0.05, tip: x.tip, href: "#region/" + enc(s)})), {width: 520, labelW: 170, axis: "Hedges' g"})}`})}
  <div class="note">${esc(F.brain_note || "Outlines from the ggseg atlases (Desikan–Killiany cortical parcels, FreeSurfer subcortical segmentation; left hemisphere for cortex). Dashed: not sampled for this selection.")}</div></section>`;
}
// --- stages
function stagePts(prog, cell) {
  return (F.stage_tests || []).map(([t, l]) => { const r = progRow(prog, cell, t);
    return {label: l, est: r?.est, se: r?.se, sig: r && r.fdr < 0.05, tip: r ? progTip(r) : null}; });
}
function secStages() {
  if (!(F.stage_tests || []).length || !D.prog.length) return "";
  const core = F.stage_programmes || [];
  return `<section class="card" id="sec-stage"><div class="sechead"><div><h2>When along the disease</h2><p>Programmes in all cells, compared with controls at each stage. Filled: FDR &lt; 0.05.</p></div></div>
  <div class="three">${core.map(p => `<div>${stageChart(stagePts(p, "ALL"), {title: pname(p), href: "#programme/" + enc(p)})}</div>`).join("")}</div><div class="note">y axis: Hedges' g vs controls. Stage groups come from the datasets with staging.</div></section>`;
}
// --- specificity
const specState = {cell: "Oligodendrocytes"};
function secSpec() {
  if (!D.spec.length) return "";
  const cells = [...new Set(D.spec.map(r => r.cell_class))], groups = [...new Set(D.spec.map(r => r.group))];
  if (!cells.includes(specState.cell)) specState.cell = cells[0];
  const progs = [...new Set(D.spec.filter(r => r.cell_class === specState.cell).map(r => r.programme))];
  const rows = progs.map(p => ({key: p, label: pname(p), href: "#programme/" + enc(p)})), cols = groups.map(g => ({key: g, label: g}));
  return `<section class="card" id="sec-spec"><div class="sechead"><div><h2>Is it specific to ${esc(F.disease || "the disease")}?</h2><p>${esc((F.captions || {}).spec || "Each diagnosis compared with controls; effect in control SD units.")}</p></div>
  <div class="controls"><select onchange="specState.cell=this.value;rerender()">${cells.map(c => `<option ${c === specState.cell ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div></div>
  ${divLegend("lower than controls", "higher than controls", "effect (control SD)")}<span class="legend">● FDR &lt; 0.05</span>
  <div style="overflow-x:auto">${heatmap(rows, cols, (r, c) => { const x = D.spec.find(s => s.programme === r.key && s.group === c.key && s.cell_class === specState.cell);
    return x && {v: x.effect_sd, sig: x.fdr < 0.05, tip: tip(`${pname(x.programme)} · ${x.group}`, [`effect <b>${f2(x.effect_sd)}</b> SD (p ${fp(x.p)}, FDR ${fp(x.fdr)})`, `${x.n_group} cases vs ${x.n_ctrl} controls · ${pct(x.share_above_ctrl95, 1)}% above the control 95th percentile`])}; }, {max: 0.8, cw: 52, labelW: 300, colH: 130})}</div></section>`;
}
// --- genetics
const genState = {set: "specificity"};
const SETNAME = s => (F.gene_set_names || {})[s] || s;
function secGenetics() {
  if (!D.gen.length) return "";
  const sets = [...new Set(D.gen.map(g => g.set_type))];
  const rows = D.gen.filter(g => g.set_type === genState.set && g.k >= 3).sort((a, b) => (b.z ?? 0) - (a.z ?? 0));
  return `<section class="card" id="sec-gen"><div class="sechead"><div><h2>Where genetic risk converges</h2><p>${esc((F.captions || {}).gen || "Enrichment of genetic risk in each cell type's gene sets, combined across datasets (Stouffer z, one-sided). Bars at full colour: p < 0.05.")}</p></div>
  <div class="controls"><select onchange="genState.set=this.value;rerender()">${sets.map(s => `<option value="${esc(s)}" ${s === genState.set ? "selected" : ""}>${esc(SETNAME(s))}</option>`).join("")}</select></div></div>
  ${!(F.overlap_sets || []).includes(genState.set) && rows.some(r => r.z != null) ? hbars(rows.map(r => ({label: cname(r.cell_class), v: r.z, sig: r.p < 0.05, color: r.z > 0 ? css("--pos") : css("--none"), href: "#cell/" + enc(r.cell_class), tip: tip(cname(r.cell_class), [`z <b>${f2(r.z)}</b>, p ${fp(r.p)} · ${r.k} datasets`, `significant in: ${esc(r.datasets_p05 || "none")}`])})), {width: 640, labelW: 170, axis: "combined z"})
    : `<p class="sub">Overlap of ${esc(SETNAME(genState.set))} with each cell type's genes, combined by a binomial test over datasets.</p><table><tr><th>Cell type</th><th>p</th><th>datasets</th><th>significant in</th></tr>${rows.sort((a, b) => a.p - b.p).map(r => `<tr data-href="#cell/${enc(r.cell_class)}"><td>${esc(cname(r.cell_class))}</td><td class="num">${fp(r.p)}</td><td class="num">${r.k}</td><td class="sub">${esc(r.datasets_p05 || "")}</td></tr>`).join("")}</table>`}</section>`;
}
// --- literature
function themeSegs(t) {
  const untested = Math.max(0, t.claims - t.tested);
  return [{k: "holds", n: (t.robust || 0) + (t.supported || 0), color: css("--good"), label: "Holds (robust or supported)"}, {k: "mixed", n: t.inconsistent || 0, color: css("--warn"), label: "Inconsistent"},
    {k: "nr", n: t.not_replicated || 0, color: css("--none"), label: "Not replicated"}, {k: "con", n: t.contradicted || 0, color: css("--crit"), label: "Contradicted"}, {k: "un", n: untested, color: css("--untested"), label: "Not testable in these data"}];
}
const RSEG = [["Supported, high or moderate certainty", c => /^Supported/.test(c.verdict) && ["High", "Moderate"].includes(c.certainty), "var(--good)"],
  ["Supported, low or very low certainty", c => /^Supported/.test(c.verdict) && !["High", "Moderate"].includes(c.certainty), "var(--good-soft)"],
  ["Likely supported", c => c.verdict === "Likely supported", "var(--likely)"], ["Partly supported", c => c.verdict === "Partly supported", "var(--warn)"], ["Inconclusive or no effect", c => ["Inconclusive", "No effect"].includes(c.verdict), "var(--none)"],
  ["Likely not", c => c.verdict === "Likely not", "var(--unlikely)"], ["Contradicted", c => c.verdict === "Contradicted", "var(--crit)"], ["Untested", c => !c.verdict || c.verdict === "Untested", "var(--untested)"]];
const rsegs = list => RSEG.map(([l, f, col]) => ({n: list.filter(f).length, color: css(col.slice(4, -1)), label: l}));
// "How solid is the published literature?" (on Home since 0.10): claims by theme (and species), each bar the ratings of
// its claims; o.limit shows the best-supported themes first and the rest behind "show all"
function secLiterature(o = {}) {
  const themes = [...new Set(D.claims.flatMap(c => split(c.themes)))];
  const themeRows = (pool, q) => themes.map(t => { const l = pool.filter(c => split(c.themes).includes(t)); return l.length ? {label: t, href: "#claims?theme=" + enc(t) + q, segs: rsegs(l), score: l.filter(RSEG[0][1]).length / l.length} : null; }).filter(Boolean).sort((a, b) => b.score - a.score);
  const n = o.limit || 1e9, bars = rows => stacked(rows.slice(0, n), {width: 860, labelW: 240}) + (rows.length > n ? `<details class="ovmore"><summary class="sub">Show all ${rows.length} themes</summary>${stacked(rows.slice(n), {width: 860, labelW: 240})}</details>` : "");
  const head = sp => `<section class="card" id="sec-lit"><div class="sechead"><div><h2>How solid is the published literature?</h2><p>The ${D.stats.claims} claims grouped by theme${sp ? " and species" : ""}, rated by verdict and certainty${glsI("certainty")} of the cross-dataset evidence (GRADE-style: starting level from independent cohorts, lowered for risk of bias, inconsistency, indirectness, imprecision and dependence${glsI("grade_downgrades")}). Click a theme to see its claims.</p></div></div>
  <div class="legend">${rsegs(D.claims).map(g => `<span><i style="background:${g.color}"></i>${g.label}</span>`).join("")}</div>`;
  if (SPLIT) return head(true) + SPECIES.map(sp => `<h3>${spPill(sp)}</h3>${bars(themeRows(D.claims.filter(c => spOfC(c).length === 1 && spOfC(c)[0] === sp), "&species=" + sp))}`).join("") + `</section>`;
  return head(false) + bars(themeRows(D.claims, "")) + `</section>`;
}
function secLiteratureOld() {
  const th = D.themes.slice().sort((a, b) => b.share_robust_or_supported - a.share_robust_or_supported);
  return `<section class="card" id="sec-lit"><div class="sechead"><div><h2>How solid is the published literature?</h2><p>The ${D.stats.claims} claims grouped by theme, with the outcome of re-testing them across datasets. Click a theme to see its claims; see the <a href="#consensus">consensus statements</a> for the 18 conclusions they add up to.</p></div></div>
  <div class="legend">${themeSegs(th[0]).map(g => `<span><i style="background:${g.color}"></i>${g.label}</span>`).join("")}</div>
  ${stacked(th.map(t => ({label: t.theme, href: "#claims?theme=" + enc(t.theme), segs: themeSegs(t)})), {width: 860, labelW: 240})}</section>`;
}
// --- data landscape
const RG_OF = F.region_group_of || {}, rgOf = r => RG_OF[r] || r;
const RG = F.region_groups || [...new Set(D.datasets.flatMap(d => split(d.regions)).map(rgOf))];
function ancShort(d) {
  try { const c = JSON.parse(d.ancestry_counts || "{}"), known = Object.entries(c).filter(([k]) => !/unknown/i.test(k)), tot = Object.values(c).reduce((a, b) => a + b, 0), kn = known.reduce((a, [, v]) => a + v, 0);
    if (!kn) return "not reported"; const [top, n] = known.sort((a, b) => b[1] - a[1])[0];
    return `${pct(n, kn)}% ${top}${kn < tot ? `, ${pct(tot - kn, tot)}% unknown` : ""} (${d.ancestry_basis.replace("_", "-")})`; } catch (e) { return d.ancestry_summary; } }
function landscape() {
  const W = 1000, LW = 260, cw = 78, RH = 26, H = 40 + D.datasets.length * RH, AX = LW + RG.length * cw + 20;
  const ds = D.datasets.slice().sort((a, b) => RG.indexOf(rgOf(split(a.regions)[0])) - RG.indexOf(rgOf(split(b.regions)[0])) || b.n_donors - a.n_donors);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
  RG.forEach((g, j) => s += `<text x="${LW + j * cw + cw / 2}" y="24" text-anchor="middle" class="lab" style="font-weight:600">${g}</text>`);
  s += `<text x="${AX}" y="24" class="lab" style="font-weight:600">ancestry</text>`;
  ds.forEach((d, i) => {
    const y = 40 + i * RH + RH / 2, regs = split(d.regions);
    s += `<rect x="0" y="${y - RH / 2}" width="${W}" height="${RH}" fill="transparent"${attr(tip(d.cohort, [`${d.n_donors} donors · ${esc(d.donors_by_disease)}`, `regions: ${esc(regs.join(", "))}`, `ancestry: ${esc(d.ancestry_summary)}`]), "#dataset/" + enc(d.dataset))}/>`;
    s += `<text x="${LW - 8}" y="${y + 4}" text-anchor="end" class="link" pointer-events="none">${esc(d.label || d.dataset)}</text><line class="gr" x1="${LW}" x2="${AX - 10}" y1="${y}" y2="${y}"/>`;
    RG.forEach((g, j) => { const n = regs.filter(r => rgOf(r) === g); if (n.length) s += `<circle cx="${LW + j * cw + cw / 2}" cy="${y}" r="${4 + Math.sqrt(d.n_donors) * 0.7}" fill="${css("--accent")}" opacity=".8" pointer-events="none"/>`; });
    const known = d.ancestry_basis && d.ancestry_basis !== "not_reported";
    s += `<text x="${AX}" y="${y + 4}" style="fill:${known ? css("--ink") : css("--muted")}" pointer-events="none">${known ? esc(ancShort(d)) : "not reported"}</text>`;
  });
  return s + "</svg>";
}
function secData() {
  const known = D.datasets.filter(d => d.ancestry_basis && d.ancestry_basis !== "not_reported").length;
  return `<section class="card" id="sec-data"><div class="sechead"><div><h2>The data behind it</h2><p>Each harmonised dataset, the regions it sampled (circle size: donors) and the ancestry of its donors. ${F.data_note ? esc(F.data_note) : `Ancestry is reported for only ${known} of ${D.datasets.length} datasets, so conclusions here mostly describe brain-bank cohorts of unknown or predominantly European ancestry.`}</p></div></div>${landscape()}</section>`;
}

