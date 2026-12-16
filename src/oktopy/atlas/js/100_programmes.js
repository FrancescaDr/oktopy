// --- programmes
pages.programmes = () => {
  const g = groupsOf(orderedProgs());
  return `<h1>Transcriptional programmes</h1><p class="lead">Gene programmes scored in every donor and cell type: the core stress response, the glial states published by individual studies, inflammation pathways and metabolism. Cards show the strongest pooled change, ${esc(F.case_label || "cases vs controls")}.</p>
  ${GROUP_ORDER.filter(k => g[k]).map(k => `<h3>${esc(k)}</h3><div class="grid4">${g[k].map(p => { const rs = D.prog.filter(r => r.programme === p && r.test === MAIN);
    const best = rs.slice().sort((a, b) => Math.abs(b.est) - Math.abs(a.est))[0], nsig = rs.filter(r => r.fdr < 0.05).length;
    return `<div class="ccard statecard" style="border-left-color:${best ? divColor(best.est, .8) : "var(--line)"}" data-href="#programme/${enc(p)}"><div class="n">${esc(pname(p))}</div><div class="sub">${best ? `strongest: ${esc(cname(best.cell_class))} g ${best.est > 0 ? "+" : ""}${f2(best.est)}` : "–"}</div><div class="sub">${nsig} of ${rs.length} cell types FDR &lt; 0.05</div></div>`; }).join("")}</div>`).join("")}`;
};
const KW = p => { const m = {"heat response": ["heat", "HSP", "chaperone", "HSF1"], "chaperone folding": ["chaperone", "HSP"], "unfolded protein response": ["UPR", "unfolded"], "hypoxia": ["hypoxi"], "cold-inducible (CIRBP, RBM3)": ["CIRBP", "RBM3"],
  "oxidative phosphorylation": ["oxidative phosph", "OXPHOS", "mitochondri"], "inflammatory response": ["inflamm"], "TNFa / NF-kB": ["TNF", "NF-kB", "NF-κB"], "interferon gamma": ["interferon"]}[p];
  if (m) return m; const inner = (p.match(/^(.*?)(,|\()/) || [, p])[1].trim(); return [inner.replace(/ (astrocytes|microglia|oligodendrocytes|cells|DA subtype)$/i, "").trim() || inner]; };
pages.programme = (p, cellSel) => {
  if (!PROG[p] && !D.prog.some(r => r.programme === p)) return `<div class="empty">Unknown programme.</div>`;
  const rs = D.prog.filter(r => r.programme === p && r.test === MAIN);
  const cells = CELLS.filter(c => D.prog.some(r => r.programme === p && r.cell_class === c));
  const cell = cells.includes(cellSel) ? cellSel : (cells.includes("ALL") ? "ALL" : rs.slice().sort((a, b) => Math.abs(b.est) - Math.abs(a.est))[0]?.cell_class || cells[0]);
  const byCell = cells.map(c => { const r = progRow(p, c, MAIN); return {label: cname(c), est: r?.est, lo: r ? r.est - 1.96 * r.se : null, hi: r ? r.est + 1.96 * r.se : null, sig: r && r.fdr < 0.05, tip: r && progTip(r), href: `#programme/${enc(p)}/${enc(c)}`, labelHref: "#cell/" + enc(c)}; });
  const tests = [...new Set(D.prog.filter(r => r.programme === p).map(r => r.test))].filter(t => t !== MAIN && ![F.stage_test || "stage", "age", "post-mortem interval"].includes(t));
  const byTest = tests.map(t => { const r = progRow(p, cell, t); return {label: (TESTS[t] || t).replace(" vs control", ""), est: r?.est, lo: r ? r.est - 1.96 * r.se : null, hi: r ? r.est + 1.96 * r.se : null, sig: r && r.fdr < 0.05, tip: r && progTip(r)}; });
  const cov = [F.stage_test || "stage", "age", "post-mortem interval"].map(t => { const r = progRow(p, cell, t); return {label: t, est: r?.est, lo: r ? r.est - 1.96 * r.se : null, hi: r ? r.est + 1.96 * r.se : null, sig: r && r.fdr < 0.05, tip: r && progTip(r)}; });
  const hasRegion = D.region.some(r => r.programme === p), het = D.het.filter(h => h.programme === p);
  const regCells = CELLS.filter(c => D.region.some(r => r.programme === p && r.cell_class === c)), rc = regCells.includes(cell) ? cell : regCells[0];
  const spec = D.spec.filter(s => s.programme === p);
  const kws = KW(p).map(k => k.toLowerCase());
  const cl = claimsAbout(x => kws.some(k => `${x.statement} ${x.cell_state}`.toLowerCase().includes(k)));
  return `<div class="crumb"><a href="#programmes">Programmes</a> › ${esc(PROG[p]?.group || "")}</div><h1>${esc(pname(p))}</h1>
  <section class="card"><div class="two"><div><h2>In which cells</h2><p class="sub">${esc(F.case_label || "cases vs controls")}, Hedges' g with 95% CI. Click a row to focus that cell type below.</p>${sigLegend}${forest(byCell, {width: 560, labelW: 170, axis: "Hedges' g"})}</div>
  <div><h2>${esc(cname(cell))}: by diagnosis and stage</h2><p class="sub">Each group vs controls.</p>${forest(byTest, {width: 520, labelW: 190, axis: "Hedges' g"})}<h3>Correlation with</h3>${forest(cov, {width: 520, labelW: 190, axis: "Fisher z"})}
  <div class="controls">Cell type: <select onchange="location.hash='#programme/${enc(p)}/'+encodeURIComponent(this.value)">${cells.map(c => `<option value="${esc(c)}" ${c === cell ? "selected" : ""}>${esc(cname(c))}</option>`).join("")}</select></div></div></div></section>
  ${hasRegion ? (() => { const bv = brainVals(p, rc), rk = Object.entries(bv).sort((a, b) => b[1].v - a[1].v); return `<section class="card"><h2>Where in the brain · ${esc(cname(rc))}</h2>${divLegend("lower in " + CASES, "higher in " + CASES, "Hedges' g")}${brain(bv, {max: 1, extra: `<h3>Ranked</h3>${hbars(rk.map(([st, x]) => ({label: st, v: x.v, sig: x.p < 0.05, tip: x.tip, href: "#region/" + enc(st)})), {width: 520, labelW: 170, axis: "Hedges' g"})}`})}</section>`; })() : ""}
  ${spec.length ? `<section class="card"><h2>Other disorders (PsychAD)</h2>${heatmap([...new Set(spec.map(s => s.cell_class))].map(c => ({key: c, label: c})), [...new Set(spec.map(s => s.group))].map(g => ({key: g, label: g})), (r, c) => { const x = spec.find(s => s.cell_class === r.key && s.group === c.key); return x && {v: x.effect_sd, sig: x.fdr < 0.05, tip: tip(`${x.group} · ${x.cell_class}`, [`effect ${f2(x.effect_sd)} SD, FDR ${fp(x.fdr)}`, `${x.n_group} cases`])}; }, {max: .8, cw: 52, labelW: 160, colH: 130})}</section>` : ""}
  ${het.length ? `<section class="card"><h2>How many patients carry it</h2><p class="sub">Share of cases above the 95th percentile of controls (5% expected by chance).</p>${hbars(het.map(h => ({label: cname(h.cell_class), v: h.share_above, color: css("--pos"), tip: tip(cname(h.cell_class), [`${pct(h.share_above, 1)}% of ${h.n_cases} cases above the control 95th percentile`])})), {width: 560, labelW: 170, positive: true, axis: "share of cases"})}</section>` : ""}
  <section class="card"><h2>Related published claims (${cl.length})</h2><p class="sub">Claims whose statement or state mentions: ${kws.map(esc).join(", ")}.</p>${claimTable(cl, {limit: 60})}</section>`;
};
