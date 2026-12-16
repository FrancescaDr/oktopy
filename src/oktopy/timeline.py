"""Study timeline and blind spots (oktopy 0.10.0): what each study added to the field, in publication order, and what
data the field still lacks.

Order. Papers are ordered by publication date: a curated table (``--dates`` or ``inventory/publication_dates.tsv``:
paper_id, published as YYYY, YYYY-MM or YYYY-MM-DD), else a ``published`` column of ``inventory/papers.tsv`` or of the
store's source table, else the year. Ties are listed by paper id, but two papers whose dates agree at the precision
both have (same day; or same year when one has the year only) are **concurrent**: neither repeats the other.

Tracks. Human claims and each other species are kept apart: every step below runs within one species (a claim naming
two species is in both tracks). Mouse tracks come after human.

New or repeat. Claims are taken in publication order. A claim is **equivalent** to an earlier one when
  1. claims/claim_equivalence.tsv says so (claim_id, equivalent_to, optional relation = equivalent | contradicts |
     distinct; ``distinct`` keeps two claims apart whatever the rules below say);
  2. the store relates them as the same finding (claim_relation ``agrees_with``);
  3. both are members of the same consensus statement with the same stance (synthesis_member) and the same claim
     direction (up, down, exists or none) (``[timeline] statement_rule = false`` turns this rule off when the
     statements are broad themes); or
  4. same feature and same direction: same claim family (composition and state enrichment are "abundance", DE of a
     gene or pathway is "expression", other types stand alone), overlapping cell classes, and the same genes (one gene
     list inside the other, or Jaccard >= ``gene_jaccard``, default 0.5) - for an abundance claim about a whole cell
     class the classes are the feature; claims naming no genes match on their subject text.
A claim equivalent to a claim of a strictly earlier paper is a **repeat** (it joins that finding); equivalent only to
a concurrent paper's claim it is **co-discovered** (new for both papers); otherwise it is **new**. The claims of one
paper that are equivalent to each other form one finding. A claim **contradicts** an earlier one with the same feature
and the opposite direction (up/down), or the opposite stance in the same consensus statement.

Outcomes (from the claim's rating, which this step never changes): holds = Supported, Likely supported, Partly
supported (and "Supported (no effect)"); not holding = Likely not, Contradicted, No effect; unsettled = Inconclusive;
untested. A repeat **confirms** when the repeat itself holds.

Contribution score of a study = sum over the findings it introduced (new or co-discovered) of verdict weight x
certainty weight of its best claim in that finding. Weights (``[timeline] verdict_weights`` / ``certainty_weights``):
Supported 1, Likely supported 0.75, Partly supported 0.5, any other verdict 0; certainty High 1, Moderate 0.75, Low 0.5,
Very low 0.25. So a study scores for findings that were new and that the data bear out, more when the certainty is
higher; repeats and findings that do not hold add nothing.

Saturation: per study, the share of its claims that are new findings that hold, with a least-squares line over the
publication date (percentage points per year).

Blind spots (from the harmonised donor tables ``<dataset>_donors.tsv``): a coverage matrix of cell class x
species/model x modality x region, each cell the donors with >= ``min_cells`` (10) cells of the class, cases and
controls apart (cases are the disease values a contrast of config/contrasts.toml compares with controls); sex, stage
and ancestry per species/model; the claims untested for lack of data (untested categories ``data`` and ``modality``,
oktopy.untested); and a ranked list of datasets the field does not have, each with what it would add, from counts only
(claims made testable; thin coverage cells with < ``thin_donors`` (10) cases or controls; missing sex or stage).

Outputs (``oktopy timeline [--out DIR]``, default results/timeline/): studies.tsv, claims.tsv, coverage.tsv,
demographics.tsv, untested_data.tsv, wanted.tsv, timeline.json (the page's data) and timeline_public.json (without
private papers' claims and private datasets).

The atlas reads timeline.json (timeline_public.json with --public) from results/timeline/, or from the folder in
$OKTOPY_TIMELINE_DIR (for a check build that must not write into the project's results).
"""
import argparse
import json
import os
import re
import sqlite3
import sys
import tomllib
from pathlib import Path

import numpy as np
import pandas as pd

from oktopy import config as cfg

S = cfg.CONFIG.get("timeline", {})
VERDICT_W = {"Supported": 1.0, "Supported (no effect)": 1.0, "Likely supported": 0.75, "Partly supported": 0.5,
             **S.get("verdict_weights", {})}
CERT_W = {"High": 1.0, "Moderate": 0.75, "Low": 0.5, "Very low": 0.25, **S.get("certainty_weights", {})}
GENE_JACCARD = float(S.get("gene_jaccard", 0.5))
MIN_CELLS = int(S.get("min_cells", 10))
THIN = int(S.get("thin_donors", 10))
TOP_WANTED = int(S.get("top_wanted", 15))
STATEMENT_RULE = bool(S.get("statement_rule", True))  # rule 3 below; false when statements are broad themes

FAMILY = {"composition": "abundance", "state_enrichment": "abundance", "de_gene": "expression",
          "de_pathway": "expression"}
SIGN = {"up": "+", "enriched": "+", "associated_pos": "+", "increased": "+", "higher": "+",
        "down": "-", "depleted": "-", "associated_neg": "-", "decreased": "-", "lower": "-", "exists": "exists"}
SAME_REL = {"agrees_with", "replicates", "same_as", "equivalent"}
CONTRA_REL = {"contradicts", "disagrees_with", "conflicts_with"}
NOT_CELLS = {"", "all", "unknown", "na", "none"}
SP_NAME = {"human": "Human", "mouse": "Mouse", "rat": "Rat", "macaque": "Macaque"}
COLUMNS_CLAIMS = ["claim_id", "track", "paper", "published", "status", "finding", "repeat_of", "co_with",
                  "contradicts", "verdict", "certainty", "outcome", "weight"]


def outcome(v):
    v = str(v or "Untested")
    if v.startswith("Supported") or v.startswith("Likely supported") or v.startswith("Partly"):
        return "holds"
    if v.startswith("Likely not") or v.startswith("Contradicted") or v.startswith("No effect"):
        return "not_holding"
    if v.startswith("Inconclusive"):
        return "unsettled"
    return "untested"


def weight(verdict, certainty):
    return VERDICT_W.get(str(verdict or ""), 0.0) * CERT_W.get(str(certainty or ""), 0.0)


# ------------------------------------------------------------------ dates
def parse_date(s):
    """'2020', '2020-07' or '2020-07-08' (also 2020/7/8) -> (year, month, day) with 0 for a missing part."""
    m = re.match(r"\s*(\d{4})(?:[-/](\d{1,2}))?(?:[-/](\d{1,2}))?", str(s or ""))
    if not m:
        return None
    return tuple(int(x) if x else 0 for x in m.groups())


def fmt_date(d):
    return "-".join(f"{x:02d}" if i else str(x) for i, x in enumerate(d) if x) if d else ""


def cmp_dates(a, b):
    """-1 / 0 / 1 comparing at the precision both dates have (0: concurrent)."""
    for x, y in zip(a, b):
        if not x or not y:
            return 0
        if x != y:
            return -1 if x < y else 1
    return 0


def paper_dates(src, dates_file=None):
    """paper -> ((y, m, d), source text)."""
    out = {}
    for r in src.itertuples():
        y = pd.to_numeric(getattr(r, "year", None), errors="coerce")
        if not pd.isna(y):
            out[r.paper_id] = ((int(y), 0, 0), "year in the store")
        for col in ("published", "pub_date", "publication_date"):
            d = parse_date(getattr(r, col, None)) if col in src else None
            if d:
                out[r.paper_id] = (d, f"store source.{col}")
                break
    inv = cfg.REPO / "inventory" / "papers.tsv"
    if inv.exists():
        t = pd.read_csv(inv, sep="\t", dtype=str)
        col = next((c for c in ("published", "pub_date", "publication_date") if c in t), None)
        if col:
            for p, v in zip(t.paper_id, t[col]):
                if parse_date(v):
                    out[p] = (parse_date(v), f"inventory/papers.tsv {col}")
    for f in (cfg.REPO / "inventory" / "publication_dates.tsv", Path(dates_file) if dates_file else None):
        if f is not None and f.exists():
            t = pd.read_csv(f, sep="\t", dtype=str).fillna("")
            for r in t.itertuples():
                if parse_date(r.published):
                    out[r.paper_id] = (parse_date(r.published), getattr(r, "date_source", "") or f.name)
    return out


# ------------------------------------------------------------------ store
def _tables(con):
    return {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def load(db, public=False):
    con = sqlite3.connect(db)
    have = _tables(con)
    claims = pd.read_sql("SELECT * FROM claim", con)
    src = pd.read_sql("SELECT * FROM source", con)
    rel = pd.read_sql("SELECT claim_a, relation, claim_b FROM claim_relation", con) if "claim_relation" in have \
        else pd.DataFrame(columns=["claim_a", "relation", "claim_b"])
    if "synthesis_member" in have:
        mem = pd.read_sql("SELECT statement_id, claim_id, stance FROM synthesis_member", con)
    else:  # consensus statements of a store without the synthesis layer
        mem = rel[rel.relation.str.startswith("supports") | rel.relation.str.startswith("contradicts")]
        mem = mem[mem.claim_b.isin(pd.read_sql("SELECT statement_id FROM consensus_statement", con).statement_id)] \
            if "consensus_statement" in have else mem.iloc[:0]
        mem = pd.DataFrame({"statement_id": mem.claim_b, "claim_id": mem.claim_a,
                            "stance": np.where(mem.relation.str.startswith("supports"), "supporting", "opposing")})
    ds = pd.read_sql("SELECT * FROM dataset", con)
    tests = pd.read_sql("SELECT * FROM claim_dataset", con) if "claim_dataset" in have else pd.DataFrame()
    unt = pd.read_sql("SELECT * FROM claim_untested", con) if "claim_untested" in have else None
    con.close()
    if "origin" in claims:
        claims = claims[claims.origin.fillna("published").ne("finding")]
    if public:
        claims = claims[~claims.paper.isin(cfg.PRIVATE_PAPERS)]
        ds = ds[ds.dataset.map(cfg.is_public)]
        if len(tests):
            tests = tests[tests.dataset.map(cfg.is_public)]
    return dict(claims=claims.reset_index(drop=True), src=src, rel=rel, mem=mem, ds=ds, tests=tests, untested=unt)


def equivalence_file(path=None):
    """claims/claim_equivalence.tsv: {(a, b): relation} both ways."""
    f = Path(path) if path else cfg.REPO / "claims" / "claim_equivalence.tsv"
    out = {}
    if f.exists():
        t = pd.read_csv(f, sep="\t", dtype=str).fillna("")
        for r in t.itertuples():
            rel = (getattr(r, "relation", "") or "equivalent").strip().lower()
            out[(r.claim_id, r.equivalent_to)] = out[(r.equivalent_to, r.claim_id)] = rel
    return out


# ------------------------------------------------------------------ claim features and matching
def _set(s, upper=False):
    return frozenset(x.strip().upper() if upper else x.strip() for x in str(s or "").replace(",", ";").split(";")
                     if x.strip() and x.strip().lower() not in NOT_CELLS and str(s) != "nan")


def species_of(c):
    sp = sorted(_set(str(c.get("organisms") or "").lower()))
    return sp or ["human"]


def features(c):
    ct = str(c.get("claim_type") or "other")
    return dict(fam=FAMILY.get(ct, ct), cells=_set(c.get("cell_types")), genes=_set(c.get("genes"), upper=True),
                subj=re.sub(r"[^a-z0-9]+", " ", str(c.get("subject") or "").lower()).strip(),
                kind=str(c.get("subject_kind") or ""), sign=SIGN.get(str(c.get("direction") or "").lower()))


def same_feature(a, b):
    if a["fam"] != b["fam"] or not (a["cells"] & b["cells"]):
        return False
    if a["fam"] == "abundance" and a["kind"] == "cell_type" and b["kind"] == "cell_type":
        return a["cells"] == b["cells"]
    if a["genes"] and b["genes"]:
        inter = len(a["genes"] & b["genes"])
        return inter > 0 and (a["genes"] <= b["genes"] or b["genes"] <= a["genes"]
                              or inter / len(a["genes"] | b["genes"]) >= GENE_JACCARD)
    if not a["genes"] and not b["genes"]:
        return bool(a["subj"]) and a["subj"] == b["subj"]
    return False


def relate(a, b, ctx):
    """'same', 'contra' or None for claims a (later or concurrent) and b (earlier)."""
    cur = ctx["curated"].get((a["claim_id"], b["claim_id"]))
    if cur == "distinct":
        return None
    if cur == "contradicts":
        return "contra"
    if cur:
        return "same"
    pair = (a["claim_id"], b["claim_id"])
    if pair in ctx["rel_same"]:
        return "same"
    if pair in ctx["rel_contra"]:
        return "contra"
    sa, sb = ctx["stance"].get(a["claim_id"], {}), ctx["stance"].get(b["claim_id"], {})
    shared = set(sa) & set(sb)
    if STATEMENT_RULE:
        if a["f"]["sign"] == b["f"]["sign"] and any(sa[s] == sb[s] for s in shared):
            return "same"
        if any(sa[s] != sb[s] for s in shared):
            return "contra"
    fa, fb = a["f"], b["f"]
    if fa["sign"] and fb["sign"] and same_feature(fa, fb):
        if fa["sign"] == fb["sign"]:
            return "same"
        if {fa["sign"], fb["sign"]} == {"+", "-"}:
            return "contra"
    return None


def context(data, curated):
    rel = data["rel"]
    same = {(r.claim_a, r.claim_b) for r in rel.itertuples() if r.relation in SAME_REL}
    contra = {(r.claim_a, r.claim_b) for r in rel.itertuples() if r.relation in CONTRA_REL}
    stance = {}
    for r in data["mem"].itertuples():
        st = "against" if re.match(r"oppos|contra|against", str(r.stance or ""), re.I) else "for"
        stance.setdefault(r.claim_id, {})[r.statement_id] = st
    return dict(curated=curated, rel_same=same | {(b, a) for a, b in same},
                rel_contra=contra | {(b, a) for a, b in contra}, stance=stance)


def novelty(claims, dates, ctx):
    """One track's claims (dicts with claim_id, paper, f, verdict, certainty) -> rows per claim, in date order."""
    order = sorted({c["paper"] for c in claims}, key=lambda p: (dates[p], p))
    by_paper = {p: sorted([c for c in claims if c["paper"] == p], key=lambda c: c["claim_id"]) for p in order}
    done, rows, finding_of, n_find = [], [], {}, 0
    for p in order:
        for c in by_paper[p]:
            earlier, concurrent, own, contra = [], [], [], []
            for e in done:
                r = relate(c, e, ctx)
                if r is None:
                    continue
                when = 0 if e["paper"] == p else cmp_dates(dates[e["paper"]], dates[p])
                if r == "same":
                    (own if e["paper"] == p else earlier if when < 0 else concurrent).append(e)
                elif when < 0:
                    contra.append(e)
            if earlier:
                status, fid = "repeat", finding_of[earlier[0]["claim_id"]]
            elif concurrent:
                status, fid = "co_discovered", finding_of[concurrent[0]["claim_id"]]
            elif own:
                status, fid = "new", finding_of[own[0]["claim_id"]]
            else:
                n_find += 1
                status, fid = "new", f"F{n_find:03d}"
            finding_of[c["claim_id"]] = fid
            done.append(c)
            rows.append(dict(claim_id=c["claim_id"], paper=p, published=fmt_date(dates[p]), status=status,
                             finding=fid, repeat_of=";".join(sorted({e["claim_id"] for e in earlier})),
                             co_with=";".join(sorted({e["claim_id"] for e in concurrent})),
                             contradicts=";".join(sorted({e["claim_id"] for e in contra})),
                             verdict=c["verdict"] or "Untested", certainty=c["certainty"] or "",
                             outcome=outcome(c["verdict"]), weight=round(weight(c["verdict"], c["certainty"]), 4)))
    return pd.DataFrame(rows), order


def study_table(cl, order, dates, labels):
    """Per study, in time order: counts, contribution and the cumulative curves."""
    out_of = cl.set_index("claim_id").outcome.to_dict()
    rows, seen, seen_robust = [], set(), set()
    for p in order:
        s = cl[cl.paper.eq(p)]
        novel = s[s.status.ne("repeat")]
        repeat = s[s.status.eq("repeat")]
        new_f = dict(tuple(novel.groupby("finding")))
        robust_f = {f for f, g in new_f.items() if g.outcome.eq("holds").any()}
        contra = s[s.contradicts.ne("")]
        overturned = sum(1 for r in contra.itertuples() if r.outcome == "holds"
                         and all(out_of.get(e) != "holds" for e in r.contradicts.split(";")))
        first = {f for f in new_f if f not in seen}
        seen |= first
        seen_robust |= robust_f & first
        rows.append(dict(
            paper=p, label=labels.get(p, p), published=fmt_date(dates[p]), n_claims=len(s), novel=len(novel),
            novel_holds=int(novel.outcome.eq("holds").sum()), novel_not_holding=int(novel.outcome.eq("not_holding").sum()),
            novel_unsettled=int(novel.outcome.eq("unsettled").sum()), novel_untested=int(novel.outcome.eq("untested").sum()),
            co_discovered=int(s.status.eq("co_discovered").sum()), repeats=len(repeat),
            repeats_confirmed=int(repeat.outcome.eq("holds").sum()), contradictions=len(contra),
            contradictions_holding=int(contra.outcome.eq("holds").sum()), overturned=overturned,
            new_findings=len(new_f), new_robust_findings=len(robust_f),
            contribution=round(sum(g.weight.max() for g in new_f.values()), 3),
            share_new_robust=round(len(robust_f) / len(s), 4) if len(s) else 0.0,
            cum_findings=len(seen), cum_robust=len(seen_robust)))
    return pd.DataFrame(rows)


def decimal_year(d):
    y, m, dd = d
    return y + ((m or 6.5) - 1) / 12 + ((dd or 15) - 1) / 365


def trend(st, dates):
    """Least-squares slope of share_new_robust on the date, in percentage points per year, and a sentence."""
    if len(st) < 3:
        return {"slope": None, "intercept": None, "text": "Too few studies for a trend."}
    x = np.array([decimal_year(dates[p]) for p in st.paper])
    y = st.share_new_robust.to_numpy() * 100
    if np.ptp(x) == 0:
        return {"slope": None, "intercept": None, "text": "All studies share one date: no trend."}
    b, a = np.polyfit(x, y, 1)
    word = "rising" if b > 2 else "falling" if b < -2 else "flat"
    text = (f"The share of claims that are new and hold is {word}: {b:+.1f} percentage points per year over "
            f"{len(st)} studies ({int(x.min())}-{int(x.max())}).")
    if word == "falling":
        text += " Recent studies mostly repeat or add findings that do not hold: the field may be saturating."
    elif word == "rising":
        text += " Recent studies still add robust findings: the field is not saturated."
    return {"slope": round(float(b), 3), "intercept": round(float(a), 3), "text": text}


# ------------------------------------------------------------------ blind spots
def _inventory():
    f = cfg.REPO / "inventory" / "datasets.tsv"
    if not f.exists():
        return {}
    t = pd.read_csv(f, sep="\t", dtype=str).fillna("")
    key = "cohort" if "cohort" in t else "dataset" if "dataset" in t else t.columns[0]
    return {r[key]: r for r in t.to_dict("records")}


def species_of_ds(org):
    o = str(org or "").lower()
    return "mouse" if re.search(r"mus musculus|mouse", o) else "rat" if re.search(r"rattus|\brat\b", o) else \
        "macaque" if "macac" in o else "human"


def modality_of(text):
    t = str(text or "").lower()
    if re.search(r"xenium|cosmx|visium|merfish|spatial|slide-seq|stereo", t):
        return "spatial"
    if "atac" in t or "multiome" in t:
        return "multiome/ATAC"
    if "snrna" in t or "single-nucle" in t or "sn-rna" in t:
        return "snRNA"
    if re.search(r"scrna|sci-rna|single-cell|10x|drop-?seq|smart-?seq", t):
        return "scRNA"
    return t.split("(")[0].strip() or "unknown"


def disease_sides():
    """(case values, control values) from config/contrasts.toml: disease values compared with controls."""
    f = cfg.REPO / "config" / "contrasts.toml"
    case, ctrl = set(), {"control"}
    if f.exists():
        t = tomllib.loads(f.read_text())
        zero = t.get("stage", {}).get("zero_group")
        if zero:
            ctrl.add(zero)
        for c in t.get("contrasts", {}).values():
            ref = (c.get("ref") or {}).get("disease")
            ref = [ref] if isinstance(ref, str) else ref or []
            if set(ref) & ctrl:
                v = (c.get("case") or {}).get("disease")
                case |= {v} if isinstance(v, str) else set(v or [])
    return case, ctrl


def group_order(g):
    s = g.lower()
    return (0 if s.startswith("human") else 2 if re.match(r"mouse|rat|mus", s) else 1, s)


def coverage(ds, classes=None):
    """Donor counts per species/model x modality x region x cell class (cases and controls apart), and
    demographics per species/model."""
    inv = _inventory()
    case_v, ctrl_v = disease_sides()
    rows, demo, ds_group = [], [], {}
    for d in ds.itertuples():
        f = cfg.HARMONISED / f"{d.dataset}_donors.tsv"
        if not f.exists():
            continue
        t = pd.read_csv(f, sep="\t")
        iv = inv.get(d.dataset, {})
        sp = species_of_ds(d.organism)
        group = iv.get("model") or f"{sp}: model not in inventory"
        ds_group[d.dataset] = group
        mod = modality_of(getattr(d, "modality", "") or iv.get("modality", ""))
        dis = t.disease.astype(str)
        side = np.where(dis.isin(ctrl_v), "control", np.where(dis.isin(case_v) if case_v else ~dis.isin({"other"}),
                                                              "case", "other"))
        t = t.assign(side=side)
        meta = {"dataset", "donor", "region", "disease", "disease_raw", "sex", "age", "pmi", "stage", "side"}
        cls = [c for c in t.columns if c not in meta and c != "Unknown"]
        for (region, sd), g in t.groupby(["region", "side"]):
            if sd == "other":
                continue
            for c in cls:
                n = int((pd.to_numeric(g[c], errors="coerce").fillna(0) >= MIN_CELLS).sum())
                rows.append(dict(group=group, species=sp, modality=mod, region=str(region), cell_class=c,
                                 dataset=d.dataset, side=sd, donors=n))
        sex = t.sex.astype(str).str.lower() if "sex" in t else pd.Series(["unknown"] * len(t))
        stage = pd.to_numeric(t["stage"], errors="coerce") if "stage" in t else pd.Series(dtype=float)
        anc = str(getattr(d, "ancestry_summary", "") or "")
        # donors whose diagnosis is in neither side of the comparison (another disease in the same study) are not
        # covered by it: they are counted so that donors = cases + controls + not_covered, never dropped in silence
        demo.append(dict(group=group, species=sp, dataset=d.dataset, donors=len(t),
                         cases=int((side == "case").sum()), controls=int((side == "control").sum()),
                         not_covered=int((side == "other").sum()),
                         female=int(sex.eq("female").sum()), male=int(sex.eq("male").sum()),
                         sex_unknown=int((~sex.isin(["female", "male"])).sum()),
                         with_stage=int(stage.notna().sum()),
                         ancestry=bool(anc) and not re.search(r"not.?reported|unknown|^nan$", anc, re.I)))
    cov = pd.DataFrame(rows, columns=["group", "species", "modality", "region", "cell_class", "dataset", "side",
                                      "donors"])
    agg = (cov.groupby(["group", "species", "modality", "region", "cell_class", "side"])
           .agg(donors=("donors", "sum"), datasets=("donors", lambda v: int((v > 0).sum()))).reset_index())
    wide = agg.pivot_table(index=["group", "species", "modality", "region", "cell_class"], columns="side",
                           values=["donors", "datasets"], aggfunc="sum", fill_value=0)
    wide.columns = [f"{a}_{b}" for a, b in wide.columns]
    wide = wide.reset_index()
    for k in ("donors_case", "donors_control", "datasets_case", "datasets_control"):
        if k not in wide:
            wide[k] = 0
    wide["datasets"] = wide[["datasets_case", "datasets_control"]].max(axis=1)
    out = wide[["group", "species", "modality", "region", "cell_class", "donors_case", "donors_control",
                "datasets"]].rename(columns={"donors_case": "cases", "donors_control": "controls"})
    rank = {c: i for i, c in enumerate(classes or [])}
    out = out.assign(_g=out.group.map(group_order), _c=out.cell_class.map(lambda c: (rank.get(c, 999), c)))
    out = out.sort_values(["_g", "modality", "region", "_c"]).drop(columns=["_g", "_c"])
    dm = pd.DataFrame(demo)
    if len(dm):
        dm = dm.groupby(["group", "species"]).agg(
            datasets=("dataset", "count"), donors=("donors", "sum"), cases=("cases", "sum"),
            controls=("controls", "sum"), not_covered=("not_covered", "sum"), female=("female", "sum"), male=("male", "sum"),
            sex_unknown=("sex_unknown", "sum"), with_stage=("with_stage", "sum"),
            ancestry_datasets=("ancestry", "sum")).reset_index()
        dm = dm.sort_values("group", key=lambda s: s.map(group_order))
    return out.reset_index(drop=True), dm, ds_group


def untested_table(data):
    """claim_untested rows (store table, else computed with oktopy.untested from the store)."""
    u = data["untested"]
    if u is not None and len(u):
        return u
    from oktopy import untested
    c = data["claims"]
    rating = c[["claim_id", "verdict"] + (["reasons"] if "reasons" in c else [])].copy()
    rating["verdict"] = rating.verdict.fillna("Untested")
    tests = data["tests"] if len(data["tests"]) else pd.DataFrame(columns=["claim_id", "dataset", "outcome", "note"])
    return untested.classify(rating, c, tests)


def claim_groups(tests, ds_group):
    """claim -> species/model groups of the datasets where it was tested (both sides of its comparison had units)."""
    out = {}
    if not len(tests):
        return out
    nc = pd.to_numeric(tests.get("n_case"), errors="coerce").fillna(0)
    nr = pd.to_numeric(tests.get("n_ref"), errors="coerce").fillna(0)
    ok = (nc > 0) & (nr > 0)
    for c, d in zip(tests.claim_id[ok], tests.dataset[ok]):
        if d in ds_group:
            out.setdefault(c, set()).add(ds_group[d])
    return out


def wanted(cl, claims, cov, demo, unt, contrast_labels, groups_of=None):
    """Ranked datasets the field does not have: (kind, group, need) -> claims it would serve, and a sentence."""
    groups_of = groups_of or {}
    items = {}
    cidx = claims.drop_duplicates("claim_id").set_index("claim_id")

    def add(key, text, cids):
        it = items.setdefault(key, {"kind": key[0], "group": key[1], "need": key[2], "text": text, "claims": set()})
        it["claims"] |= set(cids)

    con = lambda c: contrast_labels.get(c, str(c).replace("_", " "))  # noqa: E731
    ud = unt[unt.category.isin(["data", "modality"])] if len(unt) else unt
    for r in ud.itertuples():
        if r.claim_id not in cidx.index:
            continue
        c = cidx.loc[r.claim_id]
        sp = SP_NAME.get(species_of(c)[0], species_of(c)[0])
        reg = str(c.get("regions") or c.get("region_asserted") or "").replace(";", ", ") or "the claimed tissue"
        cells = ", ".join(sorted(_set(c.get("cell_types")))) or "all cells"
        code = r.code
        if code == "data.no_comparison":
            cmpx = con(c.get('contrast')) if str(c.get('contrast') or "not_available") not in ("not_available", "nan", "") \
                else str(c.get("comparison_text") or c.get("comparison_raw") or "the claim's comparison")
            k = ("comparison", sp, cmpx)
            t = f"A {sp.lower()} dataset that compares {cmpx}"
        elif code == "data.too_few":
            k = ("more donors", sp, f"{cells} | {con(c.get('contrast'))}")
            t = f"More {sp.lower()} donors with enough {cells} for {con(c.get('contrast'))}"
        elif code == "data.species":
            k = ("species", sp, con(c.get('contrast')))
            t = f"A {sp.lower()} dataset with {con(c.get('contrast'))} (only other species have it now)"
        elif code == "data.region":
            k = ("region", sp, reg)
            t = f"A {sp.lower()} dataset of {reg}"
        elif code == "data.model":
            k = ("model", sp, con(c.get('contrast')))
            t = f"A dataset of the model or treatment in {con(c.get('contrast'))}"
        elif str(code).startswith("modality."):
            m = {"modality.atac": "chromatin (snATAC or multiome)", "modality.spatial": "spatial transcriptomics",
                 "modality.protein": "protein, histology or imaging", "modality.genetics": "genotypes or GWAS/eQTL",
                 "modality.bulk": "bulk RNA or another cohort"}.get(code, code.split(".", 1)[1])
            k = ("modality", sp, m)
            t = f"{m[0].upper() + m[1:]} data of {sp.lower()} {reg}"
        else:
            continue
        add(k, t, [r.claim_id])
    # thin coverage cells: the classes the claims name, with few cases or controls in their species/model
    if len(cov):
        tot = cov.groupby(["group", "species", "cell_class"]).agg(cases=("cases", "sum"), controls=("controls", "sum"),
                                                                    datasets=("datasets", "sum")).reset_index()
        weak = cl[cl.outcome.eq("unsettled")]
        too_few = set(unt[unt.code.eq("data.too_few")].claim_id) if len(unt) else set()
        weak = pd.concat([weak, cl[cl.claim_id.isin(too_few)]]).drop_duplicates("claim_id")
        for r in tot.itertuples():
            if min(r.cases, r.controls) >= THIN:
                continue
            ids = [x.claim_id for x in weak.itertuples() if x.track == r.species and r.cell_class in x.cells
                   and r.group in groups_of.get(x.claim_id, ())]
            if not ids:
                continue
            add(("thin cell", r.group, r.cell_class),
                f"More {r.group} donors with {r.cell_class} (now {r.cases} cases and {r.controls} controls with "
                f">= {MIN_CELLS} cells)", ids)
    # sex and stage per species/model group: summing the mouse models would hide a model that records neither
    # (the claims are a species', not a model's, so the claim lists stay per species)
    for r in (demo.itertuples() if len(demo) else []):
        gname = r.group or SP_NAME.get(r.species, r.species)
        known = r.female + r.male
        sexc = [x.claim_id for x in cl.itertuples() if x.track == r.species and
                re.search(r"\bsex\b|female|\bmale\b|women|\bmen\b", x.text, re.I)]
        if r.donors and (r.sex_unknown / r.donors > 0.5 or (known and min(r.female, r.male) / known < 0.3)) and sexc:
            add(("sex", gname, "sex recorded, both sexes"),
                f"{gname} donors of both sexes with sex recorded (now {r.female} female, {r.male} male, "
                f"{r.sex_unknown} unknown)", sexc)
        stagec = [x.claim_id for x in cl.itertuples() if x.track == r.species and
                  re.search(r"\bstage|severity|progress|early|advanced|\blate\b|time course|over time", x.text, re.I)]
        if r.with_stage == 0 and stagec:
            add(("stage", gname, "stage or severity per donor"),
                f"{gname} donors with disease stage or severity recorded (none of {r.donors} has it now)", stagec)
    rows = []
    for it in items.values():
        n = len(it["claims"])
        what = ("would make {n} untested claim{s} testable" if it["kind"] in
                ("comparison", "more donors", "species", "region", "model", "modality")
                else "would firm up {n} claim{s} now inconclusive or untested for lack of donors" if it["kind"] == "thin cell"
                else "would let {n} claim{s} about {k} be checked")
        rows.append(dict(kind=it["kind"], group=it["group"], need=it["need"], n_claims=n,
                         claims=";".join(sorted(it["claims"])),
                         text=f"{it['text']}: " + what.format(n=n, s="" if n == 1 else "s", k=it["kind"]) + "."))
    w = pd.DataFrame(rows, columns=["kind", "group", "need", "n_claims", "claims", "text"])
    w = w.sort_values(["n_claims", "kind", "group", "need"], ascending=[False, True, True, True]).reset_index(drop=True)
    w.insert(0, "rank", range(1, len(w) + 1))
    return w


# ------------------------------------------------------------------ build
def contrast_labels(db):
    try:
        con = sqlite3.connect(db)
        v = pd.read_sql("SELECT * FROM vocab_contrasts", con)
        con.close()
    except Exception:
        return {}
    code = next((c for c in ("code", "contrast", "id") if c in v), None)
    lab = next((c for c in ("label", "name") if c in v), None)
    return dict(zip(v[code], v[lab])) if code and lab else {}


def harmonise_classes():
    f = cfg.REPO / "config" / "harmonise.toml"
    return list(tomllib.loads(f.read_text()).get("cell_classes", [])) if f.exists() else []


def build(db, public=False, dates_file=None, equivalence=None):
    data = load(db, public)
    claims, src = data["claims"], data["src"]
    if not len(claims):
        return None
    dates = paper_dates(src, dates_file)
    for p in claims.paper.unique():
        dates.setdefault(p, ((9999, 0, 0), "no date"))
    labels = {r.paper_id: f"{r.first_author} {r.year}" if getattr(r, "first_author", "") else r.paper_id
              for r in src.itertuples()}
    ctx = context(data, equivalence_file(equivalence))
    recs = claims.to_dict("records")
    per_track = {}
    for c in recs:
        c["f"] = features(c)
        for sp in species_of(c):
            per_track.setdefault(sp, []).append(c)
    tracks, claim_rows, study_rows = [], [], []
    for sp in sorted(per_track, key=lambda s: (s != "human", s)):
        cl, order = novelty(per_track[sp], {p: d for p, (d, _) in dates.items()}, ctx)
        cl.insert(1, "track", sp)
        st = study_table(cl, order, {p: d for p, (d, _) in dates.items()}, labels)
        st.insert(0, "track", sp)
        tr = trend(st, {p: d for p, (d, _) in dates.items()})
        claim_rows.append(cl)
        study_rows.append(st)
        tracks.append(dict(track=sp, label=SP_NAME.get(sp, sp), n_claims=len(cl), findings=int(cl.finding.nunique()),
                           robust=int(st.new_robust_findings.sum()) if len(st) else 0, trend=tr,
                           studies=st.drop(columns="track").to_dict("records")))
    cl = pd.concat(claim_rows, ignore_index=True)[COLUMNS_CLAIMS]
    st = pd.concat(study_rows, ignore_index=True)
    # blind spots
    classes = [c for c in harmonise_classes() if c != "Unknown"]
    cov, demo, ds_group = coverage(data["ds"], classes)
    unt = untested_table(data)
    unt = unt[unt.claim_id.isin(set(claims.claim_id))] if len(unt) else unt
    ext = cl.merge(claims[["claim_id", "cell_types", "statement"]], on="claim_id", how="left")
    ext["cells"] = ext.cell_types.map(lambda s: set(_set(s)))
    ext["text"] = ext.statement.fillna("")
    cons = contrast_labels(db)
    w = wanted(ext, claims, cov, demo, unt, cons, claim_groups(data["tests"], ds_group))
    ud = unt[unt.category.isin(["data", "modality"])] if len(unt) else pd.DataFrame(columns=["category", "code"])
    from oktopy import untested as un
    ucounts = (ud.groupby(["category", "code"]).size().reset_index(name="n").sort_values("n", ascending=False)
               if len(ud) else pd.DataFrame(columns=["category", "code", "n"]))
    ucounts["label"] = ucounts.code.map(lambda c: un.CODES.get(c, (c, ""))[0])
    ucounts["fix"] = ucounts.code.map(lambda c: un.CODES.get(c, ("", c))[1])
    sp_of = {c["claim_id"]: species_of(c)[0] for c in recs}
    ud_rows = ud.assign(track=ud.claim_id.map(sp_of))[["claim_id", "track", "category", "code"]] if len(ud) else \
        pd.DataFrame(columns=["claim_id", "track", "category", "code"])
    page = dict(
        weights={"verdict": VERDICT_W, "certainty": CERT_W}, settings={"min_cells": MIN_CELLS, "thin_donors": THIN,
                                                                        "gene_jaccard": GENE_JACCARD},
        dates={p: [fmt_date(d), s] for p, (d, s) in dates.items() if p in set(claims.paper)},
        tracks=tracks,
        claims={r.claim_id + "|" + r.track: [r.status, r.finding, r.repeat_of, r.co_with, r.contradicts]
                for r in cl.itertuples()},
        coverage=cov.to_dict("records"), classes=classes, demographics=demo.to_dict("records") if len(demo) else [],
        untested={"total": int(len(unt)), "data": int(len(ud)), "counts": ucounts.to_dict("records"),
                  "by_track": ud_rows.groupby("track").size().to_dict() if len(ud_rows) else {}},
        wanted=w.head(TOP_WANTED).to_dict("records"), n_wanted=len(w))
    return dict(page=page, claims=cl, studies=st, coverage=cov, demographics=demo, untested=ud_rows, wanted=w)


def _jsonable(o):
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.floating,)):
        return None if np.isnan(o) else float(o)
    if isinstance(o, (np.bool_,)):
        return bool(o)
    if isinstance(o, (set, frozenset)):
        return sorted(o)
    raise TypeError(type(o))


def write(res, out, public=False):
    out.mkdir(parents=True, exist_ok=True)
    name = "timeline_public.json" if public else "timeline.json"
    (out / name).write_text(json.dumps(res["page"], default=_jsonable, separators=(",", ":")))
    if not public:
        for k in ("claims", "studies", "coverage", "demographics", "untested", "wanted"):
            res[k].to_csv(out / f"{k if k != 'untested' else 'untested_data'}.tsv", sep="\t", index=False)


def out_dir():
    d = os.environ.get("OKTOPY_TIMELINE_DIR")
    return Path(d) if d else cfg.RESULTS / "timeline"


def atlas_data(db, public=False):
    """{"timeline": page data} from timeline.json (timeline_public.json for --public) in results/timeline/ or in
    $OKTOPY_TIMELINE_DIR; {} when the step has not run. A public page never falls back to the private file."""
    f = out_dir() / ("timeline_public.json" if public else "timeline.json")
    if not f.exists():
        return {}
    return {"timeline": json.loads(f.read_text())}


def headline(res):
    lines = []
    for t in res["page"]["tracks"]:
        st = pd.DataFrame(t["studies"])
        top = st.sort_values(["contribution", "published"], ascending=[False, True]).head(3)
        lines.append(f"{t['label']}: {len(st)} studies, {t['n_claims']} claims, {t['findings']} distinct findings, "
                     f"{t['robust']} new findings that hold. Most contribution: " +
                     "; ".join(f"{r.label} {r.contribution:.2f} ({r.new_robust_findings} new robust of {r.n_claims})"
                               for r in top.itertuples()) + ". " + t["trend"]["text"])
    w = res["wanted"].head(3)
    if len(w):
        lines.append("Wanted: " + " | ".join(w.text))
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="oktopy timeline", description=__doc__.split("\n\n")[0])
    ap.add_argument("--db", default=str(cfg.STORE_DB), help="claim store (default results/store/claim_store.sqlite)")
    ap.add_argument("--out", default=None, help="output folder (default results/timeline/)")
    ap.add_argument("--dates", default=None, help="TSV paper_id, published[, date_source] (over the inventory)")
    ap.add_argument("--equivalence", default=None, help="TSV claim_id, equivalent_to[, relation] "
                                                         "(default claims/claim_equivalence.tsv)")
    a = ap.parse_args(sys.argv[1:] if argv is None else argv)
    out = Path(a.out) if a.out else cfg.RESULTS / "timeline"
    res = build(a.db, False, a.dates, a.equivalence)
    if res is None:
        print("timeline: the store has no published claims", file=sys.stderr)
        return 1
    write(res, out)
    pub = build(a.db, True, a.dates, a.equivalence)
    if pub is not None:
        write(pub, out, public=True)
    print(headline(res))
    print(f"timeline: wrote {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
