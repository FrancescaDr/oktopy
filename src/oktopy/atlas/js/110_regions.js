// --- regions
pages.regions = () => {
  if (!Object.keys(D.sites).length) { const regs = [...new Set(D.datasets.flatMap(d => split(d.regions)))].sort();
    return `<h1>Regions</h1><p class="lead">The regions the datasets sampled, with the claims about each.</p>
    <div class="grid4">${regs.map(r => `<div class="ccard" data-href="#claims?region=${enc(r)}"><div class="n">${esc(r)}</div><div class="sub">${D.datasets.filter(d => split(d.regions).includes(r)).length} datasets · ${D.claims.filter(c => split(c.regions).includes(r)).length} claims</div></div>`).join("")}</div>`; }
  const v = brainVals(brainState.prog, brainState.cell);
  return `<h1>Regions</h1><p class="lead">Each region's change in ${esc(CASES)}, pooled over the datasets that sampled it. Pick a programme and cell type; click a region for everything measured there.</p>
  <section class="card"><div class="sechead"><div></div>${brainControls(brainState, "brainState")}</div>${divLegend("lower in " + CASES, "higher in " + CASES, "Hedges' g")}${brain(v, {max: 1})}</section>
  <section class="card"><h2>Regions</h2><div class="grid4">${Object.entries(D.sites).map(([s, p]) => { const dsets = D.datasets.filter(d => split(d.regions).some(r => p.regions.includes(r)));
    return `<div class="ccard" data-href="#region/${enc(s)}"><div class="n">${esc(s)}</div><div class="sub">${p.stage ? `${esc(F.site_stage_label || "stage")} ${p.stage}` : ""} · ${dsets.length} datasets</div></div>`; }).join("")}</div></section>`;
};
pages.region = s => {
  const p = D.sites[s]; if (!p) return `<div class="empty">Unknown region.</div>`;
  const rows = D.region.filter(r => r.site === s).sort((a, b) => b.est - a.est);
  const dsets = D.datasets.filter(d => split(d.regions).some(r => p.regions.includes(r)));
  const cl = claimsAbout(x => split(x.regions).some(r => p.regions.includes(r)));
  return `<div class="crumb"><a href="#regions">Regions</a> ›</div><h1>${esc(s)}</h1><p class="lead">${p.stage ? `Reached at ${esc(F.site_stage_label || "stage")} ${p.stage}.` : ""} Sampled by ${dsets.length} datasets.</p>
  <section class="card">${brain(brainVals(brainState.prog, brainState.cell), {max: 1, selected: s})}<div class="note">Map shows ${esc(pname(brainState.prog))} in ${esc(cname(brainState.cell))}; this region is outlined in blue. Change the programme on the <a href="#regions">regions page</a>.</div></section>
  <section class="card"><div><h2>Programmes measured here</h2>${rows.length ? hbars(rows.map(r => ({label: `${pname(r.programme)} · ${cname(r.cell_class)}`, v: r.est, sig: r.p < 0.05, href: "#programme/" + enc(r.programme) + "/" + enc(r.cell_class), tip: tip(`${pname(r.programme)} · ${cname(r.cell_class)}`, [`g <b>${f2(r.est)}</b>, p ${fp(r.p)}, ${r.donors} donors`])})), {width: 760, labelW: 320, rowH: 19, axis: "Hedges' g"}) : `<div class="empty">No regional estimates.</div>`}</div></section>
  ${bgBox(BG_OF_REGION(s))}
  <section class="card"><h2>Datasets</h2>${dsets.map(d => `<a class="chip" href="#dataset/${enc(d.dataset)}">${esc(d.dataset)} · ${d.n_donors} donors</a>`).join("")}</section>
  <section class="card"><h2>Published claims about this region (${cl.length})</h2>${claimTable(cl, {limit: 120})}</section>`;
};
