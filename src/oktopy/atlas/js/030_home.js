pages.home = () => {
  const s = D.stats, pub = D.claims.filter(c => !isF(c)), organ = ICON[F.organ] || null;
  const bands = SYNTH ? SYN_STRATA.filter(st => SYNTH.statements.some(x => x.stratum === st.stratum)) : [];
  const ov = SYNTH?.sections?.find(x => x.section === "overview");
  return `<div class="hero"><div><div class="kicker">${esc(F.crumb || F.title || "Claim atlas")}</div><h1>${esc(F.headline || F.title || "Claim atlas")}</h1>
    ${ov ? `<div class="narr lead">${ov.html}</div>` : `<p class="lead">${esc(F.lead || "")}</p>`}
    <div class="heronums"><span><b>${s.claims}</b>claims</span><span><b>${s.papers}</b>studies</span><span><b>${s.datasets}</b>datasets</span><span><b>${s.donors.toLocaleString()}</b>donors</span>${SPLIT ? `<span>${SPECIES.map(sp => `${spIcon(sp, 15)} ${D.datasets.filter(d => spOfD(d) === sp).length}`).join(" &nbsp; ")}<em>datasets by species</em></span>` : ""}</div></div>
    ${organ ? `<div class="heroorgan">${organ(170)}</div>` : ""}</div>
  <section class="fig"><div class="fighead"><span class="fignum">Figure 1</span><h2>Every claim and how it fared</h2><p>One square per claim, coloured by its rating after re-testing at donor level in its own data and in every other dataset of its species. Hover for the claim, click to open it.</p></div>
    <div class="wafflewrap">${(SPLIT ? SPECIES : ["all"]).map(sp => { const l = sp === "all" ? pub : pub.filter(c => spOfC(c).includes(sp));
      return `<div><div class="wl">${sp === "all" ? "" : spIcon(sp, 14) + " "}<b>${esc(sp === "all" ? "All claims" : spName(sp))}</b> <span class="sub">${l.length} claims</span></div>${waffle(l, {per: SPLIT ? 26 : 40})}</div>`; }).join("")}</div>
    <div class="legend">${VORDER.filter(v => pub.some(c => (c.verdict || "Untested") === v)).map(v => `<span><i style="background:${VCOL(v)}"></i>${esc(v)} ${pub.filter(c => (c.verdict || "Untested") === v).length}</span>`).join("")}</div></section>
  ${SYNTH ? `<section class="fig"><div class="fighead"><span class="fignum">Figure 2</span><h2>What the claims add up to</h2><p>Consensus statements over groups of claims, rated from their members. ${LENS ? `The dots on the right show how the member claims fared in each ${LENS.key === "species" ? "species" : "species and model"}, ${LENS.key === "species" ? "" : "with every mouse model kept apart, "}as context: <span class="ldot on" style="--c:var(--good)"></span> holds, <span class="ldot on" style="--c:var(--crit)"></span> against the claim, <span class="ldot on" style="--c:var(--none)"></span> not shown, <span class="ldot" style="--c:var(--untested)"></span> not tested.` : ""}</p></div>
    ${bands.map(st => `<h3>${esc(st.label)}</h3>${stmtFigure(SYNTH.statements.filter(x => x.stratum === st.stratum))}`).join("")}
    <div class="note"><a href="#summary">Read the story behind these statements →</a></div></section>` : ""}
  <section class="fig"><div class="fighead"><span class="fignum">Figure ${SYNTH ? 3 : 2}</span><h2>Cell by cell</h2><p>The claims about each cell type, by species: the arrow is the direction of its share in the supported composition claims, the bar the ratings of all its claims. Click a row for the cell type.</p></div>${cellFigure()}</section>
  ${HAS_MS ? `<section class="fig"><div class="fighead"><span class="fignum">Papers</span><h2>Read the claims where they were made</h2><p>Each paper with the sentences its claims come from highlighted in the colour of their rating. Click a paper.</p></div>
    <div class="papgrid">${Object.values(MS).sort((a, b) => (a.meta.first_author || a.paper).localeCompare(b.meta.first_author || b.paper)).map(p => `<a class="papcell" href="#paper/${enc(p.paper)}"><b>${esc(p.meta.first_author || p.paper)} ${esc(p.meta.year || "")}</b><span class="sub">${Object.keys(p.claims).length} claims · ${p.mode === "full" ? "full text" : "claims and quotes"}</span>${mvbar(Object.values(p.claims).map(c => c.verdict), false)}</a>`).join("")}</div></section>` : ""}
  <section class="fig"><div class="fighead"><span class="fignum">How</span><h2>From papers to ratings</h2></div>${PIPE()}
    <div class="readon"><a href="#methods">Methods: how every step was done →</a>${PAPERS_HREF ? `<a href="${esc(PAPERS_HREF)}">Read the papers with their claims highlighted →</a>` : ""}<a href="#claims">All claims →</a><a href="#datasets">The datasets →</a></div></section>`;
};

