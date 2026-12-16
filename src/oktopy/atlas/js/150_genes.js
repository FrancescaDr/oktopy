// --- genes
pages.genes = () => {
  if (!GCONS.length) return genesPagePlain();
  const CLONE = /^[A-Z]{1,2}\d{5,6}\.\d+$/;
  const G = D.genes.filter(g => g.con === geneState.con && !CLONE.test(g.gene));
  const by = {}; for (const g of G) (by[g.gene] ??= {})[g.cell_class] = g;
  const classes = CELLS.filter(c => G.some(g => g.cell_class === c && g.fdr < 0.05));
  const best = gn => Object.values(by[gn]).reduce((a, b) => (b.fdr < a.fdr ? b : a));
  const nSig = gn => Object.values(by[gn]).filter(x => x.fdr < 0.05 && Math.sign(x.est) === Math.sign(best(gn).est)).length;
  const score = gn => nSig(gn) * 2 + (by[gn].ALL?.fdr < 0.05 ? 3 : 0) + Math.min(10, -Math.log10(Math.max(1e-300, best(gn).fdr))) / 10;
  const ranked = Object.keys(by).filter(gn => best(gn).fdr < 0.05).sort((a, b) => score(b) - score(a));
  const up = ranked.filter(gn => best(gn).est > 0).slice(0, 24), dn = ranked.filter(gn => best(gn).est < 0).slice(0, 24);
  const lab = (GCONS.find(c => c.code === geneState.con) || {}).label || geneState.con;
  const sel = GCONS.length > 1 ? `<div class="controls">Comparison <select onchange="geneState.con=this.value;rerender()">${GCONS.map(c => `<option value="${esc(c.code)}" ${c.code === geneState.con ? "selected" : ""}>${esc(c.label)}</option>`).join("")}</select></div>` : "";
  return `<div class="kicker">Genes</div><h1>Which genes change, in which cells</h1>
  <p class="lead">Every dataset's donor-level differential expression, pooled per gene and cell type. Shown here: the genes that change most consistently across datasets and cell types, then the genes the published claims name and how those claims fared. Click a gene for its page.</p>
  <div class="sechead" style="margin-top:14px"><div></div>${sel}</div>
  <section class="fig"><div class="fighead"><span class="fignum">Figure 1</span><h2>The most consistent changes, ${esc(lab)}</h2><p>Rows: genes ranked by the number of cell types in which they change in the same direction (FDR &lt; 0.05) across datasets. Colour: pooled log2 fold change, red up, blue down; a dot marks FDR &lt; 0.05. Hover a cell for the numbers.</p></div>
    <div class="two"><div><h3>Up</h3>${geneHeat(up, classes, by)}</div><div><h3>Down</h3>${geneHeat(dn, classes, by)}</div></div>
    <div class="legend"><span><i style="background:${divColor(-2, 2)}"></i>log2FC −2</span><span><i style="background:${divColor(0, 2)}"></i>0</span><span><i style="background:${divColor(2, 2)}"></i>+2</span><span>· FDR &lt; 0.05</span><span>blank: not tested in ≥ 2 datasets or not among the kept genes</span></div></section>
  ${namedGenes()}`;
};
function geneHeat(genes, classes, by) {
  if (!genes.length) return `<div class="empty">None.</div>`;
  const cw = 17, rh = 17, lw = 92, th = 120, W = lw + classes.length * cw + 4, H = th + genes.length * rh + 4;
  let s = `<svg class="gheat" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Genes by cell type">`;
  classes.forEach((c, j) => { const x = lw + j * cw + cw / 2;
    s += `<g transform="translate(${x - 7} ${th - 16})">${glyph(c, 14)}</g><text x="${x}" y="${th - 20}" transform="rotate(-60 ${x} ${th - 20})" font-size="10.5" fill="var(--ink2)">${esc(cname(c))}</text>`; });
  genes.forEach((gn, i) => { const y = th + i * rh;
    s += `<a href="#gene/${enc(gn)}"><text x="${lw - 6}" y="${y + rh / 2 + 4}" text-anchor="end" font-size="11.5" font-style="italic" fill="var(--ink)">${esc(gn)}</text></a>`;
    classes.forEach((c, j) => { const r = by[gn][c], x = lw + j * cw;
      if (!r) { s += `<rect x="${x + .5}" y="${y + .5}" width="${cw - 1}" height="${rh - 1}" fill="#fafaf8"/>`; return; }
      s += `<rect x="${x + .5}" y="${y + .5}" width="${cw - 1}" height="${rh - 1}" fill="${divColor(r.est, 2)}" data-tip="<b>${esc(gn)}</b> in ${esc(cname(c))}<br>log2FC ${f2(r.est)} · FDR ${fp(r.fdr)}<br>${r.k} datasets, ${pct(r.frac_dir, 1)}% same direction"/>${r.fdr < 0.05 ? `<circle cx="${x + cw / 2}" cy="${y + rh / 2}" r="1.9" fill="#16181d" opacity=".75" pointer-events="none"/>` : ""}`; }); });
  return `<div class="dpwrap">${s}</svg></div>`;
}
const GFAM = [["Matrix and fibrosis", /^(COL\d|FN1|ELN|LUM|DCN|POSTN|CTHRC1|SPARC|TNC|FBN|LOX|MMP|TIMP|ITG|ACTA2|TAGLN|PDGFR|THY1|SERPINE|CTGF|CCN)/i],
  ["Epithelium", /^(KRT|CLDN|SFTP|SCGB|AGER|HOPX|LAMP3|ABCA3|MUC|FOXJ1|TP63|SOX\d|NKX2|EPCAM|CDH1|NDRG1|SPRR|SFN|LGALS|RTKN2|EMP2|CDKN)/i],
  ["Chemokines and cytokines", /^(CXCL|CCL|IL\d|IL1|TNF|TGFB|IFN|CSF|SPP1|CHI3L|OSM|LIF|PDGFA|PDGFB|AREG|EREG)/i],
  ["Immune cells", /^(CD\d|HLA|H2-|MARCO|FABP4|C1Q|LYZ|FCN1|S100A|MS4A|PTPRC|TREM|SIGLEC|ITGAX|MRC1|GPNMB|FOXP3|GZM|PRF1|JCHAIN|MZB1|IGH|LY6)/i],
  ["Signalling and transcription", /^(WNT|NOTCH|HES|HEY|FGF|BMP|SHH|AXIN|LGR|YAP|TEAD|SMAD|HIF|NFK|STAT|JUN|FOS|EGR|ATF|KLF|GATA|NR4A|EDN|PLAU|VEGF|ANGPT|KDR)/i],
  ["Other genes", /./]];
function namedGenes() {
  const gc = Object.entries(D.gene_claims || {}).filter(([, v]) => v[0].length);
  if (!gc.length) return "";
  const fam = {}; for (const [g, v] of gc) { const f = GFAM.find(([, re]) => re.test(g))[0]; (fam[f] ??= []).push([g, v[0]]); }
  return `<section class="fig"><div class="fighead"><span class="fignum">Figure 2</span><h2>The genes the claims name</h2><p>${gc.length} genes named by the published claims, grouped by function. Size: the number of claims naming the gene; the bar under each, how those claims fared.</p></div>
    ${GFAM.map(([f]) => fam[f]).map((l, i) => l ? `<h3>${esc(GFAM[i][0])} <span class="sub" style="text-transform:none;letter-spacing:0">${l.length}</span></h3><div class="gchips">${l.sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).map(([g, ids]) => { const vs = ids.map(id => C[id]?.verdict || "Untested");
      return `<a class="gchip" href="#gene/${enc(g)}" style="font-size:${Math.min(17, 11.5 + 1.2 * Math.sqrt(ids.length - 1))}px" title="${ids.length} claim${ids.length > 1 ? "s" : ""}">${esc(g)}${mvbar(vs, false)}</a>`; }).join("")}</div>` : "").join("")}
    <div class="mleg" style="margin-top:10px">${MVORDER.map(v => `<span style="--c:${MVC(v)}">${esc(v)}</span>`).join("")}</div></section>`;
}
pages.gene = g => {
  if (!GCONS.length) return genePagePlain(g);
  const G = String(g).toUpperCase(), rows = D.genes.filter(x => x.gene.toUpperCase() === G);
  const [named, insig] = D.gene_claims[g] || Object.entries(D.gene_claims).find(([k]) => k.toUpperCase() === G)?.[1] || [[], []];
  const classes = CELLS.filter(c => rows.some(r => r.cell_class === c));
  const cw = 26, rh = 26, lw = 190, th = 120, W = lw + classes.length * cw + 4, H = th + GCONS.length * rh + 4;
  let s = `<svg class="gheat" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(g)} by cell type">`;
  classes.forEach((c, j) => { const x = lw + j * cw + cw / 2;
    s += `<g transform="translate(${x - 8} ${th - 18})">${glyph(c, 16)}</g><text x="${x}" y="${th - 22}" transform="rotate(-60 ${x} ${th - 22})" font-size="11" fill="var(--ink2)">${esc(cname(c))}</text>`; });
  GCONS.forEach((k, i) => { const y = th + i * rh;
    s += `<text x="${lw - 8}" y="${y + rh / 2 + 4}" text-anchor="end" font-size="12" fill="var(--ink)">${esc(k.label)}</text>`;
    classes.forEach((c, j) => { const r = rows.find(x => x.con === k.code && x.cell_class === c), x = lw + j * cw;
      s += r ? `<rect x="${x + 1}" y="${y + 1}" width="${cw - 2}" height="${rh - 2}" fill="${divColor(r.est, 2)}" data-tip="<b>${esc(r.gene)}</b> in ${esc(cname(c))}, ${esc(k.label)}<br>log2FC ${f2(r.est)} · FDR ${fp(r.fdr)}<br>${r.k} datasets, ${pct(r.frac_dir, 1)}% same direction"/>${r.fdr < 0.05 ? `<circle cx="${x + cw / 2}" cy="${y + rh / 2}" r="2.6" fill="#16181d" opacity=".75" pointer-events="none"/>` : ""}`
        : `<rect x="${x + 1}" y="${y + 1}" width="${cw - 2}" height="${rh - 2}" fill="#fafaf8"/>`; }); });
  s += `</svg>`;
  const top = rows.filter(r => r.fdr < 0.05).sort((a, b) => a.fdr - b.fdr).slice(0, 6);
  return `<div class="crumb"><a href="#genes">Genes</a> ›</div><h1><i>${esc(g)}</i></h1>
  ${top.length ? `<p class="lead">${top.map(r => `${r.est > 0 ? "Up" : "Down"} in ${esc(cname(r.cell_class).toLowerCase())} (${esc((GCONS.find(k => k.code === r.con) || {}).label || r.con)}, log2FC ${f2(r.est)}, ${r.k} datasets)`).join("; ")}.</p>` : ""}
  <section class="card"><h2>Across cell types, in each comparison</h2><p class="sub">Each dataset's donor-level edgeR result, pooled across datasets per cell type. Colour: pooled log2 fold change (red up, blue down); dot: FDR &lt; 0.05; blank: not tested in ≥ 2 datasets or not kept. Mouse and human symbols are matched ignoring case.</p>
  ${classes.length ? `<div class="dpwrap">${s}</div>` : `<div class="empty">Not among the pooled genes.</div>`}</section>
  <section class="card"><h2>Claims naming ${esc(g)} (${named.length})</h2>${claimTable(named.map(id => C[id]).filter(Boolean))}</section>
  ${insig.length ? `<section class="card"><h2>Claims whose gene signatures include ${esc(g)} (${insig.length})</h2>${claimTable(insig.map(id => C[id]).filter(Boolean), {limit: 80})}</section>` : ""}`;
};
function genesPagePlain() {
  const all = D.genes.filter(g => g.cell_class === "ALL" && !/^[A-Z]{1,2}\d{5,6}\.\d+$/.test(g.gene)).sort((a, b) => a.fdr - b.fdr);
  const up = all.filter(g => g.est > 0).slice(0, 40), dn = all.filter(g => g.est < 0).slice(0, 40);
  return `<h1>Genes</h1><p class="lead">${D.genes.length ? "Genes changed consistently across datasets (gene-level meta-analysis), and the claims that name them. Search above, or start from the most consistent changes in all cells." : "Genes named by the published claims or in the signatures they are tested on. Search above for a gene."}</p>
  ${D.genes.length ? `<section class="card"><div class="two"><div><h3>Most consistently up</h3>${up.map(g => `<a class="chip" href="#gene/${enc(g.gene)}" style="border-color:${divColor(g.est, 1)}">${esc(g.gene)}</a>`).join("")}</div><div><h3>Most consistently down</h3>${dn.map(g => `<a class="chip" href="#gene/${enc(g.gene)}" style="border-color:${divColor(g.est, 1)}">${esc(g.gene)}</a>`).join("")}</div></div></section>` : `<section class="card"><h3>Genes named by the most claims</h3>${Object.entries(D.gene_claims).sort((a, b) => (b[1][0].length + b[1][1].length) - (a[1][0].length + a[1][1].length)).slice(0, 80).map(([g, [n, sg]]) => `<a class="chip" href="#gene/${enc(g)}">${esc(g)} · ${n.length + sg.length}</a>`).join("")}</section>`}`;
};
function genePagePlain(g) {
  const rows = CELLS.map(c => D.genes.find(x => x.gene === g && x.cell_class === c)).filter(Boolean);
  const [named, insig] = D.gene_claims[g] || [[], []];
  return `<div class="crumb"><a href="#genes">Genes</a> ›</div><h1>${esc(g)}</h1>
  <section class="card"><h2>Change in ${esc(CASES)} by cell type</h2><p class="sub">Pooled log2 fold change, ${esc(F.case_label || "cases vs controls")}; only cell types where the gene passed the consensus filter are shown.</p>${rows.length ? forest(rows.map(r => ({label: cname(r.cell_class), est: r.est, lo: r.est - 1.96 * r.se, hi: r.est + 1.96 * r.se, sig: r.fdr < 0.05, href: "#cell/" + enc(r.cell_class), tip: tip(`${g} · ${cname(r.cell_class)}`, [`log2FC <b>${f2(r.est)}</b>, FDR ${fp(r.fdr)}`, `${r.k} datasets, ${pct(r.frac_dir, 1)}% same direction`])})), {width: 620, labelW: 170, axis: "log2 fold change"}) : `<div class="empty">Not among the consistently changed genes.</div>`}</section>
  <section class="card"><h2>Claims naming ${esc(g)} (${named.length})</h2>${claimTable(named.map(id => C[id]).filter(Boolean))}</section>
  ${insig.length ? `<section class="card"><h2>Claims whose gene signatures include ${esc(g)} (${insig.length})</h2>${claimTable(insig.map(id => C[id]).filter(Boolean), {limit: 80})}</section>` : ""}`;
};

