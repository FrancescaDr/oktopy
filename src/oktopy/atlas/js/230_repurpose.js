// --- drug candidates (oktopy repurpose, 0.10): computational hypotheses for research, not treatment advice
const RP = D.repurpose || null;
navAdd("repurpose", "Drug candidates", 140, !RP);
const RP_COL = {disease_approved: "#1f7a4d", disease_trials: "#86c19c", approved_elsewhere: "#1d4f91", clinical_elsewhere: "#7a5ba8", tool: "#8f949c"};
const rpState = {cat: "", n: 40};
const rpCat = k => `<span class="rp-cat"><i style="background:${RP_COL[k] || "#8f949c"}"></i>${esc((RP?.categories || {})[k] || k)}</span>`;
const rpTargets = s => split(s).map(x => { const m = x.match(/^([^(]+)\(([^:]*):?(.*)\)$/) || [null, x, "", ""];
  return {gene: m[1], dir: m[2], act: m[3]}; });
const rpGene = t => `<a class="chip" href="#gene/${enc(t.gene)}" title="${esc(t.gene)} ${esc(t.dir)} in disease; drug: ${esc(t.act || "action unknown")}">${esc(t.gene)} <span class="rp-dir rp-${esc(t.dir)}">${t.dir === "up" ? "↑" : t.dir === "down" ? "↓" : "?"}</span> ${esc(t.act || "")}</a>`;
const rpBanner = () => `<div class="rp-banner"><b>Computational hypotheses for research, not treatment advice.</b> ${esc(RP.caveat.replace(/^Computational hypotheses for research, not treatment advice\.\s*/, ""))}${D.public ? "" : " <span class=\"sub\">Owner view: this page is left out of public atlases unless [repurpose] public = true.</span>"}</div>`;
function rpBipartite(cands, n = 20) {  // target -> drug links of the top candidates
  const top = cands.slice(0, n), genes = [...new Set(top.flatMap(c => rpTargets(c.targets).map(t => t.gene)))];
  const T = Object.fromEntries((RP.targets || []).map(t => [t.gene, t]));
  genes.sort((a, b) => (T[b]?.evidence || 0) - (T[a]?.evidence || 0) || a.localeCompare(b));
  const rowH = 19, H = Math.max(top.length, genes.length) * rowH + 30, W = 760, xl = 150, xr = 560;
  const yg = i => 24 + i * (H - 30) / Math.max(1, genes.length), yd = i => 24 + i * (H - 30) / Math.max(1, top.length);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px" role="img" aria-label="Target to drug links">`;
  s += `<text x="${xl}" y="12" text-anchor="end" class="lab" style="font-weight:600">Target (evidence)</text><text x="${xr}" y="12" class="lab" style="font-weight:600">Drug (rank)</text>`;
  top.forEach((c, j) => rpTargets(c.targets).forEach(t => { const i = genes.indexOf(t.gene); if (i < 0) return;
    s += `<path d="M${xl + 6},${yg(i) - 4} C${(xl + xr) / 2},${yg(i) - 4} ${(xl + xr) / 2},${yd(j) - 4} ${xr - 6},${yd(j) - 4}" fill="none" stroke="${RP_COL[c.category]}" stroke-opacity=".55" stroke-width="${1 + 2.5 * (T[t.gene]?.evidence || 0)}"/>`; }));
  genes.forEach((g, i) => { const t = T[g] || {};
    s += `<text x="${xl}" y="${yg(i)}" text-anchor="end"${attr(tip(g, [`${esc(t.direction || "")} in disease`, `evidence ${f2(t.evidence)}`, `${esc(t.best_verdict || "")} · ${esc(t.best_certainty || "")}`]), "#gene/" + enc(g))} class="link">${esc(g)} <tspan fill="${t.direction === "up" ? "var(--pos)" : "var(--neg)"}">${t.direction === "up" ? "↑" : t.direction === "down" ? "↓" : "?"}</tspan></text>`; });
  top.forEach((c, j) => { s += `<text x="${xr}" y="${yd(j)}"${attr(tip(c.drug, [esc(c.category_label), esc(c.max_stage), `score ${f2(c.score)}`]), "#repurpose/" + enc(c.drug_id))} class="link">${c.rank}. ${esc(c.drug)}</text>`; });
  return s + "</svg>";
}
function rpCatBars(cands) {
  const n = {}; cands.forEach(c => n[c.category] = (n[c.category] || 0) + 1);
  return hbars(Object.keys(RP.categories).filter(k => n[k]).map(k => ({label: RP.categories[k], v: n[k], color: RP_COL[k]})), {width: 520, labelW: 220, positive: true, axis: "candidates", rowH: 20});
}
function rpTable(list) {
  return `<table class="rp-table"><thead><tr><th>#</th><th>Drug</th><th>Category</th><th>Stage</th><th>Targets that hold (direction · action)</th><th class="num">Trials here</th><th class="num">Papers</th><th class="num">Score</th></tr></thead><tbody>${list.map(c =>
    `<tr data-href="#repurpose/${enc(c.drug_id)}"><td class="sub">${c.rank}</td><td><b>${esc(c.drug)}</b>${c.worsens ? ` <span class="rp-flag" title="Would push ${esc(rpTargets(c.worsens).map(t => t.gene).join(", "))} the wrong way">⚑</span>` : ""}<div class="sub">${esc(c.drug_type || "")}</div></td><td>${rpCat(c.category)}</td><td class="sub">${esc(c.max_stage)}</td><td>${rpTargets(c.targets).slice(0, 4).map(rpGene).join("")}${rpTargets(c.targets).length > 4 ? `<span class="sub"> +${rpTargets(c.targets).length - 4}</span>` : ""}</td><td class="num">${c.n_trials_disease ?? "–"}</td><td class="num">${c.papers_disease ?? "–"}</td><td class="num">${f2(c.score)}</td></tr>`).join("")}</tbody></table>`;
}
pages.repurpose = id => {
  if (!RP) return `<div class="empty">No drug candidates for this ${esc(NOUN)} (run oktopy repurpose).</div>`;
  if (id) return rpDrug(id);
  const all = RP.candidates || [], m = RP.meta || {};
  const list = all.filter(c => !rpState.cat || c.category === rpState.cat);
  const known = RP.known || [], kAppr = known.filter(k => /APPROVAL|PHASE_4|PHASE_3/.test(k.stage)), reached = kAppr.filter(k => k.reached);
  return `<h1>Drug candidates</h1><p class="lead">Drugs whose targets are genes that hold up in ${esc(m.disease || CASES)}: from re-tested claims, supported consensus statements${m.survey ? ", the claim-free survey" : ""}. Each drug's action must fit the gene's direction (an inhibitor for a gene that rises), then the list is checked against the clinic and the literature.</p>
  ${rpBanner()}
  <section class="card"><div class="two"><div><h2>Candidates by category</h2><p class="sub">${all.length} ranked drugs from ${m.n_targets_mapped || "–"} target genes (${m.n_items || "–"} evidence items). Read: how many candidates are already used for this disease and how many would be repurposed.</p>${rpCatBars(all)}</div>
  <div><h2>Clinic check</h2><p class="sub">Approved or phase-3 drugs for ${esc(m.disease || "this disease")} in Open Targets, and whether these targets recover them.</p>
  <div class="rp-big">${reached.length}<span class="sub"> of ${kAppr.length} recovered</span></div>
  ${kAppr.slice(0, 12).map(k => `<div class="rp-known">${k.reached ? `<a href="#repurpose/${enc(k.drug_id)}">✓ ${esc(k.drug)}</a> <span class="sub">rank ${k.rank}</span>` : `<span class="sub">✗ ${esc(k.drug)}</span> <span class="sub">${esc(k.why_not || "")}</span>`}</div>`).join("")}</div></div></section>
  <section class="card"><h2>Target → drug links (top 20)</h2><p class="sub">Left: target genes that hold (↑ higher, ↓ lower in disease; line width = evidence). Right: the drugs acting on them in the fitting direction, coloured by category. Click a name for details.</p>${rpBipartite(all, 20)}
  <div class="legend">${Object.keys(RP.categories).map(k => `<span><i style="background:${RP_COL[k]}"></i>${esc(RP.categories[k])}</span>`).join("")}</div></section>
  <section class="card"><div class="sechead"><h2>Ranked candidates</h2><select onchange="rpState.cat=this.value;rerender()"><option value="">All categories</option>${Object.entries(RP.categories).map(([k, v]) => `<option value="${k}" ${k === rpState.cat ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div>
  <p class="sub">Score = target support × direction fit × clinical maturity × novelty for this disease (see Methods below). ⚑ the drug also acts on a target that holds in the opposite direction.</p>
  ${rpTable(list.slice(0, rpState.n))}${list.length > rpState.n ? `<div class="note"><a onclick="rpState.n+=60;rerender()">Show more (${list.length - rpState.n} left)</a></div>` : ""}</section>
  ${(RP.worsen || []).length ? `<section class="card"><h2>Would worsen: drugs acting against the disease direction</h2><p class="sub">Their only targets that hold point the other way (e.g. an activator of a gene that is already higher in disease). Listed as flags, not candidates.</p><div class="rp-cols">${RP.worsen.slice(0, 30).map(c => `<div><b>${esc(c.drug)}</b> <span class="sub">${esc(c.max_stage)}</span> ${rpTargets(c.worsens).slice(0, 3).map(rpGene).join("")}</div>`).join("")}</div></section>` : ""}
  <section class="card"><h2>How the candidates are made</h2><p class="sub" style="max-width:var(--measure)">Targets: genes named by human claims rated Supported, Likely supported or Partly supported, by supported consensus statements, ${m.survey ? "by the claim-free survey, " : ""}and genetics when present; each keeps its direction and an evidence weight (verdict × certainty × basis). Drugs: Open Targets Platform (drugs, clinical candidates, mechanisms, chemical probes), ChEMBL (action type when missing), ClinicalTrials.gov (trials in ${esc((m.disease_terms || []).join(", "))}), Europe PMC (papers on the drug and the disease, and on the drug, the target and the models: ${esc((m.model_terms || []).join(", "))}). Raw responses are cached, so the ranking is reproducible. No language model scores anything.</p></section>`;
};
function rpDrug(id) {
  const c = (RP.candidates || []).concat(RP.worsen || []).find(x => x.drug_id === id);
  if (!c) return `<div class="crumb"><a href="#repurpose">Drug candidates</a> ›</div><div class="empty">Not among the listed candidates.</div>`;
  const tg = rpTargets(c.targets), bad = rpTargets(c.worsens), genes = new Set(tg.concat(bad).map(t => t.gene));
  const ev = (RP.target_evidence || []).filter(e => genes.has(e.subject));
  const trials = (RP.trials || []).filter(t => t.drug_id === id), pp = (RP.papers || []).filter(p => p.subject === id);
  const link = e => e.kind === "claim" && C[e.ref] ? `<a href="#claim/${enc(e.ref)}">${esc(e.ref)}</a>` : e.kind === "statement" ? `<a href="#statement/${enc(e.ref)}">${esc(e.ref)}</a>` : esc(e.ref);
  const kindL = {claim: "Claim", statement: "Consensus statement", finding: "Survey finding", genetics: "Genetics"};
  return `<div class="crumb"><a href="#repurpose">Drug candidates</a> › ${esc(c.drug)}</div><h1>${esc(c.drug)}</h1>
  <p class="lead">${rpCat(c.category)} · ${esc(c.max_stage)} · ${esc(c.drug_type || "")}${c.rank ? ` · rank ${c.rank}` : ""}</p>${rpBanner()}
  <section class="card"><div class="two"><div><h2>Why it is here</h2><dl class="kv"><dt>Targets that fit</dt><dd>${tg.map(rpGene).join("") || "–"}</dd>${bad.length ? `<dt>Would worsen</dt><dd>${bad.map(rpGene).join("")}</dd>` : ""}
  <dt>Mechanism</dt><dd>${esc(split(c.mechanism).join("; ") || "–")}</dd><dt>Indications</dt><dd class="sub">${esc(split(c.indications).slice(0, 12).join(", ") || "–")}</dd></dl></div>
  <div><h2>Score</h2>${hbars([{label: "target support", v: c.target_support}, {label: "direction fit", v: c.direction_match}, {label: "clinical maturity", v: c.maturity}, {label: "novelty here", v: c.novelty}, {label: "score (product)", v: c.score}].map(r => ({...r, color: css("--accent")})), {width: 420, labelW: 130, positive: true, axis: "0 to 1"})}</div></div></section>
  <section class="card"><h2>What it rests on (${ev.length})</h2><table><thead><tr><th>Gene</th><th>Source</th><th>Rating</th><th>Statement</th></tr></thead><tbody>${ev.sort((a, b) => (b.weight || 0) - (a.weight || 0)).slice(0, 60).map(e =>
    `<tr><td><a href="#gene/${enc(e.subject)}">${esc(e.subject)}</a> <span class="rp-dir rp-${esc(e.direction)}">${e.direction === "up" ? "↑" : e.direction === "down" ? "↓" : ""}</span></td><td class="sub">${esc(kindL[e.kind] || e.kind)} ${link(e)}</td><td style="white-space:nowrap">${e.verdict ? `<span class="badge"><i style="background:${VCOL(String(e.verdict).replace(/^./, x => x.toUpperCase()))}"></i>${esc(e.verdict)}</span> ${certDots(String(e.certainty || "Very low").replace(/^./, x => x.toUpperCase()))}` : ""}</td><td>${esc(e.text || "")}</td></tr>`).join("")}</tbody></table></section>
  <section class="card"><h2>Trials in ${esc(RP.meta?.disease || "this disease")} (${c.n_trials_disease ?? "not looked up"})</h2>${trials.length ? `<table><thead><tr><th>Trial</th><th>Title</th><th>Phase</th><th>Status</th><th>Start</th></tr></thead><tbody>${trials.map(t => `<tr><td><a href="https://clinicaltrials.gov/study/${enc(t.nct_id)}" target="_blank" rel="noopener">${esc(t.nct_id)}</a></td><td>${esc(t.title)}</td><td class="sub">${esc(split(t.phases).join(", "))}</td><td class="sub">${esc(t.status)}</td><td class="sub">${esc(t.start || "")}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">No trial of this drug in this disease on ClinicalTrials.gov${c.n_trials_disease == null ? " (not looked up)" : ""}.</div>`}</section>
  <section class="card"><h2>Literature</h2><p class="sub">${c.papers_disease ?? "–"} papers on ${esc(c.drug)} and the disease; ${c.papers_model ?? "–"} on ${esc(c.drug)}, its best target and the disease's models (Europe PMC; most cited shown).</p>${pp.map(p => `<div class="rp-paper">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.text)}</a>` : esc(p.text)} <span class="sub">${esc(p.year || "")} · ${p.cited_by ?? 0} citations · ${p.kind === "paper_model" ? `with ${esc(p.gene)} in models` : "drug and disease"}</span></div>`).join("") || `<div class="empty">No papers found.</div>`}</section>`;
}
