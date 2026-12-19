// Home (0.10): a first overview for someone new to the page. What was done (with the counts), Figure 1 (every claim
// as a square), the few most consistent consensus statements, a grid of what can be explored (one sentence and a
// number or small picture each; analysis pages only when this build has their data), the question box, how solid the
// literature is by theme, and the project's links. #home/<id> scrolls to a section (old #overview/sec-lit links).
const navOn = v => NAV.some(n => n.v === v && !n.off);
// the most consistent consensus statements: supported, by certainty, at most 3 from one group, the first group first
function homeStatements(n = 5) {
  const all = SYNTH ? SYNTH.statements : D.statements;
  const ok = all.filter(s => /^(supported|established)/i.test(s.verdict || ""));
  const bandOf = s => BAND ? BAND.of(s) : "";
  const bi = s => BAND ? (BAND.list.indexOf(bandOf(s)) + 1 || 99) : 0;
  const ci = s => CORDER.indexOf(s.certainty) + 1 || 9;
  const sorted = ok.slice().sort((a, b) => ci(a) - ci(b) || bi(a) - bi(b) || (+b.tested || 0) - (+a.tested || 0));
  const per = {}, out = [];
  for (const s of sorted) { const b = bandOf(s); if ((per[b] || 0) >= 3 && BAND && BAND.list.length > 1) continue; per[b] = (per[b] || 0) + 1; out.push(s); if (out.length >= n) break; }
  return out.sort((a, b) => bi(a) - bi(b) || ci(a) - ci(b));
}
function homeConsensus() {
  const l = homeStatements(5), all = SYNTH ? SYNTH.statements : D.statements;
  if (!l.length) return "";
  return `<section class="fig" id="sec-consensus"><div class="fighead"><span class="fignum">In short</span><h2>What holds up most consistently</h2><p>The ${l.length} consensus statements${glsI("consensus_statement")} with the most certain support, out of ${all.length}. Each groups claims of several papers that say the same thing and is rated from how those claims fared.</p></div>
  <ul class="homest">${l.map(s => `<li data-href="#statement/${enc(s.statement_id)}"><span class="vtag" style="--c:${VERDICT_COL(s.verdict)}">${esc(s.verdict)}</span>${s.certainty ? certDots(s.certainty) : ""} <span class="t">${esc(s.short || s.statement)}</span>${BAND ? ` ${bandPill(BAND.of(s))}` : ""}${s.members != null ? `<span class="sub"> · ${s.members} claims</span>` : ""}</li>`).join("")}</ul>
  <div class="readon"><a href="#consensus">All ${all.length} consensus statements →</a>${navOn("summary") ? `<a href="#summary">The story behind them →</a>` : ""}</div></section>`;
}
// counts of an analysis section whose table layout belongs to another page file: an array, or its first array field
const homeN = x => Array.isArray(x) ? x.length : x && typeof x === "object" ? (Object.values(x).find(Array.isArray) || []).length || null : null;
const PIPE_MINI = () => `<span class="sub">papers → claims → datasets → tests → ratings</span>`;
function homeTiles() {
  const s = D.stats, pub = D.claims.filter(c => !isF(c)), T = [], seen = new Set(["home", "overview", "ask"]);
  const add = (v, t) => { seen.add(v); T.push(t); };
  const stmts = SYNTH ? SYNTH.statements : D.statements;
  const sqs = l => `<span class="hxsq">${l.map(x => `<i style="background:${x[0]}" title="${esc(x[1])}"></i>`).join("")}</span>`;
  if (navOn("summary")) add("summary", {href: "#summary", k: "Main findings", n: SYN_STRATA.length || "", u: SYN_STRATA.length ? "groups" : "",
    viz: SYN_STRATA.length ? `<span class="sub">${SYN_STRATA.map(x => esc(x.label)).join(" · ")}</span>` : "", d: "The story of the field in a few pages: what holds and what does not, human first, every model kept apart."});
  if (stmts.length) add("consensus", {href: "#consensus", k: "Consensus", n: stmts.length, u: "statements", viz: sqs(stmts.map(x => [VERDICT_COL(x.verdict), `${x.verdict}: ${x.short || x.statement}`])),
    d: "Conclusions several papers share, each rated from how its claims fared."});
  add("claims", {href: "#claims", k: "Claims", n: s.claims, u: "claims", viz: vbarMini(pub, 190), d: "Every published claim with its rating and its re-test in each dataset; filter by cell type, rating or paper."});
  if (PAPERS_HREF) add("papers", {href: PAPERS_HREF, k: "Papers", n: s.papers, u: "studies", viz: HAS_MS ? `<span class="sub">${Object.values(MS).filter(p => p.mode === "full").length} readable in full here</span>` : "",
    d: "Each paper with the sentences its claims come from highlighted in the colour of their rating."});
  const big = D.datasets.slice().sort((a, b) => (+b.n_donors || 0) - (+a.n_donors || 0)).find(d => typeof umapCanvas === "function" && umapCanvas(d.dataset, 10, 10));
  add("datasets", {href: "#datasets", k: "Datasets", n: s.datasets, u: `datasets · ${s.donors.toLocaleString()} donors`,
    viz: SPLIT ? `<span class="sub">${SPECIES.map(sp => `${spIcon(sp, 13)} ${D.datasets.filter(d => spOfD(d) === sp).length}`).join(" &nbsp; ")}</span>` : big ? umapCanvas(big.dataset, 150, 64) : "",
    d: "The public datasets, harmonised with donors as the unit: who was sampled, which cells, which comparisons."});
  const cells = CELLS.filter(c => c !== "ALL");
  if (cells.length && navOn("cells")) add("cells", {href: "#cells", k: "Cell types", n: cells.length, u: "cell classes", viz: `<span class="hxg">${cells.slice(0, 14).map(c => glyph(c, 15)).join("")}</span>`,
    d: "What the claims say about each cell type and how they fared, with its share in every dataset."});
  // gene_claims[g] is [claims that name g, claims whose signature holds g]: the tile counts the named ones, and
  // the chips are the genes most claims name (ties alphabetical, so a rebuild shows the same five)
  const gn = Object.entries(D.gene_claims || {}).map(([g, l]) => [g, Array.isArray(l) && Array.isArray(l[0]) ? l[0].length : 0])
    .filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  if (gn.length && navOn("genes")) add("genes", {href: "#genes", k: "Genes", n: gn.length, u: "genes named in claims", viz: `<span>${gn.slice(0, 5).map(([g]) => `<span class="chip">${esc(g)}</span>`).join("")}</span>`,
    d: "Look up a gene: the claims that name it and its change in each cell type across datasets."});
  const opt = (v, key, k, d) => { const x = D[key]; if (x && pages[v] && !seen.has(v)) add(v, {href: "#" + v, k, n: homeN(x) || "", u: homeN(x) ? "results" : "", viz: "", d}); };
  opt("survey", "survey", "Across datasets", "Changes found in the data themselves, without starting from a paper: what recurs across datasets.");
  opt("timeline", "timeline", "Timeline & blind spots", "When each question was asked and tested, and what no study has looked at yet.");
  opt("translation", "translation", "Mouse models vs human", "Which findings of each mouse model carry over to human disease, model by model.");
  opt("repurpose", "repurpose", "Drug candidates", "Drugs whose known effects oppose the robust changes, as hypotheses to check.");
  // other tabs of this build (programmes, regions, pages added later), each with its label
  for (const n of NAV.filter(n => !n.off && !seen.has(n.v) && !["methods", "graph"].includes(n.v)).sort((a, b) => a.o - b.o))
    add(n.v, {href: n.href || "#" + n.v, k: n.label, n: "", u: "", viz: "", d: ""});
  const ref = D.comp.length || D.prog.length || D.region.length || D.spec.length || D.gen.length || (D.background || []).length || D.claims.some(isF);
  if (ref) add("overview", {href: "#overview", k: "Figures and reference", n: "", u: "", viz: "", d: "Pooled figures across datasets, and what other kinds of evidence have established."});
  add("methods", {href: "#methods", k: "Methods", n: "", u: "", viz: PIPE_MINI(), d: "How every step was done, from the papers to a rating, with the numbers of this build."});
  if (Object.keys(GLS).length) add("glossary", {href: "#glossary", k: "Glossary", n: Object.keys(GLS).length, u: "terms", viz: "", d: "Verdict, certainty, outcome, support score: what each label means, with a small example."});
  if (navOn("graph")) add("graph", {href: "#graph", k: "Graph", n: (D.kg?.nodes || []).length || "", u: (D.kg?.nodes || []).length ? "records" : "", viz: "", d: "Claims, papers, datasets, cells and genes as one network to walk through."});
  return `<div class="hxgrid">${T.map(t => `<a class="hx" href="${esc(t.href)}"><span class="hxk">${esc(t.k)} →</span>${t.n !== "" ? `<span class="hxn"><b>${typeof t.n === "number" ? t.n.toLocaleString() : esc(t.n)}</b> ${esc(t.u)}</span>` : ""}${t.viz ? `<span class="hxv">${t.viz}</span>` : ""}${t.d ? `<span class="hxd">${esc(t.d)}</span>` : ""}</a>`).join("")}</div>`;
}
function homeLinks() {
  const L = [[F.repo_url, "Project repository"], [F.data_url, "Data and releases"], [D.links?.question_form, "Ask or report on GitHub"], ["https://github.com/sergiomarco25/oktopy", "The engine: oktopy"]].filter(x => x[0]);
  return `<div class="readon homelinks">${L.map(([h, t]) => `<a href="${esc(h)}" target="_blank" rel="noopener">${esc(t)} ↗</a>`).join("")}</div>`;
}
pages.home = () => {
  const s = D.stats, pub = D.claims.filter(c => !isF(c)), organ = ICON[F.organ] || null;
  const ov = SYNTH?.sections?.find(x => x.section === "overview");
  const nt = D.evidence.filter(e => e.o !== "not_testable").length, unt = pub.filter(c => !c.verdict || c.verdict === "Untested").length;
  const anchor = location.hash.slice(1).split("?")[0].split("/")[1];
  if (anchor) setTimeout(() => document.getElementById(decodeURIComponent(anchor))?.scrollIntoView?.({behavior: "smooth"}), 0);
  return `<div class="hero"><div><div class="kicker">${esc(F.crumb || F.title || "Claim atlas")}</div><h1>${esc(F.headline || F.title || "Claim atlas")}</h1>
    ${ov ? `<div class="narr lead">${ov.html}</div>` : `<p class="lead">${esc(F.lead || "")}</p>`}
    <div class="heronums"><span><b>${s.claims}</b>claims</span><span><b>${s.papers}</b>studies</span><span><b>${s.datasets}</b>datasets</span><span><b>${s.donors.toLocaleString()}</b>donors</span>${SPLIT ? `<span>${SPECIES.map(sp => `${spIcon(sp, 15)} ${D.datasets.filter(d => spOfD(d) === sp).length}`).join(" &nbsp; ")}<em>datasets by species</em></span>` : ""}</div></div>
    ${organ ? `<div class="heroorgan">${organ(170)}</div>` : ""}</div>
  <section class="fig" id="sec-done"><div class="fighead"><span class="fignum">What was done</span><h2>From papers to ratings</h2>
    <p>The ${s.papers} main studies were read and their ${s.claims} conclusions written as testable claims. ${s.datasets} public datasets (${s.donors.toLocaleString()} donors) were harmonised, and every claim was re-tested with donors as the unit${glsI("donor_level")}, in its own data${glsI("internal_replication")} and in every other dataset of its species${glsI("cross_dataset")}: ${nt.toLocaleString()} informative tests${glsI("informative_test")}. ${s.tested} claims could be rated: ${s.held} are supported, ${s.strong} of them with moderate or high certainty${glsI("certainty")}. ${unt} stay untested, each with its reason${glsI("untested_categories")}.</p></div>${PIPE()}</section>
  <section class="fig" id="sec-claims"><div class="fighead"><span class="fignum">Figure 1</span><h2>Every claim and how it fared</h2><p>One square per claim, coloured by its verdict${glsI("verdict")} after re-testing at donor level in its own data and in every other dataset of its species. Hover for the claim, click to open it.</p></div>
    <div class="wafflewrap">${(SPLIT ? SPECIES : ["all"]).map(sp => { const l = sp === "all" ? pub : pub.filter(c => spOfC(c).includes(sp));
      return `<div><div class="wl">${sp === "all" ? "" : spIcon(sp, 14) + " "}<b>${esc(sp === "all" ? "All claims" : spName(sp))}</b> <span class="sub">${l.length} claims</span></div>${waffle(l, {per: SPLIT ? 26 : 40})}</div>`; }).join("")}</div>
    <div class="legend">${VORDER.filter(v => pub.some(c => (c.verdict || "Untested") === v)).map(v => `<span><i style="background:${VCOL(v)}"></i>${esc(v)} ${pub.filter(c => (c.verdict || "Untested") === v).length}${glsI(glsVKey(v))}</span>`).join("")}</div></section>
  ${homeConsensus()}
  <section class="fig" id="sec-explore"><div class="fighead"><span class="fignum">Explore</span><h2>What you can find here</h2><p>Each part of the ${esc(NOUN)} in one line. Start with the main findings or the consensus statements; open a claim, paper, dataset, cell type or gene for the detail.</p></div>
    ${homeTiles()}${homeLinks()}</section>
  ${navOn("ask") ? askBox(false) : ""}
  ${secLiterature({limit: 8})}`;
};
