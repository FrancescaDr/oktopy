// --- datasets
const dsCards = list => `<div class="grid4">${list.map(d => { const ev = (EV_D[d.dataset] || []).filter(e => e.role === "replication" && e.o !== "not_testable"); const rep = ev.filter(e => e.o === "reproduced").length;
    return `<div class="ccard" data-href="#dataset/${enc(d.dataset)}">${umapCanvas(d.dataset, 200, 150)}<div class="n">${esc(d.label || d.cohort)}</div>${GRPD.attrs?.[d.dataset]?.model ? `<div class="sub">${esc(GRPD.attrs[d.dataset].model)}</div>` : ""}<div class="sub">${esc(split(d.regions).join(", "))}</div><div class="sub">${d.n_donors} donors · ancestry ${esc(d.ancestry_basis === "not_reported" ? "not reported" : d.ancestry_basis)}</div><div class="sub">${ev.length} tests of other claims, ${pct(rep, ev.length)}% reproduced</div></div>`; }).join("")}</div>`;
pages.datasets = () => `<h1>Datasets</h1><p class="lead">The ${D.datasets.length} harmonised ${esc(F.dataset_kind || "single-nucleus")} datasets: what they sampled, who the donors are, and how the published claims fared in each.</p>
  <section class="card">${landscape()}</section>
  ${SPLIT ? SPECIES.map(sp => { const l = D.datasets.filter(d => spOfD(d) === sp); return l.length ? `<div class="spband"><h2>${spPill(sp)}${l.length} datasets</h2></div>${dsCards(l)}` : ""; }).join("") : dsCards(D.datasets)}`;
const dsState = {o: ""};
pages.dataset = id => {
  const d = DS[id]; if (!d) return `<div class="empty">Unknown dataset.</div>`;
  const own = claimsAbout(c => c.ds === id), ev = (EV_D[id] || []).filter(e => e.role === "replication"), inf = ev.filter(e => e.o !== "not_testable");
  const by = {}; split(d.donors_by_disease).forEach(x => { const m = x.match(/^(.*) (\d+)$/); if (m) by[m[1]] = +m[2]; });
  let anc = ""; try { if (d.ancestry_counts) anc = Object.entries(JSON.parse(d.ancestry_counts)).map(([k, v]) => `${k} ${v}`).join(" · "); } catch (e) {}
  const n = {}; inf.forEach(e => n[e.o] = (n[e.o] || 0) + 1);
  return `<div class="crumb"><a href="#datasets">Datasets</a> › ${esc(id)}${d.cohort_status && d.cohort_status !== "reviewed" ? ` · <span style="color:var(--crit)">cohort context: ${esc(d.cohort_status)}</span>` : ""}</div><h1>${esc(d.label || d.cohort)}</h1><div class="sub">${esc(d.title)} ${d.doi ? `<a href="https://doi.org/${esc(d.doi)}" target="_blank" rel="noopener">doi</a>` : ""}</div>
  <section class="card"><div class="two"><div><h2>Cohort</h2><dl class="kv">
    <dt>Sample</dt><dd>${esc(d.organism)} · ${esc(d.sample_type)}</dd><dt>Regions</dt><dd>${split(d.regions).map(r => SITE_OF_REGION[r] ? `<a class="chip" href="#region/${enc(SITE_OF_REGION[r])}">${esc(r)}</a>` : `<span class="chip">${esc(r)}</span>`).join("")}</dd>
    <dt>Donors</dt><dd>${d.n_donors} · ${d.n_female} F / ${d.n_male} M · age ${esc(d.age_range)} · PMI ${esc(d.pmi_range)} h</dd>
    <dt>Ancestry</dt><dd><b>${esc(d.ancestry_summary)}</b>${anc ? `<br><span class="sub">${esc(anc)}</span>` : ""}<br><span class="sub">${esc(d.ancestry_basis)} · ${esc(d.ancestry_source)}</span></dd>
    <dt>Biobank</dt><dd>${esc(d.brain_banks || "–")} ${d.country ? "· " + esc(d.country) : ""}</dd><dt>Diagnoses</dt><dd>${esc(d.disease_definitions || "–")}</dd>
    <dt>Staging</dt><dd>${esc(d.staging || "–")}</dd><dt>Sampling</dt><dd>${esc(d.sampling || "–")}</dd><dt>Assay</dt><dd>${esc(d.assay || d.modality)}</dd><dt>Accession</dt><dd>${esc(d.accession)} · ${esc(d.access)}</dd>
    ${d.cohort_notes ? `<dt>Notes</dt><dd>${esc(d.cohort_notes)}</dd>` : ""}</dl></div>
  <div><h2>Donors by diagnosis</h2>${hbars(Object.entries(by).map(([k, v]) => ({label: k, v, color: css("--accent")})), {width: 420, labelW: 90, positive: true, axis: "donors"})}
  <h2 style="margin-top:14px">Other studies' claims tested here</h2>${outLegend(["reproduced", "direction_only", "not_reproduced", "contradicted"])}${stacked([{label: `${inf.length} informative tests`, segs: ["reproduced", "direction_only", "not_reproduced", "contradicted"].map(k => ({n: n[k] || 0, color: OUT[k][1], label: OUT[k][0]}))}], {width: 480, labelW: 130})}</div></div></section>
  ${umapSection(id)}
  ${annotationSection(id)}
  ${speciesSection(id)}
  <section class="card"><h2>Claims drawn from this dataset (${own.length})</h2>${claimTable(own)}</section>
  <section class="card"><div class="sechead"><h2>Tests of other claims in this dataset</h2><select onchange="dsState.o=this.value;rerender()"><option value="">All outcomes</option>${OUTK.map(o => `<option value="${o}" ${o === dsState.o ? "selected" : ""}>${OUT[o][0]}</option>`).join("")}</select></div>
  <table><thead><tr><th>Claim</th><th>Outcome</th><th>Region</th><th>z</th><th>Statement</th></tr></thead><tbody>${ev.filter(e => !dsState.o || e.o === dsState.o).sort((a, b) => OUTK.indexOf(a.o) - OUTK.indexOf(b.o)).map(e => `<tr data-href="#claim/${enc(e.c)}"><td class="sub">${esc(e.c)}</td><td>${badge(e.o)}</td><td>${esc(e.rm || "")}</td><td class="num">${f2(e.z)}</td><td>${esc(C[e.c]?.statement || "")}</td></tr>`).join("")}</tbody></table></section>`;
};
