// --- consensus
// one palette (core VCOL): supported green, partly supported light green, contested amber, inconclusive grey,
// contradicted / not supported red, not yet tested light grey. Ranks: styVRank (020_figures.js).
const VERDICT_COL = v => /established/i.test(v) ? css("--good") : ["--good", "--partly", "--contested", "--none", "--crit", "--untested"].map(css)[styVRank(v)];
// the same colours as text: the light ones darkened enough to read on white
const VERDICT_TXT = v => ["var(--good)", "color-mix(in srgb, var(--partly) 62%, #000)", "color-mix(in srgb, var(--contested) 78%, #000)", "var(--muted)", "var(--crit)", "var(--muted)"][styVRank(v)];
const VGROUP = v => styVRank(v);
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
  const bg = BG_OF_STMT(s.statement_id), est = ESTABLISHED_BY(s.statement_id), y = SYN_ST[s.statement_id] || {};
  const vlabel = est.length ? `Established · single-cell: ${s.verdict}` : s.verdict, vcol = est.length ? css("--good") : VERDICT_COL(s.verdict);
  const ev = s.our_evidence || y.note || "";
  return `<div class="ccard" style="border-top:4px solid ${vcol}" data-href="#statement/${s.statement_id}">${BAND ? bandPill(BAND.of(s)) : ""}<div class="verdict" style="color:${est.length ? "var(--good)" : VERDICT_TXT(s.verdict)}">${esc(vlabel)}${y.certainty ? ` <span class="sub">· ${esc(y.certainty)} certainty</span>` : ""}</div><div class="n" style="margin:4px 0">${esc(s.statement)}</div>
    ${est.length ? `<div style="margin:4px 0"><span class="pill">Established by ${esc(est[0].evidence_type.split(" (")[0])}</span></div>` : bg.length ? `<div style="margin:4px 0"><span class="pill" style="background:var(--bg);color:var(--ink2)">Related reference knowledge</span></div>` : ""}<div class="sub">${ns} supporting · ${no} opposing claims</div><div class="sub" style="margin-top:6px">${esc(ev.slice(0, 170))}${ev.length > 170 ? "…" : ""}</div></div>`;
}

// ------------------------------------------------------------------ story and consensus order
// a band (stratum, or species without synthesis) is human tissue, a model (always shown last, each on its own) or
// the comparison across bands. Decided by the species of the band's datasets, else by its label.
const STY_MODEL_RE = /mouse|murine|\brats?\b|animal|\bmodels?\b|organoid|in vitro/i;
// "across" holds statements whose members come from several strata: it goes after the models when any member comes
// from a model stratum (human versus model), else it stays with human tissue (across regions, say)
const STY_ACROSS_MODEL = () => !!SYNTH && SYNTH.members.some(m => SYN_ST[m.statement_id]?.stratum === "across" && styKindBase((SYNTH.claim_stratum || {})[m.claim_id]) === "model");
const styKind = id => id === "across" ? (STY_ACROSS_MODEL() || !SYNTH && BAND && BAND.list.some(b => b !== "across" && styKindBase(b) === "model") ? "across" : "free") : styKindBase(id);
const styKindBase = id => {
  if (!id || id === "across") return "human";
  if (SYNTH) { const ds = Object.entries(SYNTH.dataset_stratum || {}).filter(([, s]) => s === id).map(([d]) => DS[d]).filter(Boolean);
    if (ds.length) { const h = ds.filter(d => spOfD(d) === "human").length; if (h === ds.length) return "human"; if (!h) return "model"; } }
  return STY_MODEL_RE.test(`${SYN_LAB[id] || (BAND ? BAND.name(id) : "")} ${id}`) ? "model" : "human"; };
const STY_KR = {human: 0, free: 1, model: 2, across: 3};
const styBands = ids => ids.map((id, i) => ({id, i, k: STY_KR[styKind(id)]})).sort((a, b) => a.k - b.k || a.i - b.i).map(x => x.id);
// the model a statement was mostly tested in: the non-human lens column holding most of its member claims' tests
const styModelOf = s => { if (!LENS) return "Models"; let best = null, bn = 0;
  for (const pass of ["mouse", "mixed"]) { if (best) break; for (const g of LENS.cols) if (lensSp(g) === pass) { const n = styLensCalls(s, g).length; if (n > bn) { best = g; bn = n; } } }
  return best ? lensShort(best) : styVRank(s.verdict) === 5 ? "Not yet tested" : "Tested without a model comparison"; };
const styModelSort = list => { const gs = LENS ? LENS.cols.map(lensShort) : [], gi = s => { const i = gs.indexOf(styModelOf(s)); return i < 0 ? 999 : i; };
  return styOrder(list).sort((a, b) => gi(a) - gi(b)); };  // stable: strongest first within each model
// a section's paragraphs in the same order as its statements: by the mean rank of the statements each cites (a
// paragraph citing none stays with the one before it, a heading with the one after it); the prose is not changed
function styNarr(html, cls = "") {
  const blocks = String(html || "").split("\n").filter(b => b.trim()), groups = [];
  let pend = "";
  for (const b of blocks) {
    if (/^<h\d/i.test(b)) { pend += b; continue; }
    const ids = [...b.matchAll(/href="#statement\/([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, "&")).filter(id => SYN_ST[id]);
    const key = ids.length ? ids.reduce((a, id) => a + styScore(SYN_ST[id]), 0) / ids.length : null;
    if (key == null && groups.length && !pend) groups[groups.length - 1].h += "\n" + b;
    else groups.push({h: pend + b, key}); pend = "";
  }
  if (pend) groups.push({h: pend, key: null});
  let last = 0; groups.forEach((g, i) => { g.i = i; if (g.key == null) g.key = last; last = g.key; });
  groups.sort((a, b) => a.key - b.key || a.i - b.i);
  const text = groups.map(g => g.h).join("\n");
  return `<div class="narr ${cls}${text.replace(/<[^>]+>/g, "").length > 480 ? " two" : ""}">${text}</div>`;
}
const STY_GUIDE = () => `<div class="reading">Each row is a statement, strongest first; hover for its full text. ${LENS ? `The dots show how its member claims fared in each comparison (<span class="ldot on" style="--c:var(--good)"></span> holds, <span class="ldot on" style="--c:var(--crit)"></span> against, <span class="ldot on" style="--c:var(--none)"></span> not shown, <span class="ldot" style="--c:var(--untested)"></span> not tested), as context: they are not counted in the verdict ${info("species_tests", "Why the dots are context only")}.` : ""}</div>`;

// the rating rule as the store wrote it (synthesis.rules(), oktopy.synthesis); the same numbers if an older store
const CNS_RULES = SYNTH?.rules || {version: "1.0", weights: {"Supported": [1, 0, 0], "Supported (no effect)": [1, 0, 0], "Likely supported": [0.75, 0, 0.25], "Partly supported": [0.5, 0, 0.5],
  "Inconclusive": [0, 0, 1], "Likely not": [0, 0.75, 0.25], "No effect": [0, 1, 0], "Contradicted": [0, 1, 0]}};
const cnsW = (m) => { const w = CNS_RULES.weights[m.verdict || "Untested"]; if (!w) return null; return m.stance === "opposing" ? [w[1], w[0], w[2]] : w; };
const cnsNum = x => +(+x).toFixed(2);
// a worked example from the field's own statements: a small, tested, human statement whose members disagree a little
function cnsExample() {
  if (!SYNTH) return "";
  const byS = {}; for (const m of SYNTH.members) (byS[m.statement_id] ??= []).push(m);
  const cand = SYNTH.statements.filter(s => (byS[s.statement_id] || []).length && s.tested >= 3 && styVRank(s.verdict) <= 1 && styKind(s.stratum) !== "model"
    && new Set((byS[s.statement_id] || []).filter(m => cnsW(m)).map(m => m.verdict)).size >= 2).sort((a, b) => a.tested - b.tested || a.statement_id.localeCompare(b.statement_id));
  const s = cand[0]; if (!s) return "";
  const ms = byS[s.statement_id]; let F = 0, A = 0, U = 0; const dec = [];
  const chips = ms.map(m => { const w = cnsW(m); if (!w) return `<span class="chipv"><i style="background:var(--untested)"></i>${esc(m.claim_id)} untested: adds nothing</span>`;
    F += w[0]; A += w[1]; U += w[2]; if (w[0]) dec.push(m);
    return `<span class="chipv"><i style="background:${VCOL(m.verdict)}"></i><a href="#claim/${enc(m.claim_id)}">${esc(m.claim_id)}</a> ${esc(m.verdict)}${m.stance === "opposing" ? " (opposing)" : ""}: for ${cnsNum(w[0])}, against ${cnsNum(w[1])}, unsettled ${cnsNum(w[2])}</span>`; }).join(" ");
  const T = F + A + U, v = T === 0 ? "not yet tested" : A === 0 && F >= 2 / 3 * T ? "supported" : A === 0 && F >= T / 3 ? "partly supported" : F > 0 && A > 0 ? "contested" : A >= 2 / 3 * T ? "contradicted" : "inconclusive";
  if (v !== s.computed_verdict) return "";
  const why = v === "supported" ? `nothing against and F ≥ ⅔ T (${cnsNum(F)} ≥ ${cnsNum(2 / 3 * T)})` : `nothing against and ⅓ T ≤ F < ⅔ T (${cnsNum(T / 3)} ≤ ${cnsNum(F)} < ${cnsNum(2 / 3 * T)})`;
  const lv = dec.map(m => Math.max(0, CORDER.indexOf(m.certainty)) + (CORDER.indexOf(m.certainty) < 0 ? 3 : 0)).sort((a, b) => a - b);
  const med = lv[Math.floor(lv.length / 2)], papers = new Set(dec.map(m => C[m.claim_id]?.paper || m.claim_id.split("-")[0])).size;
  const cert = CORDER[Math.min(3, med + (papers < 2) + (v === "partly supported"))];
  const certTxt = cert === s.certainty ? ` Certainty: the median of the ${dec.length} deciding members is ${CORDER[med]}${papers < 2 ? ", one level lower because they come from one study" : `; they come from ${papers} studies`}${v === "partly supported" ? ", one level lower for partly supported" : ""}: <b>${esc(cert)}</b>.` : s.certainty ? ` Certainty: <b>${esc(s.certainty)}</b>.` : "";
  return `<div class="cnex"><b>Worked example: <a href="#statement/${enc(s.statement_id)}">${esc(s.short || s.statement)}</a></b> (${esc(s.statement_id)}).<br>${chips}<br>
    Sums: F = ${cnsNum(F)}, A = ${cnsNum(A)}, U = ${cnsNum(U)}, T = ${cnsNum(T)}; ${why}, so <b style="color:${VERDICT_TXT(v)}">${esc(v)}</b>.${certTxt}</div>`;
}
function cnsHow() {
  const lensTxt = LENS ? `<div><b class="k">The dots are context ${info("species_tests", "Context-only tests")}</b>On the Story and Home pages each statement has a row of dots, one per comparison (${LENS.cols.slice(0, 4).map(g => esc(lensShort(g))).join(", ")}${LENS.cols.length > 4 ? ", …" : ""}). A dot shows how the member claims fared in the datasets of that comparison. A claim is rated only in datasets of its own species and comparison${SPLIT ? ", and each mouse model is kept apart" : ""}: these per-comparison and other-species results are context and never change a member's verdict or the statement's.</div>` : "";
  if (!SYNTH) return `<section class="cnshow"><h2>How a consensus statement is built ${info("consensus_statement")}</h2><div class="cnsteps">
    <div><b class="k">Members</b>Each statement sums up a group of published claims, grouped by hand: supporting claims assert it, opposing claims assert its opposite.</div>
    <div><b class="k">Verdict</b>The curators set each verdict from the members' ratings ${info("verdict")} and the field's pooled analyses; the statement page shows the members, their tests in every dataset and any reference knowledge.</div>${lensTxt}</div></section>`;
  const W = CNS_RULES.weights, strata = styBands(SYN_STRATA.map(x => x.stratum).filter(x => x !== "across")).map(x => SYN_LAB[x]);
  return `<section class="cnshow"><h2>How a consensus statement is built ${info("consensus_statement")}</h2><div class="cnsteps">
    <div><b class="k">1 · Members</b>A statement sums up a group of published claims, listed by hand in the field's statements file. <i>Supporting</i> members assert it, <i>opposing</i> members assert its opposite; a claim that is only related gets a statement of its own, so a disagreement stays visible. A statement sits in its members' common stratum (${strata.map(esc).join(", ")}), else in “${esc(SYN_LAB.across || "across")}”.</div>
    <div><b class="k">2 · Each tested member adds weight</b>From its own verdict ${info("verdict")} (an opposing member swaps <i>for</i> and <i>against</i>; untested members add nothing):
      <table><thead><tr><th>Member verdict</th><th class="num">for</th><th class="num">against</th><th class="num">unsettled</th></tr></thead><tbody>${Object.entries(W).map(([k, w]) => `<tr><td><span class="badge"><i style="background:${VCOL(k)}"></i>${esc(k)}</span></td>${w.map(x => `<td class="num">${cnsNum(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <div><b class="k">3 · The sums give the verdict</b>With F, A, U the sums and T = F + A + U:<br><b style="color:var(--good)">supported</b>: A = 0 and F ≥ ⅔ T<br><b style="color:${VERDICT_TXT("partly")}">partly supported</b>: A = 0 and ⅓ T ≤ F &lt; ⅔ T<br><b style="color:${VERDICT_TXT("contested")}">contested</b>: F &gt; 0 and A &gt; 0<br><b style="color:var(--crit)">contradicted</b>: F = 0 and A ≥ ⅔ T<br><b style="color:var(--muted)">inconclusive</b>: otherwise; <b style="color:var(--muted)">not yet tested</b>: T = 0.</div>
    <div><b class="k">4 · Certainty ${info("certainty")}</b>For supported, partly supported and contradicted: the median certainty of the members on the deciding side, one level lower when they all come from one study and one level lower for partly supported, never below Very low. A curated verdict in the statements file (for knowledge from outside single-cell data) wins, with the computed one kept beside it. Synthesis rules ${esc(CNS_RULES.version || "1.0")}.</div>
    ${lensTxt}</div>${cnsExample()}</section>`;
}
const CNS_SECS = [
  ["Consistent", "What the cross-dataset evidence supports: the claims behind each statement hold in the datasets that could test them."],
  ["Partly holds", "Part of the statement holds; other members are inconclusive or rest on few tests."],
  ["Contested", "Some members hold and others go against the statement."],
  ["Inconclusive", "Members replicate too inconsistently, or in too few datasets, to decide either way."],
  ["Does not hold", "Contradicted or not supported by the re-analysis."],
  ["Not yet tested", "The harmonised data cannot test these yet; untested is not false."]];
function cnsItem(s) {
  const y = SYN_ST[s.statement_id] || {}, est = ESTABLISHED_BY(s.statement_id), ns = D.relations.filter(r => r.b === s.statement_id && r.r.startsWith("supports")).length, ev = s.our_evidence || y.note || "";
  return `<div class="cnitem" data-href="#statement/${enc(s.statement_id)}"><div class="n">${esc(s.statement)}</div>
    <div class="m">${est.length ? `Established by ${esc(est[0].evidence_type.split(" (")[0])} · ` : ""}${y.certainty ? `${esc(y.certainty)} certainty · ` : ""}${y.members ?? ns} claims${y.papers ? ` of ${y.papers} studies` : ""}${y.tests ? ` · ${y.tests} informative tests in ${y.datasets} datasets` : ""} · ${esc(s.statement_id)}</div>
    ${ev ? `<div class="s">${esc(ev.slice(0, 220))}${ev.length > 220 ? "…" : ""}</div>` : ""}</div>`;
}
pages.consensus = params => {
  const key = SYNTH ? "band" : "species", sp = params && (params[key] || "") || "";
  const bands = BAND ? styBands(BAND.list.filter(b => D.statements.some(x => BAND.of(x) === b))) : [];
  const bi = s => BAND ? bands.indexOf(BAND.of(s)) : 0;
  const pool = D.statements.filter(x => !sp || !BAND || BAND.of(x) === sp);
  const ordered = gi => styOrder(pool.filter(s => styVRank(ESTABLISHED_BY(s.statement_id).length ? "established" : s.verdict) === gi)).sort((a, b) => (ESTABLISHED_BY(b.statement_id).length - ESTABLISHED_BY(a.statement_id).length) || bi(a) - bi(b));
  const byBand = (l, draw) => !BAND || sp ? draw(l) : bands.filter(b => l.some(s => BAND.of(s) === b)).map(b => `<div class="cnband">${esc(BAND.name(b))}${styKind(b) === "model" ? " · model, kept apart" : ""}</div>${draw(l.filter(s => BAND.of(s) === b))}`).join("");
  const secs = CNS_SECS.map(([h, p], gi) => { const l = ordered(gi); if (!l.length) return "";
    const col = ["--good", "--partly", "--contested", "--none", "--crit", "--untested"][gi];
    return `<section class="cnsec" id="cns-${gi}" style="--c:var(${col})"><h2>${esc(h)} <span class="sub">(${l.length})</span></h2><p class="sub">${esc(p)}</p>
      ${gi === 0 ? byBand(l, x => `<div class="cnhold">${x.map(cnsItem).join("")}</div>`) : byBand(l, x => `<div class="three">${x.map(stmtCard).join("")}</div>`)}</section>`; }).join("");
  const n = gi => pool.filter(s => styVRank(ESTABLISHED_BY(s.statement_id).length ? "established" : s.verdict) === gi).length;
  const lead = `<h1>What the literature agrees on</h1><p class="lead">The ${D.stats.claims} published claims are grouped into ${D.statements.length} consensus statements ${info("consensus_statement")}, each with the verdict of the cross-dataset re-analysis. The consistent ones come first, then those that partly hold, then the contested, inconclusive and untested ones.</p>
    <div class="legend">${CNS_SECS.map(([h], gi) => n(gi) ? `<span><a href="#consensus${sp ? `?${key}=${enc(sp)}` : ""}" onclick="document.getElementById('cns-${gi}')?.scrollIntoView?.({behavior:'smooth'});return false"><i style="background:var(${["--good", "--partly", "--contested", "--none", "--crit", "--untested"][gi]})"></i>${n(gi)} ${esc(h.toLowerCase())}</a></span>` : "").join("")}</div>`;
  const chips = BAND ? `<div class="controls">${["", ...bands].map(s => `<a class="chip${s === sp ? " on" : ""}" href="#consensus${s ? "?" + key + "=" + enc(s) : ""}">${s ? esc(BAND.name(s)) : SYNTH ? "All" : "All species"}</a>`).join("")}</div>` : "";
  return lead + cnsHow() + chips + secs;
};
pages.statement = id => {
  const s = ST[id]; if (!s) return `<div class="empty">Unknown statement.</div>`;
  const rs = D.relations.filter(r => r.b === id), sup = rs.filter(r => r.r.startsWith("supports")).map(r => C[r.a]).filter(Boolean), opp = rs.filter(r => r.r.startsWith("opposes")).map(r => C[r.a]).filter(Boolean);
  const outs = list => { const n = {}; list.forEach(c => (EV_C[c.id] || []).filter(e => e.role === "replication" && e.o !== "not_testable").forEach(e => n[e.o] = (n[e.o] || 0) + 1)); return n; };
  const bar = (label, n) => stacked([{label, segs: ["reproduced", "direction_only", "not_reproduced", "contradicted"].map(k => ({n: n[k] || 0, color: OUT[k][1], label: OUT[k][0]}))}], {width: 760, labelW: 200});
  const est = ESTABLISHED_BY(id);
  return `<div class="crumb"><a href="#consensus">Consensus</a> › ${esc(id)} · <a href="#graph/statement:${enc(id)}">in the graph</a></div>${BAND ? bandPill(BAND.of(s)) : ""}<div class="verdict" style="color:${est.length ? "var(--good)" : VERDICT_TXT(s.verdict)}">${esc(est.length ? `Established by ${est[0].evidence_type.split(" (")[0]} · single-cell evidence: ${s.verdict}` : s.verdict)}</div><h1>${esc(s.statement)}</h1>
  ${bgBox(BG_OF_STMT(id))}${synBox(id)}
  <section class="card"><h2>What the single-cell re-analysis found</h2><div class="ctx">${esc(s.our_evidence)}</div><h3>Tests of the supporting claims in other datasets</h3>${outLegend(["reproduced", "direction_only", "not_reproduced", "contradicted"])}${bar("supporting claims", outs(sup))}${opp.length ? bar("opposing claims", outs(opp)) : ""}</section>
  <section class="card"><h2>Supporting claims (${sup.length})</h2>${claimTable(sup)}</section>${opp.length ? `<section class="card"><h2>Opposing claims (${opp.length})</h2>${claimTable(opp)}</section>` : ""}`;
};
function synBox(id) {
  const y = SYN_ST[id]; if (!y) return "";
  return `<section class="card"><h2>How this statement is rated</h2><div class="ctx">${y.note ? esc(y.note) + "<br><br>" : ""}Rated from its ${y.members} member claims (${y.supporting} supporting, ${y.opposing} opposing) of ${y.papers} studies: ${esc(y.member_verdicts || "none tested")}.
    ${y.verdict !== y.computed_verdict ? `<br>Curated verdict; the rule gives <b>${esc(y.computed_verdict)}</b>. ${esc(y.verdict_reason || "")}` : ""}${y.certainty ? `<br>Certainty: ${esc(y.certainty)}.` : ""}
    ${y.tests ? `<br>${y.tests} informative tests in ${y.datasets} datasets (${esc(y.tests_by_stratum)}).` : "<br>No dataset could test its claims yet."}</div><div class="note">${esc(y.rule)}. <a href="#consensus">How statements are rated</a> · <a href="#summary">Back to the story</a></div></section>`;
}
// the story: the overview, then human tissue by stratum, then free sections, then every model on its own, then the
// comparison across strata; inside each, paragraphs and statements strongest first (styNarr, stmtFigure)
pages.summary = () => {
  if (!SYNTH) return pages.overview();
  const sec = id => SYNTH.sections.find(x => x.section === id), ov = sec("overview"), s = D.stats;
  const items = SYN_STRATA.map((st, i) => ({id: st.stratum, st, n: sec(st.stratum), kind: styKind(st.stratum), i, list: SYNTH.statements.filter(x => x.stratum === st.stratum)}))
    .filter(it => it.list.length || it.n);
  SYNTH.sections.filter(x => x.section !== "overview" && !SYN_LAB[x.section]).forEach((x, j) => items.push({id: x.section, n: x, i: 100 + j, list: [],
    kind: STY_MODEL_RE.test(`${x.title} ${x.section}`) && !/human/i.test(x.title) ? "model" : "free"}));
  const untested = it => it.list.length && it.list.every(x => styVRank(x.verdict) === 5) ? 1 : 0;
  items.sort((a, b) => STY_KR[a.kind] - STY_KR[b.kind] || (a.kind === "human" ? untested(a) - untested(b) : 0) || a.i - b.i);
  const vc = {}; SYNTH.statements.forEach(x => vc[x.verdict] = (vc[x.verdict] || 0) + 1);
  const VO = ["supported", "partly supported", "contested", "inconclusive", "contradicted", "not yet tested"];
  const lab = it => it.n ? it.n.title : it.st.label;
  const hum = items.filter(it => it.kind === "human" || it.kind === "free"), mod = items.filter(it => it.kind === "model"), acr = items.filter(it => it.kind === "across");
  const order = `<p class="styorder"><b>How this page is ordered.</b> ${hum.length ? `Human tissue first (${hum.map(it => esc(lab(it))).join("; ")})` : ""}${mod.length ? `${hum.length ? ", then " : ""}${mod.map(it => esc(lab(it))).join("; ")}, last and with every model on its own` : ""}${acr.length ? `, then ${acr.map(it => esc(lab(it))).join("; ")}` : ""}. Within each part the best-supported findings come first (supported with high certainty, then partly supported, contested or inconclusive, contradicted, and not yet tested), in the text and in the statement rows alike.</p>`;
  const best = styOrder(SYNTH.statements.filter(x => styKind(x.stratum) === "human" && styVRank(x.verdict) === 0 && /^(High|Moderate)$/.test(x.certainty || ""))).slice(0, 6);
  const hi = best.length ? `<section class="stratum" id="sum-clearest"><h2>The clearest findings in human tissue</h2><div class="reading">Supported statements with high or moderate certainty ${info("certainty")}, strongest first.</div>
    <div class="styhi">${best.map(x => `<a href="#statement/${enc(x.statement_id)}" title="${esc(x.statement)}"><b>${esc(x.short || x.statement)}</b><span>${esc(x.certainty)} certainty · ${x.members} claims of ${x.papers} studies${x.tests ? ` · ${x.tests} tests in ${x.datasets} datasets` : ""}</span></a>`).join("")}</div></section>` : "";
  const section = it => { const st = it.st, l = it.list;
    return `<section class="stratum ${it.kind}" id="sum-${esc(it.id)}"><h2>${st ? bandPill(st.stratum) : ""}${esc(lab(it))}</h2>
    ${st ? `<div class="stats">${st.claims} claims of ${st.papers} studies · ${st.datasets ? st.datasets + " datasets · " : ""}${st.tested} claims tested, ${st.supported} supported · ${l.length} statements</div>` : ""}
    ${it.n ? styNarr(it.n.html) : ""}
    ${l.length ? STY_GUIDE() + (it.kind === "model" ? stmtFigure(styModelSort(l), {sort: false, group: styModelOf}) : stmtFigure(l)) : ""}
    <div class="note">${l.length ? `<a href="#consensus?band=${enc(it.id)}">Statement cards →</a>` : ""}</div></section>`; };
  let lastK = null;
  const body = items.map(it => { const k = it.kind === "free" ? "human" : it.kind, head = mod.length && k !== lastK && k !== "across" ? `<div class="stykind">${k === "model" ? "Models · shown last, each model on its own" : "Human tissue"}</div>` : ""; lastK = k; return head + section(it); }).join("");
  return `<div class="story"><div class="crumb">${esc(F.crumb || "")}</div><h1>${esc(F.headline || F.title || "Claim atlas")}</h1>
  ${order}
  ${ov ? styNarr(ov.html, "lead") : F.lead ? `<p class="lead">${esc(F.lead)}</p>` : ""}
  <div class="tiles">
    <div class="tile"><b>${s.claims}</b><span>published claims from ${s.papers} studies</span></div>
    <div class="tile"><b>${s.datasets}</b><span>datasets</span></div>
    <div class="tile"><b>${s.tested}</b><span>claims re-tested in the data</span></div>
    <div class="tile"><b>${SYNTH.statements.length}</b><span>statements the claims add up to ${info("consensus_statement")}</span></div>
  </div>
  <div class="legend">${[...VO, ...Object.keys(vc).filter(v => !VO.includes(v))].filter(v => vc[v]).map(v => `<span><i style="background:${VERDICT_COL(v)}"></i>${vc[v]} ${esc(v)}</span>`).join("")}</div>
  <div class="controls">${items.map(it => `<a class="chip" href="#summary/sum-${enc(it.id)}">${esc(lab(it))}</a>`).join("")}</div>
  ${hi}${body}
  <div class="note">Every statement is rated from the verdicts of its member claims by one rule (<a href="#consensus">how</a>), and every number on this page comes from the claim store. Cited IDs open the statement or claim. <a href="#claims">All claims →</a></div></div>`;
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
