// --- timeline: what each study added, in publication order, and the blind spots (oktopy timeline, 0.10.0)
const TL = D.timeline || null;
navAdd("timeline", "Timeline", 120, !TL);
const TL_SEG = [
  ["novel_holds", "New, holds", "var(--good)"], ["novel_unsettled", "New, inconclusive", "var(--none)"],
  ["novel_not_holding", "New, does not hold", "var(--crit)"], ["novel_untested", "New, untested", "var(--untested)"],
  ["repeats_confirmed", "Repeat, holds", "var(--good-soft)"], ["tlRepOther", "Repeat, not confirmed", "#c9ccd1"]];
const tlYear = s => String(s || "").slice(0, 4);
const tlHref = p => "#claims?q=" + enc(p);
function tlLegend(items) { return `<div class="tl-leg">${items.map(([, l, c]) => `<span><i style="background:${c}"></i>${esc(l)}</span>`).join("")}</div>`; }

// cumulative findings (all, and those that hold) over the studies in publication order
function tlCurve(st) {
  const W = 780, L = 44, R = 16, T = 14, B = 96, H = 300, n = st.length;
  const ymax = niceMax(Math.max(1, ...st.map(s => s.cum_findings)));
  const x = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)), y = v => T + (1 - v / ymax) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
  for (const t of ticks(0, ymax)) s += `<line class="gr" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
  const path = k => st.map((r, i) => `${i ? "L" : "M"}${x(i)},${y(r[k])}` + (i < n - 1 ? `H${x(i + 1)}` : "")).join("");
  s += `<path d="${path("cum_findings")}" fill="none" stroke="var(--ink)" stroke-width="1.6"/>`;
  s += `<path d="${path("cum_robust")}" fill="none" stroke="var(--good)" stroke-width="2.2"/>`;
  st.forEach((r, i) => {
    const t = tip(`${r.label} (${r.published})`, [`findings so far: <b>${r.cum_findings}</b>`, `that hold: <b>${r.cum_robust}</b>`, `this study: ${r.new_findings} new findings, ${r.new_robust_findings} hold`]);
    s += `<circle cx="${x(i)}" cy="${y(r.cum_findings)}" r="3.4" fill="var(--ink)"${attr(t, tlHref(r.paper))}/><circle cx="${x(i)}" cy="${y(r.cum_robust)}" r="3.4" fill="var(--good)"${attr(t, tlHref(r.paper))}/>`;
    s += `<text transform="translate(${x(i) + 4},${H - B + 14}) rotate(40)" class="link"${attr(null, tlHref(r.paper))}>${esc(r.label)}</text>`;
  });
  s += `<text x="${L}" y="${T - 3}" class="lab">distinct findings</text>`;
  return s + "</svg>";
}

// one bar per study (time order): new findings by outcome, then repeats; contribution score at the right
function tlBars(st) {
  const W = 780, LW = 150, SW = 120, RH = 24, H = st.length * RH + 30;
  const max = niceMax(Math.max(1, ...st.map(r => r.n_claims))), sc = (W - LW - SW - 30) / max;
  const cmax = Math.max(0.01, ...st.map(r => r.contribution));
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
  st.forEach((r, i) => {
    const y = i * RH; let x0 = LW + 8;
    s += `<text x="${LW}" y="${y + 16}" text-anchor="end" class="link"${attr(null, tlHref(r.paper))}>${esc(r.label)}</text>`;
    for (const [k, lab, col] of TL_SEG) {
      const v = k === "tlRepOther" ? r.repeats - r.repeats_confirmed : r[k];
      if (!v) continue;
      s += `<rect x="${x0}" y="${y + 5}" width="${Math.max(v * sc - 1, .8)}" height="${RH - 10}" fill="${col}"${attr(tip(`${r.label} (${r.published})`, [`${esc(lab)}: <b>${v}</b> of ${r.n_claims} claims`, r.co_discovered ? `${r.co_discovered} co-discovered with a study of the same date` : "", r.contradictions ? `${r.contradictions} contradict an earlier claim` : ""]), tlHref(r.paper))}/>`;
      x0 += v * sc;
    }
    if (r.contradictions) s += `<text x="${x0 + 5}" y="${y + 16}" class="lab" fill="var(--crit)">⟂${r.contradictions}</text>`;
    const cx = W - SW + 6, cw = (SW - 46) * r.contribution / cmax;
    s += `<rect x="${cx}" y="${y + 7}" width="${Math.max(cw, .8)}" height="${RH - 14}" fill="var(--ink)"${attr(tip(r.label, [`contribution score <b>${r.contribution.toFixed(2)}</b>`, `${r.new_robust_findings} new findings that hold`]))}/><text x="${cx + cw + 4}" y="${y + 16}">${r.contribution.toFixed(1)}</text>`;
  });
  for (const t of ticks(0, max)) s += `<text x="${LW + 8 + t * sc}" y="${H - 6}" text-anchor="middle">${t}</text>`;
  s += `<text x="${W - SW + 6}" y="${H - 6}">contribution</text>`;
  return s + "</svg>";
}

// saturation: share of each study's claims that are new and hold, over the publication date, with the fitted line
function tlSat(tr) {
  const st = tr.studies, W = 560, L = 44, R = 14, T = 12, B = 34, H = 230;
  const dy = s => { const [y, m, d] = String(s).split("-").map(Number); return y + ((m || 6.5) - 1) / 12 + ((d || 15) - 1) / 365; };
  const xs = st.map(r => dy(r.published)), lo = Math.floor(Math.min(...xs)), hi = Math.max(lo + 1, Math.ceil(Math.max(...xs) + 1e-9));
  const x = v => L + (v - lo) / (hi - lo) * (W - L - R), y = v => T + (1 - v / 100) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px">`;
  for (const t of [0, 25, 50, 75, 100]) s += `<line class="gr" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t}%</text>`;
  for (let yr = lo; yr <= hi; yr++) s += `<text x="${x(yr)}" y="${H - 12}" text-anchor="middle">${yr}</text>`;
  const t = tr.trend || {};
  if (t.slope != null) { const f = v => Math.max(0, Math.min(100, t.intercept + t.slope * v)); s += `<line x1="${x(lo)}" x2="${x(hi)}" y1="${y(f(lo))}" y2="${y(f(hi))}" stroke="var(--accent)" stroke-width="1.4" stroke-dasharray="5 4"/>`; }
  st.forEach((r, i) => { s += `<circle cx="${x(xs[i])}" cy="${y(100 * r.share_new_robust)}" r="${3 + Math.sqrt(r.n_claims) / 2}" fill="var(--good)" fill-opacity=".55" stroke="var(--good)"${attr(tip(`${r.label} (${r.published})`, [`new and holds: <b>${Math.round(100 * r.share_new_robust)}%</b> of ${r.n_claims} claims`]), tlHref(r.paper))}/>`; });
  return s + "</svg>";
}

function tlTable(st) {
  const top = [...st].sort((a, b) => b.contribution - a.contribution).slice(0, 3).map(r => r.paper);
  return `<table class="tl-tab"><thead><tr><th>Study</th><th>Published</th><th class="num">Claims</th><th class="num">New</th><th class="num">New, hold</th><th class="num">New, do not hold</th><th class="num">Repeats (confirmed)</th><th class="num">Contradict earlier</th><th class="num">Contribution</th></tr></thead><tbody>${st.map(r => `<tr${top.includes(r.paper) ? ' class="tl-top"' : ""}><td><a href="${tlHref(r.paper)}">${esc(r.label)}</a></td><td>${esc(r.published)}</td><td class="num">${r.n_claims}</td><td class="num">${r.novel}${r.co_discovered ? `<span class="sub"> (${r.co_discovered} shared)</span>` : ""}</td><td class="num">${r.novel_holds}</td><td class="num">${r.novel_not_holding}</td><td class="num">${r.repeats} (${r.repeats_confirmed})</td><td class="num">${r.contradictions}${r.overturned ? `<span class="sub"> (${r.overturned} overturned)</span>` : ""}</td><td class="num"><b>${r.contribution.toFixed(2)}</b></td></tr>`).join("")}</tbody></table>`;
}

function tlTrack(tr) {
  const st = tr.studies; if (!st.length) return "";
  const best = [...st].sort((a, b) => b.contribution - a.contribution)[0];
  return `<section class="card"><h2>${esc(tr.label)} claims</h2><p class="mtxt">${st.length} studies, ${tr.n_claims} claims, <b>${tr.findings}</b> distinct findings, of which <b>${tr.robust}</b> were new when published and hold in the data today. Largest contribution: <a href="${tlHref(best.paper)}">${esc(best.label)}</a> (${best.new_robust_findings} new findings that hold).</p>
  <div class="fighead"><b>Knowledge over time</b></div>${tlCurve(st)}
  <p class="note">Reading guide: each step is a study, in publication order. Black: distinct findings published so far; green: those of them that hold. A step in black without one in green adds findings the data do not bear out (or cannot test).</p>
  <div class="fighead"><b>What each study added</b></div>${tlLegend(TL_SEG)}${tlBars(st)}
  <p class="note">Reading guide: one bar per study, oldest at the top. Coloured: claims new when published, by how they fare today; pale: claims that repeat an earlier study's finding. ⟂ marks claims contradicting an earlier one. Right: contribution score (new findings × verdict weight × certainty weight).</p>
  <div class="fighead"><b>Saturation</b></div>${tlSat(tr)}
  <p class="note">Reading guide: each dot is a study (size: its number of claims); height: the share of its claims that were new and hold. Dashed: the least-squares trend. ${esc((tr.trend || {}).text || "")}</p>
  ${tlTable(st)}</section>`;
}

// blind spots: coverage matrix, demographics, claims untested for lack of data, and datasets the field lacks
function tlMatrix() {
  const cov = TL.coverage || []; if (!cov.length) return `<div class="empty">No harmonised donor tables found.</div>`;
  const key = r => [r.group, r.modality, r.region].join("|");
  const cols = [...new Map(cov.map(r => [key(r), r])).values()];
  const present = new Set(cov.map(r => r.cell_class));
  const rows = [...(TL.classes || []).filter(c => present.has(c)), ...[...present].filter(c => !(TL.classes || []).includes(c)).sort()];
  const at = {}; cov.forEach(r => { at[key(r) + "|" + r.cell_class] = r; });
  const groups = []; cols.forEach(c => { const g = groups[groups.length - 1]; if (g && g.group === c.group) g.n++; else groups.push({group: c.group, n: 1}); });
  const vmax = Math.max(1, ...cov.map(r => Math.min(r.cases, r.controls)));
  const fill = v => v <= 0 ? "#ffffff" : mix("#eef3f9", "#1d4f91", Math.min(1, Math.log1p(v) / Math.log1p(vmax)));
  const thin = TL.settings?.thin_donors ?? 10;
  return `<div class="tl-mxwrap"><table class="tl-mx"><thead><tr><th></th>${groups.map(g => `<th colspan="${g.n}" class="tl-g">${esc(g.group)}</th>`).join("")}</tr><tr><th></th>${cols.map(c => `<th class="tl-c">${esc(c.modality)}<br><span class="sub">${esc(c.region)}</span></th>`).join("")}</tr></thead><tbody>${rows.map(cl => `<tr><td class="tl-r">${esc(cl)}</td>${cols.map(c => { const r = at[key(c) + "|" + cl]; if (!r) return `<td class="tl-na" title="not measured"></td>`; const v = Math.min(r.cases, r.controls);
    return `<td style="background:${fill(v)};color:${v > vmax / 3 ? "#fff" : "var(--ink)"}" class="${v < thin ? "tl-thin" : ""}"${attr(tip(`${cl} · ${c.group}`, [`${esc(c.modality)}, ${esc(c.region)}`, `<b>${r.cases}</b> case and <b>${r.controls}</b> control donors with ≥ ${TL.settings?.min_cells ?? 10} cells`, `${r.datasets} dataset${r.datasets == 1 ? "" : "s"}`]))}>${r.cases}/${r.controls}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function tlDemo() {
  const d = TL.demographics || []; if (!d.length) return "";
  return `<table class="tl-tab"><thead><tr><th>Species / model</th><th class="num">Datasets</th><th class="num">Donors</th><th class="num">Cases / controls</th><th class="num">Not in this comparison</th><th class="num">Female / male / unknown</th><th class="num">With stage</th><th class="num">Datasets with ancestry</th></tr></thead><tbody>${d.map(r => `<tr><td>${esc(r.group)}</td><td class="num">${r.datasets}</td><td class="num">${r.donors}</td><td class="num">${r.cases} / ${r.controls}</td><td class="num"${r.not_covered ? ' title="donors with another diagnosis in the same study: outside this comparison, so not counted as cases or controls"' : ""}>${r.not_covered ?? 0}</td><td class="num">${r.female} / ${r.male} / ${r.sex_unknown}</td><td class="num">${r.with_stage}</td><td class="num">${r.ancestry_datasets}</td></tr>`).join("")}</tbody></table>`;
}

function tlUntested() {
  const u = TL.untested || {}; const n = u.counts || [];
  if (!n.length) return `<p class="mtxt">No claim is untested for lack of data.</p>`;
  return `<p class="mtxt"><b>${u.data}</b> of ${u.total} untested claims lack data of the same kind or another kind of data (the untested categories “data” and “modality”).</p>
  ${hbars(n.map(r => ({label: r.label.length > 62 ? r.label.slice(0, 60) + "…" : r.label, v: r.n, color: UNT_COL[r.category] || "#5c6670", tip: tip(r.code, [esc(r.label), `What would help: ${esc(r.fix)}`])})), {width: 760, labelW: 420, positive: true, axis: "untested claims"})}
  <p class="note">Reading guide: one bar per reason; grey: not enough data of the same kind, blue: needs another kind of data. Hover for what would make the claims testable.</p>`;
}

function tlWanted() {
  const w = TL.wanted || []; if (!w.length) return `<p class="mtxt">No missing dataset stands out from the counts.</p>`;
  return `<ol class="tl-want">${w.map(r => `<li><span class="tl-n">${r.n_claims}</span><span class="pill" style="font-size:11px">${esc(r.kind)}</span> ${esc(r.text)}</li>`).join("")}</ol>${TL.n_wanted > w.length ? `<p class="note">Top ${w.length} of ${TL.n_wanted}; all in results/timeline/wanted.tsv.</p>` : ""}`;
}

pages.timeline = () => {
  if (!TL) return `<div class="empty">The study timeline has not been built (oktopy timeline).</div>`;
  const tr = TL.tracks || [], vw = TL.weights?.verdict || {}, cw = TL.weights?.certainty || {};
  const tot = k => tr.reduce((a, t) => a + (t[k] || 0), 0);
  return `<h1>Study timeline</h1><p class="lead">The studies in the order they were published: how much each one added that was new, and whether it holds in the data today. Then the blind spots: what data the field does not have yet.</p>
  <div class="tiles"><div class="tile"><b>${new Set(tr.flatMap(t => t.studies.map(s => s.paper))).size}</b><span>studies</span></div><div class="tile"><b>${tot("findings")}</b><span>distinct findings</span></div><div class="tile"><b>${tot("robust")}</b><span>new findings that hold</span></div><div class="tile"><b>${(TL.untested || {}).data ?? 0}</b><span>claims untested for lack of data</span></div></div>
  <p class="mtxt">A claim is a <b>repeat</b> when an earlier study made an equivalent claim: the same consensus statement with the same direction, or the same cell class, genes or process, direction and kind of claim (a curated table can settle any pair). Studies published the same day are concurrent and share what they found. A claim holds when its verdict is Supported, Likely supported or Partly supported. The <b>contribution score</b> adds, over the findings a study introduced, verdict weight (${Object.entries(vw).filter(([, v]) => v).map(([k, v]) => `${esc(k)} ${v}`).join(", ")}, else 0) × certainty weight (${Object.entries(cw).map(([k, v]) => `${esc(k)} ${v}`).join(", ")}). Human first; each species on its own.</p>
  ${tr.map(tlTrack).join("")}
  <section class="card" id="blindspots"><h2>Blind spots</h2><p class="mtxt">Where the field's data are thin or missing, and the datasets that would help most.</p>
  <div class="fighead"><b>Coverage</b></div>${tlMatrix()}
  <p class="note">Reading guide: rows are cell classes, columns species or model (human first), modality and tissue. Each cell: donors with enough cells of the class, cases / controls; darker means more (the smaller of the two). Outlined cells have fewer than ${TL.settings?.thin_donors ?? 10} on one side; blank: not measured.</p>
  ${tlDemo()}
  <div class="fighead"><b>Claims untested because of data</b></div>${tlUntested()}
  <div class="fighead"><b>Datasets the field does not have yet</b></div>${tlWanted()}
  <p class="note">Ranked by the number of claims each would serve, from the counts above (claims made testable; claims now inconclusive where the cell is thin; claims about sex or stage when donors lack them).</p></section>`;
};
