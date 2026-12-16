// ------------------------------------------------------------------ cell-type annotation of a dataset (results/celltypes)
const CT = D.celltypes || {};
function dotplot(ds) {
  const t = CT[ds]; if (!t || !t.genes?.length) return "";
  const cw = 19, rh = 21, lw = 190, th = 74, W = lw + t.genes.length * cw + 10, H = th + t.classes.length * rh + 8;
  const gmax = t.genes.map((g, j) => Math.max(1e-9, ...t.classes.map((c, i) => t.mean[i][j])));
  const ramp = v => { const a = [242, 242, 239], b = [29, 79, 145], k = Math.max(0, Math.min(1, v)); return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(",")})`; };
  let s = `<svg class="dotplot" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Marker genes by cell class">`;
  t.genes.forEach((g, j) => { const x = lw + j * cw + cw / 2;
    s += `<text x="${x}" y="${th - 6}" transform="rotate(-60 ${x} ${th - 6})" font-size="11" font-style="italic" fill="var(--ink2)">${esc(g)}</text>`; });
  t.classes.forEach((c, i) => { const y = th + i * rh + rh / 2;
    s += `<g transform="translate(4 ${y - 8})">${glyph(c, 16).replace("<svg", "<svg x=\"0\" y=\"0\"")}</g><text x="24" y="${y + 4}" font-size="12" fill="var(--ink)">${esc(c)}</text><text x="${lw - 8}" y="${y + 4}" font-size="10.5" text-anchor="end" fill="var(--muted)">${(t.n_cells?.[c] ?? "").toLocaleString()}</text>`;
    t.genes.forEach((g, j) => { const x = lw + j * cw + cw / 2, own = t.gene_class?.[g] === c;
      if (own) s += `<rect x="${x - cw / 2 + .5}" y="${y - rh / 2 + .5}" width="${cw - 1}" height="${rh - 1}" fill="none" stroke="var(--line)"/>`;
      const f = t.frac[i][j], r = Math.sqrt(Math.max(0, f)) * 8.5;
      if (r > .4) s += `<circle cx="${x}" cy="${y}" r="${r.toFixed(2)}" fill="${ramp(t.mean[i][j] / gmax[j])}" data-tip="<b>${esc(g)}</b> in ${esc(c)}<br>${Math.round(100 * f)}% of cells · mean ${t.mean[i][j].toFixed(2)} log1p CP10k${t.gene_class?.[g] ? `<br>marker of ${esc(t.gene_class[g])}` : ""}"/>`; }); });
  s += `</svg>`;
  const sz = [.25, .5, .75, 1].map(f => `<span><svg width="20" height="20"><circle cx="10" cy="10" r="${(Math.sqrt(f) * 8.5).toFixed(1)}" fill="var(--ink2)"/></svg>${f * 100}%</span>`).join("");
  return `<div class="dpwrap">${s}</div><div class="legend">Share of cells expressing: ${sz}<span style="margin-left:14px">Mean expression, scaled per gene: <i style="background:${ramp(.1)}"></i>low <i style="background:${ramp(1)}"></i>high</span><span>Boxed: the class the gene marks</span></div>`;
}
function annotationSection(id) {
  const t = CT[id]; if (!t) return "";
  const a = t.annotation || {}, mc = a.marker_check;
  const rows = (a.mapping || []);
  return `<section class="card"><div class="sechead"><div><h2>How the cells were annotated</h2><p>${esc(a.method || "")}</p></div></div>
  <div class="two"><div><dl class="kv"><dt>Labels used</dt><dd>${esc(a.label_column || "–")}${a.n_author_labels ? ` · ${a.n_author_labels} author labels mapped to ${t.classes.length} classes` : ""}</dd>
  ${mc ? `<dt>Marker check</dt><dd>${mc.value != null ? `<b>${esc(typeof mc.value === "number" ? (mc.value <= 1 ? Math.round(mc.value * 100) + "%" : mc.value) : mc.value)}</b> ` : ""}${esc(mc.text || mc.metric || "")}</dd>` : ""}
  ${a.notes ? `<dt>Notes</dt><dd>${esc(a.notes)}</dd>` : ""}</dl>
  ${rows.length ? `<details><summary class="sub" style="cursor:pointer">The authors' labels and the class each was given (${rows.length})</summary><table><thead><tr><th>Authors' label</th><th>Class</th><th class="num">Cells</th></tr></thead><tbody>${rows.map(([l, c, n]) => `<tr><td>${esc(l)}</td><td>${glyph(c, 13)} ${esc(c)}</td><td class="num">${(+n).toLocaleString()}</td></tr>`).join("")}</tbody></table></details>` : ""}</div>
  <div><h3 style="margin-top:0">Markers of each class</h3>${dotplot(id)}</div></div></section>`;
}
// human claims tested in an animal dataset (and the reverse): context, outside the rating
function speciesSection(id) {
  const l = (GRPD.species_tests || []).filter(e => e.d === id); if (!l.length) return "";
  const inf = l.filter(e => e.o !== "not_testable"), n = {}; inf.forEach(e => n[e.o] = (n[e.o] || 0) + 1);
  const sp = spOfD(DS[id] || {}), other = sp === "mouse" ? "human" : "mouse";
  return `<section class="card"><h2>${other === "human" ? "Human" : "Mouse"} claims tested here, as context</h2><p class="sub">${l.length} claims made in ${other} studies were tested on this dataset's counterpart comparison; ${inf.length} could be tested. These tests are shown beside each claim and do not count in its rating.</p>
  ${outLegend(["reproduced", "direction_only", "not_reproduced", "contradicted"])}${stacked([{label: `${inf.length} informative tests`, segs: ["reproduced", "direction_only", "not_reproduced", "contradicted"].map(k => ({n: n[k] || 0, color: OUT[k][1], label: OUT[k][0]}))}], {width: 480, labelW: 130})}
  <details><summary class="sub" style="cursor:pointer">The tests (${inf.length})</summary><table><thead><tr><th>Claim</th><th>Outcome</th><th>Compared</th><th>z</th><th>Statement</th></tr></thead><tbody>${inf.sort((a, b) => OUTK.indexOf(a.o) - OUTK.indexOf(b.o)).map(e => `<tr data-href="#claim/${enc(e.c)}"><td class="sub">${esc(e.c)}</td><td>${badge(e.o)}</td><td class="sub">${esc(e.con || "")}</td><td class="num">${f2(e.z)}</td><td>${esc(C[e.c]?.statement || "")}</td></tr>`).join("")}</tbody></table></details></section>`;
}
// why a test could not run, in plain words
const noteText = n => String(n || "").replace(/^contrast 'within' with template '([^']+)' handled in a later pass$/, (m, t) => `no donor-level test for a within-sample claim of this design (${t.replace(/_/g, " ")})`)
  .replace(/^template '([^']+)' handled in a later pass$/, (m, t) => t === "not_testable" ? "judged not testable in expression data when the claim was extracted" : `no donor-level test for this kind of claim (${t.replace(/_/g, " ")})`);

