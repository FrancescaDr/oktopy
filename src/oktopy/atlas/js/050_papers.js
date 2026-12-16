// ------------------------------------------------------------------ methods
// ------------------------------------------------------------------ annotated papers (oktopy manuscripts) inside the page
const MS = D.manuscripts || {};
const HAS_MS = Object.keys(MS).length > 0;
const paperHref = (p, claim) => MS[p] ? `#paper/${enc(p)}${claim ? "/" + enc(claim) : ""}` : D.papers_href ? `${D.papers_href.replace(/index\.html$/, "")}${enc(p)}.html${claim ? "#" + enc(claim) : ""}` : "";
const PAPERS_HREF = HAS_MS ? "#papers" : D.papers_href || "";
const MVC = v => /^Likely supported/.test(v || "") ? "var(--likely)" : /^Likely not/.test(v || "") ? "var(--unlikely)" : /^Supported/.test(v || "") ? "var(--good)" : /Partly/.test(v || "") ? "var(--warn)" : /Contradicted/.test(v || "") ? "var(--crit)" : !v || /Untested/.test(v) ? "var(--untested)" : "var(--none)";
const MVORDER = ["Supported", "Supported (no effect)", "Likely supported", "Partly supported", "Inconclusive", "No effect", "Likely not", "Contradicted", "Untested"];
const MOC = o => ({reproduced: "var(--good)", direction_only: "var(--warn)", not_reproduced: "var(--none)", contradicted: "var(--crit)"}[o] || "var(--untested)");
const MOL = {reproduced: "reproduced", direction_only: "same direction only", not_reproduced: "not reproduced", contradicted: "contradicted", not_testable: "not testable"};
const MCERT = ["High", "Moderate", "Low", "Very low"];
const mdots = c => { const n = 4 - Math.max(0, MCERT.indexOf(c || "Very low")); return `<span class="mdots" title="${esc(c || "Very low")} certainty">${[0, 1, 2, 3].map(i => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>`; };
function mvbar(vs, legend = true) {
  const n = {}; for (const v of vs) n[v] = (n[v] || 0) + 1;
  const ks = MVORDER.filter(v => n[v]).concat(Object.keys(n).filter(v => !MVORDER.includes(v)));
  return `<div class="mvbar">${ks.map(v => `<i style="width:${100 * n[v] / vs.length}%;background:${MVC(v)}" title="${esc(v)}: ${n[v]}"></i>`).join("")}</div>` +
    (legend ? `<div class="mleg">${ks.map(v => `<span style="--c:${MVC(v)}">${esc(v)} ${n[v]}</span>`).join("")}</div>` : "");
}
function mGroupLine(c) {
  const g = c.groups.comparison || c.groups.model || c.groups.species;
  if (!g || !g.length) return "";
  return `<div class="mgrp">${g.map(x => `<b>${esc(x.g)}</b> ${esc(x.call)} <span style="color:var(--muted)">(${x.k})</span>`).join(" · ")}</div>`;
}
function mCard(doc, c) {
  const t = c.tests.filter(x => x.o !== "not_testable");
  const own = t.filter(x => x.role !== "other_species"), other = t.filter(x => x.role === "other_species");
  const rep = own.filter(x => x.o === "reproduced").length;
  const sq = l => l.map(x => `<i style="--c:${MOC(x.o)}" title="${esc(x.d)}${x.con ? " (" + esc(x.con) + ")" : ""}: ${MOL[x.o] || x.o}"></i>`).join("");
  const head = /headline/i.test(c.centrality || ""), why = (D.untested || {})[c.id];
  return `<div class="mcard${head ? " head" : ""}" id="mcard-${esc(c.id)}" style="--c:${MVC(c.verdict)}" data-claim="${esc(c.id)}">
    <div class="h"><span class="v">${esc(c.verdict)}${mdots(c.certainty)}</span><span class="id">${esc(c.id.replace(doc.paper + "-", ""))}${head ? " · headline" : ""}</span></div>
    <div class="st">${esc(c.statement)}</div>
    ${t.length ? `<div class="mstrip">${sq(own)}${other.length ? `<span class="sep"></span>${sq(other)}` : ""}</div>
    <div class="mgrp">${own.length ? `reproduced in ${rep} of ${own.length} datasets tested` : "no test in the claim's species"}${other.length ? ` · ${other.length} tests in the other species${SPR_C[c.id] ? "" : " (context)"}` : ""}</div>${hasScope(c) ? `<div class="mgrp">Beyond its scope: ${spMini(c)}</div>` : ""}${mGroupLine(c)}` :
    `<div class="mgrp">Not tested${why ? `: ${esc(why[1])}` : " in the harmonised datasets."}</div>`}
    <div class="mmore">${c.reasons ? esc(c.reasons) : ""}</div>
    <div class="mgo"><a href="#claim/${enc(c.id)}">Evidence across datasets →</a>${c.statements.map(s => `<a href="#statement/${enc(s.id)}" title="${esc(s.t)}">${esc(s.id)} · ${esc(s.v || "")}</a>`).join("")}</div></div>`;
}
function mHeader(doc, kicker) {
  const m = doc.meta || {}, au = doc.authors || [];
  const auth = au.length ? (au.length > 8 ? au.slice(0, 7).join(", ") + ", … " + au[au.length - 1] : au.join(", ")) : (m.first_author ? m.first_author + " et al." : "");
  return `<div class="kicker">${kicker}</div><h1>${esc(doc.title || m.title)}</h1>
  <div class="mbyline">${esc(auth)}<br><span class="j">${esc(doc.journal || m.journal)}</span> ${esc(doc.year || m.year)}${m.doi ? ` · <a href="https://doi.org/${esc(m.doi)}" target="_blank" rel="noopener">doi:${esc(m.doi)}</a>` : ""}${doc.pmcid ? ` · <a href="https://pmc.ncbi.nlm.nih.gov/articles/${esc(doc.pmcid)}/" target="_blank" rel="noopener">${esc(doc.pmcid)}</a>` : ""}${pprPmid(doc.pmid) ? ` · <a href="https://pubmed.ncbi.nlm.nih.gov/${esc(pprPmid(doc.pmid))}/" target="_blank" rel="noopener">PubMed</a>` : ""}${pprAcc(doc.paper).length ? ` · data ${pprAcc(doc.paper).join(", ")}` : ""} · ${pprBadge(doc.mode)}</div>`;
}
const msState = {head: false, rel: true, all: false};
const mToggles = () => `<div class="mtog"><label><input type="checkbox" ${msState.head ? "checked" : ""} onchange="msState.head=this.checked;this.closest('.ms').classList.toggle('headline',this.checked)"> Headline claims only</label><label><input type="checkbox" ${msState.rel ? "checked" : ""} onchange="msState.rel=this.checked;this.closest('.ms').classList.toggle('norel',!this.checked)"> Related sentences</label><label><input type="checkbox" ${msState.all ? "checked" : ""} onchange="msState.all=this.checked;this.closest('.ms').classList.toggle('allnotes',this.checked)"> Show all notes</label></div>`;
function msFull(doc) {
  const claims = doc.claims, main = doc.main || {}, related = doc.related || {};
  const at = {}, first = {}, rel = {};
  for (const [id, hits] of Object.entries(main)) { hits.forEach(([b, s]) => ((at[b] ??= {})[s] ??= []).push(id)); first[id] = hits[0][0]; }
  for (const [id, hits] of Object.entries(related)) hits.forEach(([b, s]) => ((rel[b] ??= {})[s] ??= []).push(id));
  const cardsAt = {}; for (const [id, b] of Object.entries(first)) (cardsAt[b] ??= []).push(id);
  const rank = id => (/headline/i.test(claims[id]?.centrality || "") ? 0 : 1);
  const ids = Object.keys(claims), short = x => x.replace(doc.paper + "-", "");
  let out = mHeader(doc, "Annotated paper") + `<div class="mlic">${doc.licence_url ? `<a href="${esc(doc.licence_url)}" target="_blank" rel="noopener">${esc(String(doc.licence).toUpperCase())}</a>` : esc(String(doc.licence).toUpperCase())}. ${esc(doc.licence_text)} Text from Europe PMC; references to the bibliography, tables and equations removed. Highlights, tags and notes added by oktopy (${esc(doc.generated)}): they are this project's re-tests, not the authors'.</div>
  <div class="msum"><div><div class="n"><b>${ids.length}</b>claims extracted from this paper · ${Object.keys(main).length} highlighted where they are made · click a highlighted sentence or its tag to open its note</div>${mvbar(ids.map(i => claims[i].verdict))}</div>${mToggles()}</div>
  <div class="doc">`;
  doc.blocks.forEach((b, bi) => {
    if (b.k === "h") { const h = Math.min(4, b.lv + 1); out += `<h${h}>${esc(b.t)}</h${h}>`; return; }
    const sents = b.s.map((s, si) => {
      const here = (at[bi] || {})[si] || [], r = ((rel[bi] || {})[si] || []).filter(x => !here.includes(x));
      if (here.length) {
        here.sort((a, c) => rank(a) - rank(c));
        const c0 = claims[here[0]], head = here.some(x => rank(x) === 0);
        return `<span class="s hl${head ? " head" : ""}" data-claims="${here.join(" ")}" style="--c:${MVC(c0.verdict)}">${esc(s)}</span>${here.map(x => `<span class="mtag${rank(x) === 0 ? " head" : ""}" data-claim="${esc(x)}" style="--c:${MVC(claims[x].verdict)}" title="${esc(claims[x].statement)} — ${esc(claims[x].verdict)}">${esc(short(x))}</span>`).join("")}`;
      }
      if (r.length) return `<span class="s rel" data-claims="${r.join(" ")}" title="Related to ${esc(r.map(short).join(", "))}: names the claim's genes and cell type">${esc(s)}</span>`;
      return `<span class="s">${esc(s)}</span>`;
    }).join(" ");
    out += `<div class="txt${b.k === "fig" ? " fig" : ""}">${b.k === "fig" ? `<span class="lab">${esc(b.lab)}</span>` : ""}<p>${sents}</p></div>`;
    if (cardsAt[bi]) out += `<div class="mslot">${cardsAt[bi].sort((a, c) => rank(a) - rank(c)).map(id => mCard(doc, claims[id])).join("")}</div>`;
  });
  if ((doc.unplaced || []).length) out += `<div class="munplaced"><div class="kicker">Not found in the text</div>${doc.unplaced.map(id => `<div style="margin:8px 0">${mCard(doc, claims[id])}<span class="sub">Quote: “${esc(claims[id].quote)}” · ${esc(claims[id].location)}</span></div>`).join("")}</div>`;
  const total = doc.blocks.length;
  return out + `</div><div class="mmini">${Object.entries(first).map(([id, b]) => `<i style="top:${(100 * b / total).toFixed(2)}%;--c:${MVC(claims[id].verdict)}" data-claim="${esc(id)}" title="${esc(claims[id].statement)}"></i>`).join("")}</div>`;
}
function msNotes(doc) {
  const claims = Object.values(doc.claims);
  return mHeader(doc, "Claims of this paper") + `<div class="mexplain">The full text of this article is not openly licensed for reuse (${esc(doc.reason)}), so it is not reproduced here. Read it at the publisher${doc.meta?.doi ? ` (<a href="https://doi.org/${esc(doc.meta.doi)}" target="_blank" rel="noopener">doi:${esc(doc.meta.doi)}</a>)` : ""}. Below, each claim this project extracted, with a short quote (at most 15 words) and where to find it in the paper.</div>
  <div class="msum"><div><div class="n"><b>${claims.length}</b>claims extracted from this paper</div>${mvbar(claims.map(c => c.verdict))}</div></div>
  <div class="mnotes">${claims.map(c => `<div class="item"><div><q>${esc(c.quote)}</q><span class="loc">${esc(c.location)}</span></div><div>${mCard(doc, c)}</div></div>`).join("")}</div>`;
}
// the papers landing: every published paper with its access badge (full text or claims & quotes), its links (DOI,
// PubMed, data accession) and how its claims fared
const pprPmid = v => { const x = String(v ?? "").replace(/\.0+$/, "").trim(); return /^\d+$/.test(x) ? x : ""; };
const pprAccUrl = a => /^https?:\/\//.test(a) ? a : /^GS[EM]\d+$/.test(a) ? `https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=${a}` : /^E-[A-Z]{4}-\d+$/.test(a) ? `https://www.ebi.ac.uk/biostudies/arrayexpress/studies/${a}`
  : /^EGA[SD]\d+$/.test(a) ? `https://ega-archive.org/${a.startsWith("EGAS") ? "studies" : "datasets"}/${a}` : /^PRJ[A-Z]{2}\d+$/.test(a) ? `https://www.ebi.ac.uk/ena/browser/view/${a}` : /^(phs\d+)/.test(a) ? `https://www.ncbi.nlm.nih.gov/projects/gap/cgi-bin/study.cgi?study_id=${a}`
  : /^syn\d+$/.test(a) ? `https://www.synapse.org/#!Synapse:${a}` : "";
function pprAcc(p) {  // accession ids of the datasets this paper produced, linked where the repository is known
  const txt = D.datasets.filter(d => d.paper === p || d.dataset === p).map(d => d.accession || "").join("; ");
  const ids = [...new Set((txt.match(/https?:\/\/[^\s;,)]+|\b(?:GS[EM]\d{3,}|E-[A-Z]{4}-\d+|EGA[SD]\d{6,}|PRJ[A-Z]{2}\d+|phs\d{6}(?:\.v\d+\.p\d+)?|syn\d{5,})\b/g) || []))];
  return ids.map(a => { const u = pprAccUrl(a), lab = /^https?:/.test(a) ? a.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] : a;
    return u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(lab)}</a>` : esc(lab); });
}
function pprLinks(doi, pmid, pmcid, p) {
  const l = [];
  if (doi) l.push(`<a href="https://doi.org/${esc(doi)}" target="_blank" rel="noopener">DOI</a>`);
  if (pmid) l.push(`<a href="https://pubmed.ncbi.nlm.nih.gov/${esc(pmid)}/" target="_blank" rel="noopener">PubMed</a>`);
  if (pmcid) l.push(`<a href="https://pmc.ncbi.nlm.nih.gov/articles/${esc(pmcid)}/" target="_blank" rel="noopener">PMC</a>`);
  const acc = pprAcc(p);
  if (acc.length) l.push(`<span class="pacc">data ${acc.slice(0, 3).join(", ")}${acc.length > 3 ? ` <span title="${esc(acc.slice(3).join(", ").replace(/<[^>]+>/g, ""))}">+${acc.length - 3}</span>` : ""}</span>`);
  return l.join("");
}
const pprBadge = mode => mode === "full" ? `<span class="pbadge full" title="Openly licensed: the full text is shown here with every claim highlighted where it is made">full text available</span>`
  : mode === "notes" ? `<span class="pbadge notes" title="The licence does not allow the text to be reproduced: shown as the list of its claims with short quotes">claims &amp; quotes only</span>`
  : `<span class="pbadge none" title="No reading view built for this paper">claims only</span>`;
pages.papers = () => {
  const pub = D.claims.filter(c => !isF(c)), byP = {}; for (const c of pub) (byP[c.paper] ??= []).push(c);
  const meta = Object.fromEntries((D.papers || []).map(p => [p.id, p]));
  const ids = [...new Set([...Object.keys(MS), ...Object.keys(byP).filter(p => meta[p])])];
  const row = id => { const doc = MS[id], m = meta[id] || {}, dm = doc?.meta || {};
    return {id, doc, first: dm.first_author || m.first_author || id, year: dm.year || (m.year ? Math.round(m.year) : ""), title: doc?.title || dm.title || m.title || id,
      journal: dm.journal || m.journal || "", doi: dm.doi || m.doi || "", pmid: pprPmid(doc?.pmid || m.pmid), pmcid: doc?.pmcid || "", mode: doc?.mode || "",
      vs: doc ? Object.values(doc.claims).map(c => c.verdict) : (byP[id] || []).map(c => c.verdict || "Untested")}; };
  const ps = ids.map(row).sort((a, b) => String(a.first).localeCompare(String(b.first)) || String(a.year).localeCompare(String(b.year)));
  const full = ps.filter(p => p.mode === "full").length, notes = ps.filter(p => p.mode === "notes").length;
  return `<div class="pgwide"><div class="kicker">Annotated papers</div><h1>The papers behind the claims</h1>
  <p class="lead">Each paper with every sentence a claim was taken from highlighted, coloured by how the claim fared when re-tested across datasets. <b>${full}</b> of ${ps.length} papers are openly licensed and readable here in full; ${notes ? `<b>${notes}</b> are shown as the list of their claims with short quotes, because their licence does not allow the text to be reproduced.` : ""} Links go to the publisher (DOI), PubMed and the data repository.</p>
  <div class="ptop"><div class="mleg">${MVORDER.map(v => `<span style="--c:${MVC(v)}">${esc(v)}</span>`).join("")}</div><div class="mleg pbl">${pprBadge("full")}${pprBadge("notes")}</div></div>
  <table class="midx pidx"><thead><tr><th>Paper</th><th>Access</th><th>Claims and their ratings</th></tr></thead><tbody>${ps.map(p =>
    `<tr${p.doc ? ` data-href="#paper/${enc(p.id)}"` : ""}><td><div class="t">${esc(p.title)}</div><div class="sub">${esc(p.first)} ${esc(p.year)}${p.journal ? " · " + esc(p.journal) : ""}</div><div class="plinks">${pprLinks(p.doi, p.pmid, p.pmcid, p.id)}</div></td>
    <td class="pacol">${pprBadge(p.mode)}</td><td class="pvcol"><div class="sub">${p.vs.length} claims</div>${mvbar(p.vs, false)}</td></tr>`).join("")}</tbody></table></div>`;
};
pages.paper = id => {
  const doc = MS[id]; if (!doc) return `<div class="empty">No annotated version of ${esc(id)}.</div>`;
  const m = doc.meta || {};
  return `<div class="ms pgwide${msState.head ? " headline" : ""}${msState.rel ? "" : " norel"}${msState.all ? " allnotes" : ""}"><div class="crumb"><a href="#papers">Papers</a> › ${esc((m.first_author || id) + " " + (m.year || ""))}</div>${doc.mode === "full" ? msFull(doc) : msNotes(doc)}</div>`;
};
function msFocus(id, scroll) {
  const cd = document.getElementById("mcard-" + id); if (!cd) return;
  document.querySelectorAll(".ms .s.on").forEach(x => x.classList.remove("on"));
  const hl = document.querySelectorAll(`.ms .s.hl[data-claims~="${CSS.escape(id)}"]`);
  hl.forEach(x => x.classList.add("on"));
  cd.classList.add("show", "flash"); setTimeout(() => cd.classList.remove("flash"), 1400);
  if (scroll) (hl[0] || cd).scrollIntoView({behavior: "smooth", block: "center"});
}
document.addEventListener("click", e => {
  if (!e.target.closest?.(".ms") || e.target.closest("a,input,label")) return;
  const t = e.target.closest("[data-claim],.s.hl,.s.rel");
  const cd = e.target.closest(".mcard"); if (cd) { cd.classList.toggle("open"); return; }
  if (t) {  // a highlighted sentence or its tag: open its notes under the paragraph, or close them when open
    const ids = t.dataset.claim ? [t.dataset.claim] : t.dataset.claims.split(" ");
    const cards = ids.map(i => document.getElementById("mcard-" + i)).filter(Boolean);
    if (t.closest(".mmini") || t.classList.contains("rel") || !cards.every(c => c.classList.contains("show"))) { ids.forEach((i, k) => msFocus(i, k === 0 && (!!t.closest(".mmini") || t.classList.contains("rel")))); }
    else { cards.forEach(c => c.classList.remove("show")); document.querySelectorAll(".ms .s.on").forEach(x => x.classList.remove("on")); }
  }
});

