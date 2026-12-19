"""Mouse models against the human disease (`oktopy translation`, 0.10.0): do the human findings that hold replicate
in each animal model, and which model reproduces which feature. Context only: nothing here changes a human rating.

Usage: oktopy translation [--db STORE] [--out DIR] [--findings TSV]

Features (what the human disease shows):
  claim      human claims rated Supported, Likely supported or Partly supported (also "Supported (no effect)")
  statement  human consensus statements (synthesis statements whose members are all human claims) rated supported
             or partly supported; the store's consensus_statement table when there is no synthesis layer
  survey     human data-derived findings of `oktopy survey` (results/survey/findings.tsv, optional) that hold

Models: every dataset that is not human is assigned its model from inventory/datasets.tsv through the [groups]
"model" grouping (its labels apply), else its species. Models are never pooled: bleomycin, silica and a genetic model
are separate columns even when all are mouse.

Per feature x model a status, from the model's datasets:
  claim      the claim's cross-species tests (store table claim_dataset_species, `[tests] cross_species`), one per
             dataset (the claim's main variant). With r reproduced, d direction-only, n not-reproduced and c
             contradicted datasets: contradicted if c >= 1 and c >= r + d; reproduced if r >= 1 and r >= n + c;
             direction_only if r + d >= n + c; else not_reproduced. No informative test: not_testable, with the most
             frequent reason of its not-testable rows (or "no counterpart comparison").
  statement  over the statement's human members that hold: reproduced when at least half of the members testable in
             the model are reproduced; contradicted when contradicted members outnumber reproduced and direction-only
             ones together; direction_only when reproduced + direction-only members are at least half; else
             not_reproduced.
  survey     de_gene: the gene's one-to-one orthologue (`[tests.cross_species] orthology`) in the same cell class of
             each model dataset's DE cache (results/de_cache, the model's counterpart comparison of
             `[tests.cross_species] contrasts`, or `[translation] contrasts`): same sign and p < 0.05 reproduced, same
             sign direction_only, opposite sign not_reproduced, opposite sign and p < 0.05 contradicted. module: per
             dataset the module genes' orthologues (sign of their weight) by a sign test of logFC against the module's
             direction (binomial p < 0.05). composition: the same class's composition finding of that model in
             findings.tsv (rows with a model): same direction and holding reproduced, same direction direction_only,
             opposite and holding contradicted, else not_reproduced. Datasets combine as for claims.

Outputs (results/translation/, or --out):
  feature_model.tsv   one row per feature x model with the status, dataset counts, pooled oriented z, the model's own
                      rating of the claim (claim_rating_scope) and a reason when not testable
  model_fidelity.tsv  per model: features testable, share reproduced with a Wilson 95% interval; overall (claims and
                      survey findings; statements are summaries of claims and are counted apart) and per kind, per
                      feature group (consensus statement) and per cell class
  best_model.tsv      per feature the models that reproduce it (then those in the same direction only), ranked by
                      status, the number of reproducing datasets and the pooled z

Options ([translation] in config/project.toml, all optional): contrasts = {model label = ["contrast", ...]} for the
survey's DE lookups; p = 0.05 (threshold for a single gene or a module sign test).

The atlas reads the outputs through atlas_data(db, public). Override (used by check builds that do not write into a
project): the environment variable OKTOPY_TRANSLATION_DIR names the folder holding the three tables.
"""
import argparse
import math
import os
import sqlite3
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

from oktopy import config as cfg

HOLDS = ("Supported", "Supported (no effect)", "Likely supported", "Partly supported")
HOLDS_STMT = ("supported", "partly supported")
STATUSES = ("reproduced", "direction_only", "not_reproduced", "contradicted", "not_testable")
INFORMATIVE = STATUSES[:4]
UP, DOWN = {"up", "enriched", "associated_pos", "exists", "higher", "increase"}, \
    {"down", "depleted", "associated_neg", "lower", "decrease"}
FM_COLS = ["feature_id", "kind", "label", "group", "group_label", "cell_class", "human_verdict", "human_certainty",
           "direction", "model", "species", "status", "n_datasets", "n_reproduced", "n_direction_only",
           "n_not_reproduced", "n_contradicted", "n_not_testable", "z", "datasets", "model_rating", "reason"]
FID_COLS = ["model", "species", "scope", "value", "n_features", "n_testable", "n_reproduced", "n_direction_only",
            "n_not_reproduced", "n_contradicted", "share_reproduced", "lo", "hi"]
BEST_COLS = ["feature_id", "kind", "label", "group", "cell_class", "rank", "model", "species", "status",
             "n_reproduced", "n_datasets", "z"]


def out_dir():
    """Where the tables are read from: $OKTOPY_TRANSLATION_DIR, else results/translation."""
    v = os.environ.get("OKTOPY_TRANSLATION_DIR", "").strip()
    return Path(v) if v else cfg.RESULTS / "translation"


def wilson(k, n, z=1.96):
    """Wilson score interval for k successes of n."""
    if not n:
        return (np.nan, np.nan)
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def species_of(organism):
    o = str(organism or "").lower()
    if "homo sapiens" in o or o == "human":
        return "human"
    if "mus musculus" in o or o == "mouse":
        return "mouse"
    if "rattus" in o or o == "rat":
        return "rat"
    if "macac" in o:
        return "macaque"
    return o or "not reported"


def combine(r, d, n, c):
    """One status from counts of reproduced, direction-only, not-reproduced and contradicted datasets (or members)."""
    if r + d + n + c == 0:
        return "not_testable"
    if c >= 1 and c >= r + d:
        return "contradicted"
    if r >= 1 and r >= n + c:
        return "reproduced"
    if r + d >= n + c:
        return "direction_only"
    return "not_reproduced"


# ---------------------------------------------------------------- inputs
def dataset_models(db, datasets_tsv=None, config=None):
    """Non-human dataset -> (species, model label). The model from the [groups] "model" grouping of
    inventory/datasets.tsv (with its labels), else the species."""
    con = sqlite3.connect(db)
    ds = pd.read_sql("SELECT dataset, organism FROM dataset", con)
    con.close()
    from oktopy import groups
    config = cfg.CONFIG if config is None else config
    attrs = {}
    s = groups.settings(config)
    f = Path(datasets_tsv) if datasets_tsv else cfg.REPO / "inventory" / "datasets.tsv"
    if s is not None and f.exists():
        attrs = groups.attributes(pd.read_csv(f, sep="\t", dtype=str), *s)
    out = {}
    for r in ds.itertuples():
        sp = species_of(r.organism)
        if sp == "human":
            continue
        m = (attrs.get(r.dataset) or {}).get("model", "")
        out[r.dataset] = (sp, m if m and m != "not reported" else sp)
    return out


def _main_variant(t):
    v = t.variant.fillna("").astype(str).replace({"both": "", "nan": ""})
    t = t.assign(_v=v)
    first = t[t._v.ne("revised")].sort_values("_v").groupby("claim_id")._v.first()
    return t[t._v.eq(t.claim_id.map(first)) | ~t.claim_id.isin(first.index)].drop(columns="_v")


def model_targets(t, config=None):
    """Each species test's rating target, as oktopy.rating.species_ratings labels it (so the claim_rating_scope rows of
    a model can be matched)."""
    from oktopy import groups
    config = cfg.CONFIG if config is None else config
    s = groups.settings(config)
    rules = []
    if s is not None:
        key = next((g for g, col in s[0].items() if col == "contrast"), None)
        rules = s[1].get(key, []) if key else []
    return [(f"{m}, {groups.label(c, rules) if rules else c}" if str(c) == "within"
             else groups.label(c, rules) if rules else str(c)) for c, m in zip(t.contrast, t.model)]


# ---------------------------------------------------------------- claims and statements
def claim_features(db, models, config=None):
    """feature_model rows of the human claims that hold, one per claim x model."""
    from oktopy import groups
    from oktopy.claim_meta import RAW_SIGN_TEMPLATES
    con = sqlite3.connect(db)
    have = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    cl = pd.read_sql("SELECT claim_id, organisms, cell_types, direction, statement, verdict, certainty FROM claim", con)
    t = pd.read_sql("SELECT * FROM claim_dataset_species", con) if "claim_dataset_species" in have else None
    sc = pd.read_sql("SELECT claim_id, facet, target, verdict FROM claim_rating_scope", con) \
        if "claim_rating_scope" in have else pd.DataFrame(columns=["claim_id", "facet", "target", "verdict"])
    con.close()
    human = cl[cl.organisms.fillna("").map(lambda v: set(x.strip() for x in v.split(";") if x.strip()) == {"human"})
               & cl.verdict.isin(HOLDS)].copy()
    model_list = sorted({m for _, m in models.values()})
    rows = []
    if t is None:
        t = pd.DataFrame(columns=["claim_id", "dataset", "variant", "outcome", "z", "template_used", "effect",
                                  "n_case", "n_ref", "contrast", "note"])
    t = t[t.dataset.isin(models) & t.claim_id.isin(human.claim_id)].copy()
    t["model"] = t.dataset.map(lambda d: models[d][1])
    for k in ("z", "effect", "n_case", "n_ref"):
        t[k] = pd.to_numeric(t[k], errors="coerce")
    if len(t):
        t = _main_variant(t)
        t["target"] = model_targets(t, config)
        t["_inf"] = t.outcome.isin(INFORMATIVE)
        t = t.sort_values("_inf", ascending=False).drop_duplicates(["claim_id", "dataset", "contrast"])
    sc = sc[sc.facet.eq("species")]
    scope = {(r.claim_id, r.target): r.verdict for r in sc.itertuples()}
    by = dict(tuple(t.groupby(["claim_id", "model"]))) if len(t) else {}
    direction = dict(zip(human.claim_id, human.direction))
    for c in human.itertuples():
        cell = (str(c.cell_types or "").split(";")[0] or "").strip()
        for m in model_list:
            sp = next(s for s, mm in models.values() if mm == m)
            g = by.get((c.claim_id, m))
            base = dict(feature_id=c.claim_id, kind="claim", label=c.statement, cell_class=cell,
                        human_verdict=c.verdict, human_certainty=c.certainty, direction=c.direction, model=m,
                        species=sp)
            if g is None or g.empty:
                rows.append(dict(base, status="not_testable", n_datasets=0, n_reproduced=0, n_direction_only=0,
                                 n_not_reproduced=0, n_contradicted=0, n_not_testable=0, z=np.nan, datasets="",
                                 model_rating="", reason="no counterpart comparison in this model"))
                continue
            inf = g[g._inf].drop_duplicates("dataset")
            n = {k: int(inf.outcome.eq(k).sum()) for k in INFORMATIVE}
            st = combine(n["reproduced"], n["direction_only"], n["not_reproduced"], n["contradicted"])
            z = np.nan
            if inf.z.notna().any():
                o = groups.oriented(inf[inf.z.notna()], direction, RAW_SIGN_TEMPLATES)
                z = groups.pool_group(o, False)["z"]
            nt = g[~g._inf]
            reason = ""
            if st == "not_testable":
                reason = (nt.note.dropna().astype(str).str.split(";").str[0].mode().iloc[0]
                          if nt.note.notna().any() else "no informative test")
            ratings = sorted({f"{scope[(c.claim_id, tg)]} ({tg})" for tg in g.target if (c.claim_id, tg) in scope})
            rows.append(dict(base, status=st, n_datasets=len(inf), **{f"n_{k}": v for k, v in n.items()},
                             n_not_testable=int(nt.dataset.nunique()), z=z,
                             datasets=";".join(sorted(inf.dataset)), model_rating="; ".join(ratings), reason=reason))
    return pd.DataFrame(rows, columns=[c for c in FM_COLS if c not in ("group", "group_label")])


def statements(db):
    """Human statements: DataFrame (statement_id, short, statement, verdict, certainty) and statement -> claims."""
    con = sqlite3.connect(db)
    have = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    cl = pd.read_sql("SELECT claim_id, organisms FROM claim", con)
    human = set(cl.claim_id[cl.organisms.fillna("").str.strip().eq("human")])
    if "synthesis_statement" in have and "synthesis_member" in have:
        st = pd.read_sql("SELECT statement_id, short, statement, verdict, certainty FROM synthesis_statement", con)
        mem = pd.read_sql("SELECT statement_id, claim_id FROM synthesis_member", con)
    elif "consensus_statement" in have and "claim_relation" in have:
        st = pd.read_sql("SELECT statement_id, short, statement, verdict FROM consensus_statement", con)
        st["certainty"] = ""
        mem = pd.read_sql("SELECT claim_b statement_id, claim_a claim_id FROM claim_relation "
                          "WHERE relation LIKE 'supports%'", con)
    else:
        con.close()
        return pd.DataFrame(columns=["statement_id", "short", "statement", "verdict", "certainty"]), {}
    con.close()
    members = {s: sorted(set(g.claim_id)) for s, g in mem.groupby("statement_id")}
    keep = [s for s, m in members.items() if m and set(m) <= human]
    st = st[st.statement_id.isin(keep)].copy()
    st["short"] = st.short.fillna("").where(st.short.fillna("").ne(""), st.statement)
    return st, members


def statement_features(st, members, fm_claims):
    """feature_model rows of the human statements that hold, from their holding members' statuses per model."""
    rows = []
    hold = st[st.verdict.astype(str).str.lower().isin(HOLDS_STMT)]
    by = {k: g for k, g in fm_claims.groupby(["feature_id", "model"])} if len(fm_claims) else {}
    models = fm_claims[["model", "species"]].drop_duplicates().itertuples(index=False) if len(fm_claims) else []
    models = list(models)
    for s in hold.itertuples():
        mem = [c for c in members.get(s.statement_id, []) if c in set(fm_claims.feature_id)]
        cells = fm_claims[fm_claims.feature_id.isin(mem)].drop_duplicates("feature_id").cell_class
        cell = cells.mode().iloc[0] if len(cells) else ""
        for m, sp in models:
            sts = [by[(c, m)].status.iloc[0] for c in mem if (c, m) in by]
            n = {k: sum(x == k for x in sts) for k in INFORMATIVE}
            k_t = sum(n.values())
            if k_t == 0:
                status = "not_testable"
            elif n["contradicted"] > n["reproduced"] + n["direction_only"]:
                status = "contradicted"
            elif n["reproduced"] >= k_t / 2:
                status = "reproduced"
            elif n["reproduced"] + n["direction_only"] >= k_t / 2:
                status = "direction_only"
            else:
                status = "not_reproduced"
            zs = [by[(c, m)].z.iloc[0] for c in mem if (c, m) in by and pd.notna(by[(c, m)].z.iloc[0])]
            rows.append(dict(feature_id=s.statement_id, kind="statement", label=s.short, group=s.statement_id,
                             group_label=s.short, cell_class=cell, human_verdict=s.verdict,
                             human_certainty=s.certainty, direction="", model=m, species=sp, status=status,
                             n_datasets=k_t, **{f"n_{k}": v for k, v in n.items()},
                             n_not_testable=len(mem) - k_t, z=float(np.mean(zs)) if zs else np.nan,
                             datasets=";".join(c for c in mem if (c, m) in by and by[(c, m)].status.iloc[0]
                                               in INFORMATIVE),
                             model_rating="",
                             reason="" if k_t else "no member claim testable in this model"))
    return pd.DataFrame(rows, columns=FM_COLS)


# ---------------------------------------------------------------- survey findings
def read_findings(path):
    f = Path(path)
    if not f.exists():
        return None
    t = pd.read_csv(f, sep="\t", dtype=str).fillna("")
    need = {"finding_id", "kind", "species", "cell_class", "feature", "direction", "verdict"}
    if not need <= set(t.columns):
        print(f"translation: {f} lacks columns {sorted(need - set(t.columns))}; survey findings skipped",
              file=sys.stderr)
        return None
    for k in ("model", "genes", "region", "certainty"):
        if k not in t:
            t[k] = ""
    return t


def _holds(v):
    return str(v).strip().lower() in {h.lower() for h in HOLDS}


def de_contrasts(models, config=None):
    """model label -> the DE cache comparisons that stand for the human disease in it: [translation] contrasts, else
    every counterpart named by [tests.cross_species] contrasts (each dataset uses the ones it has)."""
    config = cfg.CONFIG if config is None else config
    o = (config.get("translation") or {}).get("contrasts") or {}
    cs = ((config.get("tests") or {}).get("cross_species") or {}).get("contrasts") or {}
    allc = []
    for v in cs.values():
        for x in ([v] if isinstance(v, str) else list(v)):
            if x not in allc:
                allc.append(x)
    return {m: list(o.get(m, allc)) if not isinstance(o.get(m), str) else [o[m]] for m in models}


def fname(cls):
    """File-name form of a cell class, as pseudobulk.fname writes the DE cache ("T cells" -> "T_cells")."""
    return str(cls).replace(" ", "_").replace("(", "").replace(")", "")


def _de_table(results, ds, cell, cons, cache):
    """The first of `cons` that dataset ds has for this cell class: DataFrame gene, logFC, p (or None)."""
    key = (ds, cell, tuple(cons))
    if key in cache:
        return cache[key]
    root = Path(results) / "de_cache" / ds
    out = None
    log = root / "de_log.tsv"
    if log.exists():
        lg = pd.read_csv(log, sep="\t", dtype=str)
        for con in cons:
            r = lg[(lg.contrast == con) & (lg.cell_class == cell)]
            for x in r.itertuples():
                f = root / "de" / f"{x.region}__{fname(cell)}__{con}.tsv.gz"
                if f.exists():
                    out = pd.read_csv(f, sep="\t", usecols=["gene", "logFC", "p"]).dropna()
                    out = out.assign(G=out.gene.astype(str).str.upper()).drop_duplicates("G").set_index("G")
                    break
            if out is not None:
                break
    cache[key] = out
    return out


def _translate(genes, src, dst):
    """One-to-one orthologues (upper-case source symbol -> target symbol); identity within a species."""
    if src == dst:
        return {g.upper(): g for g in genes}
    from oktopy import orthology
    if not orthology.enabled():
        return {}
    try:
        p = orthology.pairs(src, dst)
    except (FileNotFoundError, KeyError):
        return {}
    return {g.upper(): p[g.upper()] for g in genes if g.upper() in p}


def survey_features(findings, models, results, config=None, p_cut=0.05, modules=None):
    """feature_model rows of the human survey findings that hold."""
    if findings is None or findings.empty:
        return pd.DataFrame(columns=FM_COLS)
    hum = findings[findings.species.str.lower().isin(["human", "homo sapiens"]) & findings.verdict.map(_holds)]
    mrows = findings[~findings.species.str.lower().isin(["human", "homo sapiens"]) & findings.model.ne("")]
    cons = de_contrasts({m for _, m in models.values()}, config)
    model_list = sorted({m for _, m in models.values()})
    ds_of = {m: sorted(d for d, (_, mm) in models.items() if mm == m) for m in model_list}
    sp_of = {m: next(s for s, mm in models.values() if mm == m) for m in model_list}
    mod_genes = {}
    if modules is not None and len(modules):
        for mid, g in modules.groupby("module_id"):
            mod_genes[mid] = list(zip(g.gene.astype(str), pd.to_numeric(g.weight, errors="coerce").fillna(1.0)))
    cache, rows = {}, []
    for f in hum.itertuples():
        sign = 1 if f.direction.lower() in UP else -1 if f.direction.lower() in DOWN else 0
        label = {"de_gene": f"{f.feature} {f.direction} in {f.cell_class}",
                 "composition": f"{f.cell_class} share {f.direction}",
                 "module": f"module {f.feature} {f.direction} in {f.cell_class}"}.get(
                     f.kind, f"{f.feature} {f.direction}")
        for m in model_list:
            per, reason = [], ""
            if f.kind == "composition":
                r = mrows[mrows.model.eq(m) & mrows.kind.eq("composition") & mrows.cell_class.eq(f.cell_class)]
                for x in r.itertuples():
                    same = x.direction.lower() == f.direction.lower()
                    held = _holds(x.verdict)
                    per.append((f"finding:{x.finding_id}", ("reproduced" if held else "direction_only") if same
                                else ("contradicted" if held else "not_reproduced"), np.nan))
                if not per:
                    reason = "no composition finding for this class in this model"
            elif f.kind in ("de_gene", "module"):
                if f.kind == "de_gene":
                    gw = [(f.feature, 1.0)]
                else:
                    gw = mod_genes.get(f.feature) or [(g, 1.0) for g in str(f.genes).split(";") if g.strip()]
                tr = _translate([g for g, _ in gw], "human", sp_of[m])
                if not tr:
                    reason = "no one-to-one orthologue" if gw else "no genes"
                for ds in ds_of[m]:
                    de = _de_table(results, ds, f.cell_class, cons.get(m, []), cache)
                    if de is None:
                        continue
                    sub = [(de.loc[tr[g.upper()].upper()], w) for g, w in gw
                           if g.upper() in tr and tr[g.upper()].upper() in de.index]
                    if not sub:
                        continue
                    if f.kind == "de_gene":
                        x, _ = sub[0]
                        same = np.sign(x.logFC) == sign
                        sig = float(x.p) < p_cut
                        z = float(np.sign(x.logFC) * sign * stats.norm.isf(np.clip(float(x.p), 1e-300, 1) / 2))
                    else:
                        k = sum(np.sign(x.logFC) * np.sign(w) == sign for x, w in sub)
                        n = len(sub)
                        same = k > n / 2
                        sig = stats.binomtest(int(max(k, n - k)), n, 0.5).pvalue < p_cut if k != n - k else False
                        z = float((2 * k - n) / math.sqrt(n))
                    per.append((ds, ("reproduced" if sig else "direction_only") if same
                                else ("contradicted" if sig else "not_reproduced"), z))
                if not per and not reason:
                    reason = "gene or class not in this model's DE cache"
            else:
                reason = f"kind '{f.kind}' not compared"
            n = {k: sum(1 for _, s, _ in per if s == k) for k in INFORMATIVE}
            st = combine(n["reproduced"], n["direction_only"], n["not_reproduced"], n["contradicted"])
            zs = [z for _, _, z in per if pd.notna(z)]
            rows.append(dict(feature_id=f.finding_id, kind="survey", label=label, group="", group_label="",
                             cell_class=f.cell_class, human_verdict=f.verdict, human_certainty=f.certainty,
                             direction=f.direction, model=m, species=sp_of[m], status=st, n_datasets=len(per),
                             **{f"n_{k}": v for k, v in n.items()}, n_not_testable=0,
                             z=float(np.sum(zs) / math.sqrt(len(zs))) if zs else np.nan,
                             datasets=";".join(d for d, _, _ in per), model_rating="",
                             reason=reason if st == "not_testable" else ""))
    return pd.DataFrame(rows, columns=FM_COLS)


# ---------------------------------------------------------------- summaries
def fidelity(fm):
    """model_fidelity rows: per model overall (claims + survey), per kind, per feature group and per cell class."""
    rows = []

    def add(m, sp, scope, value, g):
        s = g.status.value_counts()
        n = {k: int(s.get(k, 0)) for k in INFORMATIVE}
        k_t = sum(n.values())
        lo, hi = wilson(n["reproduced"], k_t)
        rows.append(dict(model=m, species=sp, scope=scope, value=value, n_features=len(g), n_testable=k_t,
                         **{f"n_{k}": v for k, v in n.items()},
                         share_reproduced=n["reproduced"] / k_t if k_t else np.nan, lo=lo, hi=hi))
    for (m, sp), g in fm.groupby(["model", "species"]):
        add(m, sp, "all", "claims and survey findings", g[g.kind.isin(["claim", "survey"])])
        for k, gk in g.groupby("kind"):
            add(m, sp, "kind", k, gk)
        for v, gg in g[g.kind.eq("claim") & g.group.ne("")].groupby("group"):
            add(m, sp, "group", v, gg)
        for v, gc in g[g.kind.isin(["claim", "survey"]) & g.cell_class.ne("")].groupby("cell_class"):
            add(m, sp, "cell_class", v, gc)
    return pd.DataFrame(rows, columns=FID_COLS)


def best_models(fm):
    rank = {"reproduced": 0, "direction_only": 1}
    t = fm[fm.status.isin(rank)].copy()
    if t.empty:
        return pd.DataFrame(columns=BEST_COLS)
    t["_r"] = t.status.map(rank)
    t["_z"] = t.z.fillna(-np.inf)
    t = t.sort_values(["feature_id", "_r", "n_reproduced", "_z"], ascending=[True, True, False, False])
    t["rank"] = t.groupby("feature_id").cumcount() + 1
    return t[BEST_COLS]


def run(db, out, findings=None, datasets_tsv=None, results=None, config=None, modules=None):
    """Compute and write the three tables; returns (feature_model, model_fidelity, best_model) or None when the store
    has no animal datasets."""
    config = cfg.CONFIG if config is None else config
    results = Path(results) if results else cfg.RESULTS
    models = dataset_models(db, datasets_tsv, config)
    if not models:
        print("translation: no animal datasets in the store; nothing to compare")
        return None
    fc = claim_features(db, models, config)
    st, members = statements(db)
    grp = {}
    for s in st.itertuples():  # a claim's group: the first human statement it supports
        for c in members.get(s.statement_id, []):
            grp.setdefault(c, (s.statement_id, s.short))
    fc["group"] = fc.feature_id.map(lambda c: grp.get(c, ("", ""))[0])
    fc["group_label"] = fc.feature_id.map(lambda c: grp.get(c, ("", ""))[1])
    fc = fc[FM_COLS]
    fs = statement_features(st, members, fc)
    if findings is None:
        findings = read_findings(results / "survey" / "findings.tsv")
    if modules is None and (results / "survey" / "modules.tsv").exists():
        modules = pd.read_csv(results / "survey" / "modules.tsv", sep="\t", dtype=str)
    fv = survey_features(findings, models, results, config, float((config.get("translation") or {}).get("p", 0.05)),
                         modules)
    fm = pd.concat([x for x in (fc, fs, fv) if len(x)], ignore_index=True) if len(fc) + len(fs) + len(fv) \
        else pd.DataFrame(columns=FM_COLS)
    fid, best = fidelity(fm), best_models(fm)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    fm.round(4).to_csv(out / "feature_model.tsv", sep="\t", index=False)
    fid.round(4).to_csv(out / "model_fidelity.tsv", sep="\t", index=False)
    best.round(4).to_csv(out / "best_model.tsv", sep="\t", index=False)
    return fm, fid, best


def main(argv=None):
    ap = argparse.ArgumentParser(prog="oktopy translation", description=__doc__.split("\n")[0])
    ap.add_argument("--db", default=str(cfg.STORE_DB), help="claim store (default the project's)")
    ap.add_argument("--out", default=str(cfg.RESULTS / "translation"), help="output folder")
    ap.add_argument("--findings", help="survey findings.tsv (default results/survey/findings.tsv, if present)")
    a = ap.parse_args(argv)
    r = run(a.db, a.out, findings=read_findings(a.findings) if a.findings else None)
    if r is None:
        return 0
    fm, fid, _ = r
    print(f"translation: {fm.feature_id.nunique()} features x {fm.model.nunique()} models -> {a.out}")
    for x in fid[fid.scope.eq("all")].itertuples():
        print(f"  {x.model}: {x.n_reproduced}/{x.n_testable} reproduced ({x.share_reproduced:.0%}, "
              f"95% CI {x.lo:.0%}-{x.hi:.0%}); direction only {x.n_direction_only}, not reproduced "
              f"{x.n_not_reproduced}, contradicted {x.n_contradicted}" if x.n_testable else
              f"  {x.model}: nothing testable")
    return 0


# ---------------------------------------------------------------- atlas
def atlas_data(db, public=False):
    """{"translation": {...}} for the atlas page "Models vs human", or {} without outputs (or no animal datasets).
    Reads results/translation/ (override: $OKTOPY_TRANSLATION_DIR). A public build keeps only datasets in the store and
    outside [release] private_datasets, and features that are in the store; its statement rows are recomputed from
    the claim rows it keeps."""
    d = out_dir()
    f = d / "feature_model.tsv"
    if not f.exists():
        return {}
    fm = pd.read_csv(f, sep="\t", dtype={"group": str, "datasets": str}).fillna("")
    if fm.empty:
        return {}
    con = sqlite3.connect(db)
    in_store = set(pd.read_sql("SELECT dataset FROM dataset", con).dataset)
    claims = set(pd.read_sql("SELECT claim_id FROM claim", con).claim_id)
    con.close()
    priv = set(cfg.PRIVATE_DATASETS)
    if public:  # a model shown from a private dataset is left out whole (its counts would carry that dataset)
        fm = fm[~fm.kind.eq("claim") | fm.feature_id.isin(claims)]
        bad = {r.model for r in fm.itertuples() if r.kind != "statement"
               and any(x and not x.startswith("finding:") and (x in priv or x not in in_store)
                       for x in str(r.datasets).split(";"))}
        fm = fm[~fm.model.isin(bad)]
        # a statement row lists and counts its member claims, the claims of private papers among them: rebuilt from
        # the claim rows the page keeps, with the statements and members of the (release) store
        fc = fm[fm.kind.eq("claim")].copy()
        fc["z"] = pd.to_numeric(fc.z, errors="coerce")
        st, members = statements(db)
        fs = statement_features(st, members, fc) if len(fc) else pd.DataFrame(columns=FM_COLS)
        fm = pd.concat([x for x in (fm[~fm.kind.eq("statement")], fs.round(4)) if len(x)], ignore_index=True) \
            if len(fm) + len(fs) else fm
        fm = fm.astype(object).where(fm.notna(), "")
        if fm.empty:
            return {}
    fid_f, best_f = d / "model_fidelity.tsv", d / "best_model.tsv"
    if public:  # the shares on the page must count the features the page shows, so they are recomputed from fm,
        # not read from the run's table, which counted the owner-only claims and the private models too
        fid, best = fidelity(fm), best_models(fm)
    else:
        fid = pd.read_csv(fid_f, sep="\t").fillna("") if fid_f.exists() else fidelity(fm)
        best = pd.read_csv(best_f, sep="\t").fillna("") if best_f.exists() else best_models(fm)
    models = (fm[["model", "species"]].drop_duplicates().sort_values(["species", "model"], key=lambda s: s.str.lower())
              .to_dict("records"))
    cols = ["feature_id", "kind", "label", "group", "group_label", "cell_class", "human_verdict", "human_certainty",
            "direction"]
    feats = fm.drop_duplicates("feature_id")[cols]
    cell = {(r.feature_id, r.model): [r.status, int(r.n_datasets), int(r.n_reproduced), int(r.n_direction_only),
                                      int(r.n_not_reproduced), int(r.n_contradicted),
                                      None if r.z == "" else round(float(r.z), 2), r.datasets, r.model_rating,
                                      r.reason]
            for r in fm.itertuples()}
    return {"translation": {
        "models": models,
        "features": feats.to_dict("records"),
        "cells": {f"{k[0]}|{k[1]}": v for k, v in cell.items()},
        "fidelity": fid.round(4).to_dict("records"),
        "best": best.round(3).to_dict("records"),
    }}


if __name__ == "__main__":
    sys.exit(main())
