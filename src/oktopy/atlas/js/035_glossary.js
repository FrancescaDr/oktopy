// glossary (oktopy.glossary): #glossary lists every term; #glossary/<term> scrolls to it and highlights it. The (i)
// links next to labels come from info(term) in 010_core.js; glsI adds the entry's one-line meaning as the tooltip.
const GLS = D.glossary || {};
const GLS_GROUPS = ["Ratings", "Certainty (GRADE)", "Tests and outcomes", "Data", "Synthesis and scope"];
const glsI = term => info(term, GLS[term]?.short || "");
const glsVKey = v => "verdict_" + String(v || "Untested").replace(/\s*\(no effect\)$/, "").toLowerCase().replace(/\s+/g, "_");
const glsOKey = o => "outcome_" + o;
const GLS_DOMAIN = {rob: "risk_of_bias", inconsistency: "inconsistency", indirectness: "indirectness", imprecision: "imprecision",
  dependence: "dependence", robustness: "robustness", upgrade: "upgrade"};
// the swatch a term stands for (verdicts and outcomes keep the page's one palette)
function glsSwatch(k) {
  if (k.startsWith("verdict_")) { const v = GLS[k]?.label; return v ? `<i class="glssw" style="background:${VCOL(v)}"></i>` : ""; }
  if (k.startsWith("outcome_")) { const o = OUT[k.slice(8)]; return o ? `<i class="glssw" style="background:${o[1]}"></i>` : ""; }
  return "";
}
function glsEntry(k, on) {
  const e = GLS[k];
  return `<div class="glsent${on ? " on" : ""}" id="gls-${esc(k)}"><h3>${glsSwatch(k)}<a href="#glossary/${enc(k)}">${esc(e.label || k)}</a></h3>
    ${e.short ? `<p class="glsshort">${esc(e.short)}</p>` : ""}${e.definition ? `<p>${esc(e.definition)}</p>` : ""}
    <dl>${e.computed ? `<dt>How it is computed</dt><dd>${esc(e.computed)}</dd>` : ""}${e.example ? `<dt>Example</dt><dd>${esc(e.example)}</dd>` : ""}</dl>
    ${(e.see || []).filter(s => GLS[s]).length ? `<div class="glssee">See also ${e.see.filter(s => GLS[s]).map(s => `<a href="#glossary/${enc(s)}">${esc(GLS[s].label)}</a>`).join(" · ")}</div>` : ""}</div>`;
}
pages.glossary = term => {
  const keys = Object.keys(GLS), sel = typeof term === "string" ? term : "";
  if (!keys.length) return `<h1>Glossary</h1><div class="empty">This build has no glossary.</div>`;
  const groups = [...GLS_GROUPS, ...new Set(keys.map(k => GLS[k].group).filter(g => !GLS_GROUPS.includes(g)))].filter(g => keys.some(k => GLS[k].group === g));
  if (sel) setTimeout(() => document.getElementById("gls-" + sel)?.scrollIntoView?.({block: "center"}), 0);
  return `<div class="crumb"><a href="#methods">Methods</a> › Glossary</div><h1>Glossary</h1>
  <p class="lead">What the labels on these pages mean, how each is computed, with a small example. A small <a class="info" href="#glossary">i</a> next to a label anywhere in the ${esc(NOUN)} opens its entry here.</p>
  ${sel && !GLS[sel] ? `<div class="note">No entry “${esc(sel)}”; all terms are listed below.</div>` : ""}
  <div class="glsidx">${groups.map(g => `<div><b>${esc(g)}</b>${keys.filter(k => GLS[k].group === g).map(k => `<a href="#glossary/${enc(k)}" class="${k === sel ? "on" : ""}">${esc(GLS[k].label)}</a>`).join("")}</div>`).join("")}</div>
  ${groups.map(g => `<section class="card"><h2>${esc(g)}</h2><div class="glsgrid">${keys.filter(k => GLS[k].group === g).map(k => glsEntry(k, k === sel)).join("")}</div></section>`).join("")}`;
};
