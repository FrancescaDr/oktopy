// --- models vs human (oktopy translation, 0.10): do the human findings that hold reproduce in each animal model?
// D.translation = {models: [{model, species}], features: [...], cells: {"feature|model": [status, k, r, d, n, c, z,
// datasets, model_rating, reason]}, fidelity: [...], best: [...]}. Context only: never part of a human rating.
const TR = D.translation || null;
navAdd("translation", "Models vs human", 130, !TR);
const trState = {by: "statement", only: "tested"};
const TR_MODELS = TR ? TR.models.map(m => m.model) : [];
const TR_F = TR ? Object.fromEntries(TR.features.map(f => [f.feature_id, f])) : {};
const trCell = (f, m) => (TR.cells[`${f}|${m}`] || ["not_testable", 0, 0, 0, 0, 0, null, "", "", ""]);
const trMname = m => String(m).replace(/^(mouse|rat|macaque|zebrafish):\s*/i, "");
const trKind = {claim: "Claim", statement: "Consensus statement", survey: "Data-derived finding"};
const trHref = f => f.kind === "claim" ? "#claim/" + enc(f.feature_id) : f.kind === "statement" ? "#statement/" + enc(f.feature_id) : "#survey";
function trTip(f, m) {
  const [st, k, r, d, n, c, z, ds, mr, why] = trCell(f.feature_id, m);
  const unit = f.kind === "statement" ? "member claim" : "dataset";
  return tip(`${trMname(m)} · ${(OUT[st] || OUT.not_testable)[0]}`, [esc(String(f.label).slice(0, 140)),
    k ? `${k} ${unit}${k == 1 ? "" : "s"} tested: ${r} reproduced, ${d} same direction, ${n} not reproduced, ${c} contradicted` : esc(why || "not testable"),
    z != null ? `pooled z (as in human) ${f2(z)}` : "", mr ? `rating in the model: ${esc(mr)}` : ""]);
}
const trSq = (f, m) => { const st = trCell(f.feature_id, m)[0]; return `<td class="trc"><i style="background:${(OUT[st] || OUT.not_testable)[1]}"${attr(trTip(f, m), trHref(f))}></i></td>`; };
function trFidelity() { // one row per model: share reproduced with its Wilson 95% interval, and the split of the testable
  const rows = TR.fidelity.filter(r => r.scope === "all"), W = 420;
  return `<table class="trfid"><thead><tr><th>Model</th><th>Testable</th><th>Reproduced (95% CI)</th><th style="width:${W}px">Share reproduced</th><th>Split of the testable features</th></tr></thead><tbody>${rows.map(r => {
    const n = +r.n_testable, sh = n ? +r.share_reproduced : null, x = v => Math.round(W * v);
    const bar = n ? `<svg width="${W}" height="16"><line x1="0" x2="${W}" y1="8" y2="8" class="ax"/><line x1="${x(+r.lo)}" x2="${x(+r.hi)}" y1="8" y2="8" stroke="var(--ink)" stroke-width="1.5"/><rect x="${x(sh) - 5}" y="3" width="10" height="10" fill="var(--good)"/>${[0, .25, .5, .75, 1].map(t => `<line x1="${x(t)}" x2="${x(t)}" y1="5" y2="11" class="ax"/>`).join("")}</svg>` : `<span class="sub">nothing testable</span>`;
    const split = n ? `<span class="trsplit">${TR_INFO.map(k => +r["n_" + k] ? `<i style="background:${OUT[k][1]};flex:${+r["n_" + k]}" title="${OUT[k][0]}: ${+r["n_" + k]}"></i>` : "").join("")}</span>` : "";
    return `<tr><td class="trnw"><b>${esc(trMname(r.model))}</b> <span class="sub">${esc(r.species)}</span></td><td>${n} of ${r.n_features}</td><td class="trnw">${n ? `${r.n_reproduced} · ${pct(+r.n_reproduced, n)}% (${Math.round(100 * r.lo)}–${Math.round(100 * r.hi)}%)` : "–"}</td><td>${bar}</td><td>${split}</td></tr>`; }).join("")}</tbody></table>
  <div class="note">Reading guide: the square is the share of the human findings testable in the model that it reproduces; the line is its 95% interval (Wilson). Counted over the claims and data-derived findings; consensus statements summarise claims and are not counted twice. The coloured strip splits the testable findings by outcome.</div>`;
}
const TR_INFO = ["reproduced", "direction_only", "not_reproduced", "contradicted"];
function trCellClass() { // model x cell class: share reproduced where at least 3 findings are testable
  const rows = TR.fidelity.filter(r => r.scope === "cell_class" && +r.n_testable >= 3);
  const cells = [...new Set(rows.map(r => r.value))].sort((a, b) => CELLS.indexOf(a) - CELLS.indexOf(b) || a.localeCompare(b));
  if (!cells.length) return "";
  const get = (m, c) => rows.find(r => r.model === m && r.value === c);
  return `<section class="card"><h2>Which model for which cell type</h2><div class="trscroll"><table class="trmat"><thead><tr><th></th>${cells.map(c => `<th class="trrot"><span>${esc(cname(c))}</span></th>`).join("")}</tr></thead><tbody>${TR_MODELS.map(m => `<tr><td class="trnw trlab">${esc(trMname(m))}</td>${cells.map(c => { const r = get(m, c); if (!r) return `<td class="trc"><i class="na"></i></td>`;
      return `<td class="trc"><i class="big" style="background:${mix("#f1f1ee", "#1f7a4d", +r.share_reproduced)};color:${+r.share_reproduced > .55 ? "#fff" : "var(--ink)"}" data-tip="${esc(tip(`${trMname(m)} · ${cname(c)}`, [`${r.n_reproduced} of ${r.n_testable} testable findings reproduced (${Math.round(100 * r.share_reproduced)}%, 95% CI ${Math.round(100 * r.lo)}–${Math.round(100 * r.hi)}%)`]))}">${Math.round(100 * r.share_reproduced)}</i></td>`; }).join("")}</tr>`).join("")}</tbody></table></div>
  <div class="note">Reading guide: each square is the percentage of the human findings about that cell type (testable in the model, at least 3) that the model reproduces; darker green is more. Empty: fewer than 3 testable.</div></section>`;
}
function trGroups() { // feature rows grouped by consensus statement (its own row first) or by cell type
  const feats = TR.features.filter(f => f.kind !== "statement");
  const tested = f => TR_MODELS.some(m => trCell(f.feature_id, m)[0] !== "not_testable");
  const keep = f => trState.only === "all" || tested(f);
  const g = [];
  if (trState.by === "statement") {
    const stm = TR.features.filter(f => f.kind === "statement");
    stm.forEach(s => g.push({head: s, rows: feats.filter(f => f.kind === "claim" && f.group === s.feature_id && keep(f))}));
    const rest = feats.filter(f => f.kind === "claim" && !TR_F[f.group] && keep(f));
    if (rest.length) g.push({title: "Claims in no consensus statement", rows: rest});
  } else {
    const cs = [...new Set(feats.filter(f => f.kind === "claim").map(f => f.cell_class || "other"))].sort((a, b) => CELLS.indexOf(a) - CELLS.indexOf(b) || a.localeCompare(b));
    cs.forEach(c => g.push({title: cname(c), rows: feats.filter(f => f.kind === "claim" && (f.cell_class || "other") === c && keep(f))}));
  }
  const sv = feats.filter(f => f.kind === "survey" && keep(f));
  if (sv.length) g.push({title: "Data-derived findings (survey)", rows: sv});
  return g.filter(x => x.rows.length || x.head);
}
function trMatrix() {
  const head = `<tr><th class="trlab">Human finding</th>${TR_MODELS.map(m => `<th class="trm" title="${esc(m)}">${esc(trMname(m))}</th>`).join("")}</tr>`;
  const body = trGroups().map(x => {
    const h = x.head ? `<tr class="trg"><td class="trlab"><a href="#statement/${enc(x.head.feature_id)}">${esc(x.head.label)}</a> <span class="sub">${x.rows.length} claim${x.rows.length == 1 ? "" : "s"}</span></td>${TR_MODELS.map(m => trSq(x.head, m)).join("")}</tr>`
      : `<tr class="trg"><td class="trlab" colspan="${TR_MODELS.length + 1}">${esc(x.title)} <span class="sub">${x.rows.length}</span></td></tr>`;
    return h + x.rows.map(f => `<tr><td class="trlab trsubl"><a href="${trHref(f)}" title="${esc(f.label)}">${esc(f.kind === "claim" ? f.feature_id + " · " : "")}${esc(f.label)}</a></td>${TR_MODELS.map(m => trSq(f, m)).join("")}</tr>`).join("");
  }).join("");
  return `<div class="trscroll trtall"><table class="trmat"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
}
function trBest() { // per feature the models that reproduce it (then same direction only), ranked
  const by = {}; TR.best.forEach(r => (by[r.feature_id] ??= []).push(r));
  const order = {statement: 0, claim: 1, survey: 2};
  const list = Object.keys(by).filter(f => TR_F[f]).sort((a, b) => order[TR_F[a].kind] - order[TR_F[b].kind] || a.localeCompare(b));
  const chip = r => `<span class="trchip"${attr(tip(trMname(r.model), [r.status === "reproduced" ? `reproduced in ${r.n_reproduced} of ${r.n_datasets}` : `same direction in ${r.n_datasets} tested, not significant`]))}><i style="background:${OUT[r.status][1]}"></i>${esc(trMname(r.model))}</span>`;
  const row = f => { const F2 = TR_F[f], rs = by[f], rep = rs.filter(r => r.status === "reproduced"), dir = rs.filter(r => r.status === "direction_only");
    return `<tr><td class="trnw sub">${esc(trKind[F2.kind])}</td><td class="trbl"><a href="${trHref(F2)}">${esc(F2.label)}</a></td><td class="trnw">${esc(F2.cell_class ? cname(F2.cell_class) : "")}</td><td class="trnw">${rep.map(chip).join(" ") || `<span class="sub">none</span>`}</td><td class="trnw">${dir.map(chip).join(" ")}</td></tr>`; };
  const N = 25, head = `<thead><tr><th></th><th>Human finding</th><th>Cell type</th><th>Reproduced in</th><th>Same direction only in</th></tr></thead>`;
  if (!list.length) return `<div class="empty">No model reproduces a human finding, even in direction.</div>`;
  return `<div class="trscroll"><table class="trbest">${head}<tbody>${list.slice(0, N).map(row).join("")}</tbody></table></div>` +
    (list.length > N ? `<details><summary class="sub" style="cursor:pointer">Show all ${list.length}</summary><div class="trscroll"><table class="trbest">${head}<tbody>${list.slice(N).map(row).join("")}</tbody></table></div></details>` : "");
}
pages.translation = () => {
  if (!TR) return `<div class="empty">This field has no animal datasets.</div>`;
  const nf = TR.features.length, ns = TR.features.filter(f => f.kind === "statement").length, nv = TR.features.filter(f => f.kind === "survey").length;
  return `<h1>Mouse models against the human disease</h1>
  <p class="lead">Do the human findings that hold up reproduce in each animal model, and which model suits which feature? ${nf - ns - nv} human claims, ${ns} consensus statements${nv ? ` and ${nv} data-derived findings` : ""} that hold, each checked in ${TR_MODELS.length} model${TR_MODELS.length == 1 ? "" : "s"} kept apart. Context only: no result here changes a human rating.</p>
  <section class="card"><h2>How faithful is each model</h2>${trFidelity()}</section>
  ${trCellClass()}
  <section class="card"><div class="sechead"><div><h2>Finding by model</h2><p>Each row a human finding, each column a model. Consensus statements head their claims.</p></div>
  <div class="controls"><select onchange="trState.by=this.value;rerender()"><option value="statement"${trState.by === "statement" ? " selected" : ""}>Group by consensus statement</option><option value="cell"${trState.by === "cell" ? " selected" : ""}>Group by cell type</option></select>
  <select onchange="trState.only=this.value;rerender()"><option value="tested"${trState.only === "tested" ? " selected" : ""}>Testable in some model</option><option value="all"${trState.only === "all" ? " selected" : ""}>All findings</option></select></div></div>
  ${outLegend()}${trMatrix()}
  <div class="note">Reading guide: green, the model reproduces the human finding (most of its datasets go the human way, at least one significantly); amber, same direction only; grey, not reproduced; red, contradicted; pale, not testable (no counterpart comparison, gene or cell state). A statement's square summarises its member claims. Hover for the counts; click to open the finding.</div></section>
  <section class="card"><h2>Which model for which finding</h2><p class="sub">For each human finding, the models that reproduce it, best first (most reproducing datasets, then the pooled z).</p>${trBest()}</section>`;
};
