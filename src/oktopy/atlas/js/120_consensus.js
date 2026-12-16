// --- consensus
const VERDICT_COL = v => (SPLIT || SYNTH) && /^supported/i.test(v) ? css("--good") : (SPLIT || SYNTH) && /not yet tested/i.test(v) ? css("--untested") : SYNTH && /^contested/i.test(v) ? css("--warn") : /established/.test(v) ? css("--good") : /contradict/.test(v) ? css("--crit") : /not|unresolved|weak/.test(v) ? css("--none") : css("--warn");
const VGROUP = v => /established|^supported|when pooled|loss supported/i.test(v) ? 0 : /partly|loss yes/i.test(v) ? 1 : (SPLIT || SYNTH) && /^inconclusive|^contested/i.test(v) ? 3 : (SPLIT || SYNTH) && /^not yet tested/i.test(v) ? 4 : 2;
const ESTABLISHED_BY = id => (D.background || []).filter(b => (b.establishes || []).includes(id));
const VRANK = v => /established/i.test(v) ? 0 : /^supported$/i.test(v) ? 1 : /when pooled/i.test(v) ? 2 : 3;
const BG_OF_STMT = id => (D.background || []).filter(b => (b.statements || []).includes(id));
const BG_OF_CLAIM = id => (D.background || []).filter(b => ["supports_claims", "consistent_with", "contrasts_with"].some(k => (b[k] || []).includes(id)));
const BG_OF_REGION = site => (D.background || []).filter(b => (b.regions || []).includes(site));
const BGREL = (b, id) => (b.supports_claims || []).includes(id) ? "This record directly supports the claim and raises its certainty (triangulation)." :
  (b.contrasts_with || []).includes(id) ? "This record sits in tension with the claim; the note explains the difference in what is measured." :
  (b.consistent_with || []).includes(id) ? "This record is consistent with the claim and gives its wider context." : "";
function bgBox(list, o = {}) {
  return list.map(b => `<section class="card bgcard"><div class="sechead"><div><span class="pill">Reference knowledge</span> <span class="sub">${esc(b.evidence_type)}</span><h2 style="margin-top:6px">${esc(b.statement)}</h2></div></div>
    <ul class="refs">${(b.references || []).map(r => `<li><b>${esc(r.citation)}</b>${r.doi ? ` <a href="https://doi.org/${esc(r.doi)}" target="_blank" rel="noopener">doi</a>` : ""}${r.pmid ? ` <span class="sub">PMID ${esc(r.pmid)}</span>` : ""}<br><span class="sub">${esc(r.finding)}</span></li>`).join("")}</ul>
    ${b.measurement_note ? `<h3>How the single-cell data relate</h3><div class="ctx">${esc(b.measurement_note)}</div>` : ""}
    ${o.claim && BGREL(b, o.claim) ? `<div class="note">${BGREL(b, o.claim)}</div>` : ""}${o.link !== false ? `<div class="note"><a href="#reference/${enc(b.id)}">All statements and claims this record bears on →</a></div>` : ""}</section>`).join("");
}
function stmtCard(s) {
  const sc = D.relations.filter(r => r.b === s.statement_id), ns = sc.filter(r => r.r.startsWith("supports")).length, no = sc.filter(r => r.r.startsWith("opposes")).length;
  const bg = BG_OF_STMT(s.statement_id), est = ESTABLISHED_BY(s.statement_id);
  const vlabel = est.length ? `Established · single-cell: ${s.verdict}` : s.verdict, vcol = est.length ? css("--good") : VERDICT_COL(s.verdict);
  return `<div class="ccard" style="border-top:4px solid ${vcol}" data-href="#statement/${s.statement_id}">${BAND ? bandPill(BAND.of(s)) : ""}<div class="verdict" style="color:${vcol}">${esc(vlabel)}</div><div class="n" style="margin:4px 0">${esc(s.statement)}</div>
    ${est.length ? `<div style="margin:4px 0"><span class="pill">Established by ${esc(est[0].evidence_type.split(" (")[0])}</span></div>` : bg.length ? `<div style="margin:4px 0"><span class="pill" style="background:var(--bg);color:var(--ink2)">Related reference knowledge</span></div>` : ""}<div class="sub">${ns} supporting · ${no} opposing claims</div><div class="sub" style="margin-top:6px">${esc((s.our_evidence || "").slice(0, 170))}${(s.our_evidence || "").length > 170 ? "…" : ""}</div></div>`;
}
pages.consensus = params => {
  const groups = [["What holds", "Statements the cross-dataset evidence supports: the current picture at single-cell resolution. Where an older kind of evidence (such as neuropathology) establishes the same thing, it is shown on the card."],
    ["What partly holds", "Statements with one part supported and another not."],
    ["What does not hold", "Statements the re-analysis does not support or contradicts."],
    ["Not settled", "Statements whose claims replicate inconsistently, or in too few datasets to decide."],
    ["Not yet tested", "Statements the harmonised data cannot test yet; untested is not false."]];
  const body = (list, h2) => groups.map(([h, p], gi) => { const ss = list.filter(s => VGROUP(s.verdict) === gi).sort((a, b) => VRANK(a.verdict) - VRANK(b.verdict));
    ss.sort((a, b) => (ESTABLISHED_BY(a.statement_id).length ? 0 : VRANK(a.verdict)) - (ESTABLISHED_BY(b.statement_id).length ? 0 : VRANK(b.verdict)));
    return ss.length ? `<section class="cgroup"><${h2}>${esc(h)} <span class="sub">(${ss.length})</span></${h2}><p class="sub">${esc(p)}</p><div class="three">${ss.map(stmtCard).join("")}</div></section>` : ""; }).join("");
  const lead = `<h1>What the literature agrees on</h1><p class="lead">The ${D.stats.claims} published claims grouped by hand into ${D.statements.length} statements, each with the verdict of the cross-dataset re-analysis, ordered from best supported. Click one for its claims, their evidence and any reference knowledge.</p>`;
  if (!BAND) return lead + body(D.statements, "h2");
  const key = SYNTH ? "band" : "species", sp = params && (params[key] || "") || "", secs = BAND.list.filter(s => D.statements.some(x => BAND.of(x) === s));
  return lead + `<div class="controls">${["", ...secs].map(s => `<a class="chip${s === sp ? " on" : ""}" href="#consensus${s ? "?" + key + "=" + enc(s) : ""}">${s ? esc(BAND.name(s)) : SYNTH ? "All" : "All species"}</a>`).join("")}</div>
  ${secs.filter(s => !sp || s === sp).map(s => { const l = D.statements.filter(x => BAND.of(x) === s); return `<div class="spband"><h2>${bandPill(s)}${l.length} statements</h2></div>${body(l, "h3")}`; }).join("")}`;
};
pages.statement = id => {
  const s = ST[id]; if (!s) return `<div class="empty">Unknown statement.</div>`;
  const rs = D.relations.filter(r => r.b === id), sup = rs.filter(r => r.r.startsWith("supports")).map(r => C[r.a]).filter(Boolean), opp = rs.filter(r => r.r.startsWith("opposes")).map(r => C[r.a]).filter(Boolean);
  const outs = list => { const n = {}; list.forEach(c => (EV_C[c.id] || []).filter(e => e.role === "replication" && e.o !== "not_testable").forEach(e => n[e.o] = (n[e.o] || 0) + 1)); return n; };
  const bar = (label, n) => stacked([{label, segs: ["reproduced", "direction_only", "not_reproduced", "contradicted"].map(k => ({n: n[k] || 0, color: OUT[k][1], label: OUT[k][0]}))}], {width: 760, labelW: 200});
  const est = ESTABLISHED_BY(id);
  return `<div class="crumb"><a href="#consensus">Consensus</a> › ${esc(id)} · <a href="#graph/statement:${enc(id)}">in the graph</a></div>${BAND ? bandPill(BAND.of(s)) : ""}<div class="verdict" style="color:${est.length ? css("--good") : VERDICT_COL(s.verdict)}">${esc(est.length ? `Established by ${est[0].evidence_type.split(" (")[0]} · single-cell evidence: ${s.verdict}` : s.verdict)}</div><h1>${esc(s.statement)}</h1>
  ${bgBox(BG_OF_STMT(id))}${synBox(id)}
  <section class="card"><h2>What the single-cell re-analysis found</h2><div class="ctx">${esc(s.our_evidence)}</div><h3>Tests of the supporting claims in other datasets</h3>${outLegend(["reproduced", "direction_only", "not_reproduced", "contradicted"])}${bar("supporting claims", outs(sup))}${opp.length ? bar("opposing claims", outs(opp)) : ""}</section>
  <section class="card"><h2>Supporting claims (${sup.length})</h2>${claimTable(sup)}</section>${opp.length ? `<section class="card"><h2>Opposing claims (${opp.length})</h2>${claimTable(opp)}</section>` : ""}`;
};
function synBox(id) {
  const y = SYN_ST[id]; if (!y) return "";
  return `<section class="card"><h2>How this statement is rated</h2><div class="ctx">${y.note ? esc(y.note) + "<br><br>" : ""}Rated from its ${y.members} member claims (${y.supporting} supporting, ${y.opposing} opposing) of ${y.papers} studies: ${esc(y.member_verdicts || "none tested")}.
    ${y.verdict !== y.computed_verdict ? `<br>Curated verdict; the rule gives <b>${esc(y.computed_verdict)}</b>. ${esc(y.verdict_reason || "")}` : ""}${y.certainty ? `<br>Certainty: ${esc(y.certainty)}.` : ""}
    ${y.tests ? `<br>${y.tests} informative tests in ${y.datasets} datasets (${esc(y.tests_by_stratum)}).` : "<br>No dataset could test its claims yet."}</div><div class="note">${esc(y.rule)}. <a href="#summary">Back to the summary</a></div></section>`;
}
pages.summary = () => {
  if (!SYNTH) return pages.overview();
  const sec = id => SYNTH.sections.find(x => x.section === id), ov = sec("overview"), s = D.stats;
  const vc = {}; SYNTH.statements.forEach(x => vc[x.verdict] = (vc[x.verdict] || 0) + 1);
  const VO = ["supported", "partly supported", "contested", "inconclusive", "contradicted", "not yet tested"];
  const free = SYNTH.sections.filter(x => x.section !== "overview" && !SYN_LAB[x.section]);
  const stratum = st => { const l = SYNTH.statements.filter(x => x.stratum === st.stratum), n = sec(st.stratum);
    if (!l.length && !n) return "";
    return `<section class="card stratum" id="sum-${esc(st.stratum)}"><h2>${bandPill(st.stratum)}${esc(n ? n.title : st.label)}</h2>
    <div class="stats">${st.claims} claims of ${st.papers} studies · ${st.datasets ? st.datasets + " datasets · " : ""}${st.tested} claims tested, ${st.supported} supported · ${l.length} statements</div>
    ${n ? `<div class="narr">${n.html}</div>` : ""}
    ${l.length ? stmtFigure(l) : ""}
    <div class="note">${l.length ? `<a href="#consensus?band=${enc(st.stratum)}">Statement cards →</a>` : ""}</div></section>`; };
  return `<div class="crumb">${esc(F.crumb || "")}</div><h1>${esc(F.headline || F.title || "Claim atlas")}</h1>
  ${ov ? `<div class="narr lead">${ov.html}</div>` : F.lead ? `<p class="lead">${esc(F.lead)}</p>` : ""}
  <div class="tiles">
    <div class="tile"><b>${s.claims}</b><span>published claims from ${s.papers} studies</span></div>
    <div class="tile"><b>${s.datasets}</b><span>datasets</span></div>
    <div class="tile"><b>${s.tested}</b><span>claims re-tested in the data</span></div>
    <div class="tile"><b>${SYNTH.statements.length}</b><span>statements the claims add up to</span></div>
  </div>
  <div class="legend">${[...VO, ...Object.keys(vc).filter(v => !VO.includes(v))].filter(v => vc[v]).map(v => `<span><i style="background:${VERDICT_COL(v)}"></i>${vc[v]} ${esc(v)}</span>`).join("")}</div>
  <div class="controls">${SYN_STRATA.filter(st => SYNTH.statements.some(x => x.stratum === st.stratum) || sec(st.stratum)).map(st => `<a class="chip" href="#summary/sum-${enc(st.stratum)}">${esc(st.label)}</a>`).join("")}</div>
  ${SYN_STRATA.map(stratum).join("")}
  ${free.map(x => `<section class="card stratum" id="sum-${esc(x.section)}"><h2>${esc(x.title)}</h2><div class="narr">${x.html}</div></section>`).join("")}
  <div class="note">Every statement is rated from the verdicts of its member claims by one rule (supported, partly supported, contested, inconclusive, contradicted, not yet tested), and every number on this page comes from the claim store. Cited IDs open the statement or claim. <a href="#overview">Full overview →</a> · <a href="#claims">All claims →</a></div>`;
};
pages.reference = id => {
  const b = (D.background || []).find(x => x.id === id); if (!b) return `<div class="empty">Unknown record.</div>`;
  const ids = k => (b[k] || []).map(c => C[c]).filter(Boolean);
  const sts = (b.statements || []).map(s => ST[s]).filter(Boolean);
  return `<div class="crumb"><a href="#overview/sec-bg">Reference knowledge</a> › ${esc(b.id)}</div>${bgBox([b], {link: false})}
  ${sts.length ? `<section class="card"><h2>Consensus statements it bears on</h2><div class="three">${sts.map(stmtCard).join("")}</div></section>` : ""}
  ${ids("supports_claims").length ? `<section class="card"><h2>Claims it directly supports</h2>${claimTable(ids("supports_claims"))}</section>` : ""}
  ${ids("consistent_with").length ? `<section class="card"><h2>Claims it is consistent with</h2>${claimTable(ids("consistent_with"))}</section>` : ""}
  ${ids("contrasts_with").length ? `<section class="card"><h2>Claims it sits in tension with</h2>${claimTable(ids("contrasts_with"))}</section>` : ""}
  ${(b.regions || []).length ? `<section class="card"><h2>Regions</h2>${b.regions.map(r => `<a class="chip" href="#region/${enc(r)}">${esc(r)}</a>`).join("")}</section>` : ""}`;
};
function secBackground() {
  const bs = D.background || []; if (!bs.length) return "";
  return `<section class="card" id="sec-bg"><div class="sechead"><div><h2>What else is established</h2><p>Findings from neuropathology, biochemistry and genetics that frame the single-cell results. Each is linked to the statements and claims it bears on, with a note where the single-cell data measure the same thing differently.</p></div></div>
  <div class="three">${bs.map(b => `<div class="ccard" data-href="#reference/${enc(b.id)}"><span class="pill">${esc(b.evidence_type.split(" (")[0])}</span><div class="n" style="margin:6px 0">${esc(b.statement)}</div><div class="sub">${(b.references || []).map(r => esc(r.citation.split(".")[0].replace(/,.*$/, "") + " " + (r.citation.match(/(\d{4})\.?$/) || ["", ""])[1])).join(" · ")}</div></div>`).join("")}</div></section>`;
}
