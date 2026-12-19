// --- cell types
pages.cells = () => {
  const cells = CELLS.filter(c => D.comp.some(r => r.cell_class === c) || D.prog.some(r => r.cell_class === c) || D.claims.some(x => split(x.cell_types).includes(c === "ALL" ? "All" : c)));
  const fig = typeof cellFigure === "function" && D.claims.some(c => !isF(c) && split(c.cell_types).some(t => t !== "All" && t !== "ALL")) ? cellFigure() : "";
  return `<div class="pgwide"><div class="kicker">Cell types</div><h1>Cell types</h1><p class="lead">${D.comp.length || D.prog.length ? "What happens to each cell type: how its share changes, which programmes switch on or off, which genes and pathways move, and what the literature claims about it." : "What the published claims say about each cell type, and how they fared when re-tested."}</p></div>
  ${fig ? `<section class="fig"><div class="fighead"><span class="fignum">Figure 1</span><h2>Cell by cell</h2><p>The claims about each cell type${SPLIT ? ", by species" : ""}: the arrow is the direction of its share in the supported composition claims, the bar the ratings of all its claims, the number how many claims. Click a row for the cell type.</p></div>${fig}
    <div class="legend">${VORDER.filter(v => D.claims.some(c => !isF(c) && (c.verdict || "Untested") === v)).map(v => `<span><i style="background:${VCOL(v)}"></i>${esc(v)}</span>`).join("")}</div></section>` : ""}
  <h3>Every cell type</h3><div class="grid4">${cells.map(c => { const comp = D.comp.find(r => r.cell_class === c && r.scope === "all regions" && r.contrast === MAIN && r.denominator === "all nuclei");
    const ups = D.prog.filter(r => r.cell_class === c && r.test === MAIN && r.fdr < 0.05);
    const nc = D.claims.filter(x => split(x.cell_types).includes(c === "ALL" ? "All" : c)).length;
    return `<div class="ccard" data-href="#cell/${enc(c)}"><div class="n">${c === "ALL" ? "" : glyph(c, 20) + " "}${esc(cname(c))}</div>${D.comp.length ? `<div class="sub">${comp ? `share ${comp.est > 0 ? "up" : "down"} ${f2(Math.abs(comp.est))} logit${comp.fdr < 0.05 ? " (FDR &lt; 0.05)" : " (n.s.)"}` : "share not estimated"}</div>` : ""}
    <div class="sub">${D.prog.length ? `${ups.length} programmes changed · ` : ""}${nc} claims</div></div>`; }).join("")}</div>`;
};
pages.cell = c => {
  const st = {contrast: MAIN};
  const compRowsC = ["all nuclei", "non-neuronal nuclei", "all neurons"].flatMap(den => (F.comp_scopes || [...new Set(D.comp.map(r => r.scope))]).map(sc => { const r = D.comp.find(x => x.cell_class === c && x.scope === sc && x.denominator === den && x.contrast === st.contrast);
    return r && {label: `${sc} · ${den}`, est: r.est, lo: r.est - 1.96 * r.se, hi: r.est + 1.96 * r.se, sig: r.fdr < 0.05, tip: tip(`${cname(c)} · ${sc}`, [`${den}: Δ logit <b>${f2(r.est)}</b>`, `FDR ${fp(r.fdr)} · ${r.k} datasets`])}; })).filter(Boolean);
  const progs = D.prog.filter(r => r.cell_class === c && r.test === MAIN).sort((a, b) => b.est - a.est);
  const CLONE = /^[A-Z]{1,2}\d{5,6}\.\d+$/;
  const genes = D.genes.filter(g => g.cell_class === c && g.fdr < 0.05 && !CLONE.test(g.gene) && (!g.con || g.con === geneState.con));
  const up = genes.filter(g => g.est > 0).sort((a, b) => b.est - a.est).slice(0, 15), dn = genes.filter(g => g.est < 0).sort((a, b) => a.est - b.est).slice(0, 15);
  const gs = D.gsea.filter(g => g.cell_class === c);
  const gen = D.gen.filter(g => g.cell_class === c && g.k >= 3 && !(F.overlap_sets || []).includes(g.set_type));
  const claimLabel = c === "ALL" ? "All" : c;
  const cl = claimsAbout(x => split(x.cell_types).includes(claimLabel));
  const geneBar = list => hbars(list.map(g => ({label: g.gene, v: g.est, href: "#gene/" + enc(g.gene), tip: tip(g.gene, [`log fold change <b>${f2(g.est)}</b>, FDR ${fp(g.fdr)}`, `${g.k} datasets, ${pct(g.frac_dir, 1)}% same direction`])})), {width: 360, labelW: 90, rowH: 19, axis: "pooled log2 fold change"});
  return `<div class="crumb"><a href="#cells">Cell types</a> ›</div><h1>${c === "ALL" ? "" : glyph(c, 30) + " "}${esc(cname(c))}</h1>
  ${D.comp.length || D.prog.length ? `<section class="card"><div class="two"><div><h2>Share of nuclei</h2><p class="sub">${esc(F.case_label || "cases vs controls")}, by region group and denominator.</p>${compRowsC.length ? forest(compRowsC, {width: 560, labelW: 230, axis: "Δ logit share (case − control)"}) : `<div class="empty">Not estimated for this cell type.</div>`}</div>
  <div><h2>Programmes</h2><p class="sub">${esc(F.case_label || "cases vs controls")} (Hedges' g). Faded: FDR ≥ 0.05.</p>${progs.length ? hbars(progs.map(r => ({label: pname(r.programme), v: r.est, sig: r.fdr < 0.05, tip: progTip(r), href: "#programme/" + enc(r.programme) + "/" + enc(c)})), {width: 520, labelW: 270, rowH: 20, axis: "Hedges' g"}) : `<div class="empty">No programme scores.</div>`}</div></div></section>` : ""}
  ${D.genes.length ? `<section class="card"><h2>Genes most consistently changed</h2><p class="sub">Gene-level meta-analysis across datasets (all regions), FDR &lt; 0.05; ${genes.length} named genes (unnamed lncRNA clones hidden). Click a gene.</p>
  <div class="two"><div><h3>Up in ${esc(CASES)}</h3>${up.length ? geneBar(up) : `<div class="empty">none</div>`}</div><div><h3>Down in ${esc(CASES)}</h3>${dn.length ? geneBar(dn) : `<div class="empty">none</div>`}</div></div></section>` : ""}
  ${gs.length ? `<section class="card"><h2>Pathways</h2><p class="sub">Gene-set enrichment on the pooled gene ranking (Hallmark, Reactome; FDR &lt; 0.05). Bars: normalised enrichment score.</p>${hbars(gs.sort((a, b) => b.nes - a.nes).map(g => ({label: g.term.length > 52 ? g.term.slice(0, 50) + "…" : g.term, v: g.nes, tip: tip(g.term, [`${g.library} · NES <b>${f2(g.nes)}</b>, FDR ${fp(g.fdr)}`])})), {width: 820, labelW: 380, rowH: 19, axis: "NES"})}</section>` : ""}
  ${gen.length ? `<section class="card"><h2>Genetic risk</h2>${hbars(gen.map(g => ({label: SETNAME(g.set_type), v: g.z ?? 0, sig: g.p < 0.05, color: (g.z ?? 0) > 0 ? css("--pos") : css("--none"), tip: tip(SETNAME(g.set_type), [`z ${f2(g.z)}, p ${fp(g.p)}, ${g.k} datasets`])})), {width: 760, labelW: 380, axis: "combined z"})}</section>` : ""}
  <section class="card"><h2>Published claims about ${esc(cname(c).toLowerCase())} (${cl.length})</h2>${claimTable(cl)}</section>`;
};
