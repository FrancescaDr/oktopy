"""Dataset statistics, metadata completeness and composition across datasets (oktopy 0.10.0).

Usage: oktopy datasets-report [--out DIR] [--meta FILE] [--obs] [--db STORE]

Reads, for every dataset of the store (else every harmonised/<dataset>_donors.tsv):
  harmonised/<dataset>_donors.tsv   one row per donor x region: diagnosis, sex, age, PMI, stage, cells per class
  harmonised/<dataset>.h5ad obs     with --obs only: donor-level obs columns the donor table lacks (smoking, ancestry,
                                    age_group, author labels); read column by column, no matrix (run it with srun)
  inventory/datasets_meta.tsv       optional curated metadata, one row per dataset (docs/datasets_report.md): title,
                                    year, doi, pmid, accession_url, technology, chemistry, unit, enrichment, tissue,
                                    region, species, model, <field>_reported, ...; a column <name>_source next to a
                                    value says where it came from; `uncertain` lists the columns to check
and writes results/datasets_report/ (or --out DIR):
  meta.tsv          one row per dataset: the curated metadata plus donors, units, cells, cells per donor, donors per
                    diagnosis, the species/model group, the enrichment class and composition flags
  completeness.tsv  dataset x field: present / partial / missing / n/a, donors with a value, and whether the paper
                    reports it (from <field>_reported of the metadata)
  composition.tsv   donor-averaged class proportions per profile (dataset, or dataset|region when it sampled several)
                    in controls and in cases
  similarity.tsv    profile x profile Aitchison distance of the control proportions (same species only)

Composition: each donor x region unit's class counts (Unknown dropped) get a pseudocount of 0.5, are closed to
proportions and averaged over the profile's donors. Distances use the classes both profiles measured: CLR of the two
mean proportion vectors restricted to those classes, Euclidean distance divided by sqrt(number of classes) so pairs
with different class sets stay comparable. A profile is flagged as unusual when its median distance to the other
profiles of its species lies above Q3 + 1.5 IQR of those medians, when it measured fewer than half the classes the
species' profiles usually have, or when one class makes up more than 60 % of its cells; the likely reason is taken
from the metadata (sorting/enrichment, tissue, nuclei vs cells, targeted panel).

Mouse models are never pooled: the group of a mouse dataset is "mouse: <model>".

The atlas reads the outputs from results/datasets_report/, or from [datasets_report] dir in config/project.toml, or
from $OKTOPY_DATASETS_REPORT (a check build against outputs written elsewhere).
"""
import argparse
import json
import os
import re
import sqlite3
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from oktopy import config as cfg

OPTS = cfg.CONFIG.get("datasets_report", {})
MISSING = {"", "nan", "none", "unknown", "na", "n/a", "not_reported", "not reported", "null", "<na>", "-"}
BASE_COLS = {"dataset", "donor", "region", "disease", "disease_raw", "sex", "age", "pmi", "stage", "sample"}
DONOR_FIELDS = ["sex", "age", "pmi", "stage", "smoking", "ancestry", "age_group"]
OBS_FIELDS = ["smoking", "ancestry", "ethnicity", "race", "age_group", "author_cell_type", "sex", "age", "pmi", "stage"]
META_FIELDS = ["year", "doi", "pmid", "accession_url", "technology", "chemistry", "unit", "enrichment", "tissue"]
CONTROL = str(OPTS.get("control", "control"))
FIELD_LABEL = {"sex": "Sex", "age": "Age", "pmi": "PMI", "stage": "Stage", "smoking": "Smoking", "ancestry": "Ancestry",
               "age_group": "Age group", "author_labels": "Author labels", "year": "Year", "doi": "DOI",
               "pmid": "PubMed", "accession_url": "Data link", "technology": "Technology", "chemistry": "Chemistry",
               "unit": "Cells/nuclei", "enrichment": "Enrichment", "tissue": "Tissue"}


def out_dir():
    """Where the atlas reads the report: $OKTOPY_DATASETS_REPORT, else [datasets_report] dir, else results/."""
    p = os.environ.get("OKTOPY_DATASETS_REPORT") or OPTS.get("dir")
    if p:
        p = Path(os.path.expanduser(str(p)))
        return p if p.is_absolute() else cfg.REPO / p
    return cfg.RESULTS / "datasets_report"


def meta_file():
    p = OPTS.get("meta")
    if p:
        p = Path(os.path.expanduser(str(p)))
        return p if p.is_absolute() else cfg.REPO / p
    return cfg.REPO / "inventory" / "datasets_meta.tsv"


def missing(v):
    return v is None or (isinstance(v, float) and np.isnan(v)) or str(v).strip().lower() in MISSING


def read_meta(path):
    """The curated metadata table (optional): dataset -> {column: value}, {column: source}, uncertain columns."""
    path = Path(path)
    if not path.is_file():
        return {}
    t = pd.read_csv(path, sep="\t", dtype=str).fillna("")
    out = {}
    for r in t.to_dict("records"):
        ds = r.pop("dataset", "").strip()
        if not ds:
            continue
        src = {k[:-7]: v for k, v in r.items() if k.endswith("_source") and v}
        vals = {k: v.strip() for k, v in r.items() if not k.endswith("_source")}
        vals["sources"] = src
        out[ds] = vals
    return out


def read_inventory_models():
    """dataset/cohort -> the inventory's `model` label (inventory/datasets.tsv), when the project has that column."""
    f = cfg.REPO / "inventory" / "datasets.tsv"
    if not f.is_file():
        return {}
    t = pd.read_csv(f, sep="\t", dtype=str).fillna("")
    key = "dataset" if "dataset" in t else "cohort" if "cohort" in t else None
    if not key or "model" not in t:
        return {}
    return dict(zip(t[key], t["model"]))


def species_of(organism):
    o = str(organism or "").lower()
    return "mouse" if ("mus musculus" in o or o == "mouse") else "rat" if "rattus" in o or o == "rat" else \
        "macaque" if "macac" in o else "human"


def group_of(species, model_meta, model_inv):
    """Species/model group: 'human' for human data; '<species>: <model>' otherwise, models never pooled."""
    if species == "human":
        return "human"
    if model_inv and model_inv.lower().startswith(species):
        return model_inv
    m = re.split(r"[(;]", model_meta or "")[0].strip()
    return f"{species}: {m}" if m else species


def enrichment_class(v):
    v = (v or "").strip().lower()
    if not v:
        return ""
    if v.startswith("none"):
        return "none"
    if v.startswith("mixed"):
        return "mixed"
    if re.search(r"live|viable|dapi", v) and not re.search(r"cd\d+|epcam|tcf21|lin-|lineage|ter119|mesench|epitheli", v):
        return "none"  # live or viable cells (nuclei) only: no cell-type selection
    return "sorted"


def unit_status(values, n):
    k = sum(not missing(v) for v in values)
    return ("present" if k == n else "partial" if k else "missing"), k


def donor_fields(donors, obs_donor=None):
    """field -> (status, donors with a value, donors) from the donor table, completed by donor-level obs columns."""
    per = donors.groupby("donor").first()
    if obs_donor is not None and len(obs_donor):
        for c in obs_donor.columns:
            if c not in per or all(missing(v) for v in per[c]):
                per[c] = obs_donor[c].reindex(per.index)
    if "ancestry" not in per:
        for alt in ("ethnicity", "race"):
            if alt in per:
                per["ancestry"] = per[alt]
                break
    n = len(per)
    out = {}
    for f in DONOR_FIELDS:
        out[f] = unit_status(per[f], n) + (n,) if f in per else ("missing", 0, n)
    if "stage" in per and "disease" in per:  # stage describes cases: judged on donors that are not controls
        cases = per[per.disease.astype(str) != CONTROL]
        if len(cases):
            out["stage"] = unit_status(cases["stage"], len(cases)) + (len(cases),)
    if obs_donor is not None and "author_cell_type" in (obs_donor.columns if obs_donor is not None else []):
        out["author_labels"] = unit_status(obs_donor["author_cell_type"].reindex(per.index), n) + (n,)
    return out


def class_columns(donors):
    num = [c for c in donors.columns if c not in BASE_COLS and pd.api.types.is_numeric_dtype(donors[c])]
    return [c for c in num if c not in ("age", "pmi", "stage", "Unknown") and c not in DONOR_FIELDS]


def profiles(ds, donors):
    """(profile id, region, unit rows) per region with units; one profile named after the dataset when it has one
    region (region 'other' is left out when the dataset has others)."""
    regs = [r for r in donors.region.astype(str).unique()]
    if len(regs) > 1:
        regs = [r for r in regs if r != "other"] or regs
    if len(regs) == 1:
        return [(ds, regs[0], donors[donors.region.astype(str) == regs[0]])]
    return [(f"{ds}|{r}", r, donors[donors.region.astype(str) == r]) for r in sorted(regs)]


def mean_props(units, classes, pseudo=0.5):
    x = units[classes].astype(float).to_numpy()
    x = x[x.sum(1) > 0]
    if not len(x):
        return None, 0
    p = (x + pseudo) / (x + pseudo).sum(1, keepdims=True)
    return pd.Series(p.mean(0), index=classes), len(x)


def aitchison(a, b, min_classes=3):
    """Aitchison distance per class between two mean proportion vectors, on the classes both measured."""
    common = [c for c in a.index if c in b.index]
    if len(common) < min_classes:
        return np.nan, len(common)
    x, y = np.log(a[common] / a[common].sum()), np.log(b[common] / b[common].sum())
    x, y = x - x.mean(), y - y.mean()
    return float(np.sqrt(((x - y) ** 2).sum() / len(common))), len(common)


def read_obs_donor(path, fields=OBS_FIELDS):
    """Donor-level values of the obs columns in `fields` (first non-missing value per donor), columns read one at a
    time from the h5ad without its matrix."""
    import h5py
    try:
        from anndata.io import read_elem
    except ImportError:
        from anndata.experimental import read_elem
    with h5py.File(path, "r") as h:
        o = h["obs"]
        if "donor" not in o:
            return pd.DataFrame()
        donor = pd.Series(np.asarray(read_elem(o["donor"])).astype(str))
        out = {}
        for f in fields:
            if f not in o:
                continue
            v = pd.Series(np.asarray(read_elem(o[f])).astype(str))
            v[v.str.strip().str.lower().isin(MISSING)] = np.nan
            out[f] = v.groupby(donor).first()
    return pd.DataFrame(out)


def build(datasets, harmonised, meta, organisms=None, inv_models=None, obs=False, enriched=()):
    """The four report tables for `datasets` (ids) from the donor tables under `harmonised` and the metadata."""
    organisms, inv_models = organisms or {}, inv_models or {}
    rows, comp_rows, compl = [], [], []
    prof = {}  # profile -> dict(dataset, species, region, props)
    for ds in datasets:
        f = Path(harmonised) / f"{ds}_donors.tsv"
        m = meta.get(ds, {})
        species = (m.get("species") or species_of(organisms.get(ds, ""))).lower()
        grp = m.get("model_group") or group_of(species, m.get("model", ""), inv_models.get(ds, ""))
        enr = m.get("enrichment", "")
        ecls = enrichment_class(enr) or ("sorted" if ds in enriched else "")
        row = dict(dataset=ds, species=species, group=grp, enrichment_class=ecls)
        row.update({k: v for k, v in m.items() if k != "sources"})
        row["sources"] = json.dumps(m.get("sources", {})) if m.get("sources") else ""
        if not f.is_file():
            rows.append(row)
            continue
        donors = pd.read_csv(f, sep="\t", low_memory=False)
        donors["donor"] = donors["donor"].astype(str)
        classes = class_columns(donors)
        cells_unit = donors[classes + (["Unknown"] if "Unknown" in donors else [])].sum(1)
        per_donor = cells_unit.groupby(donors.donor).sum()
        dis = donors.groupby("donor").disease.first().astype(str).value_counts()
        row.update(n_donors=int(donors.donor.nunique()), n_units=len(donors), n_cells=int(cells_unit.sum()),
                   cells_per_donor_median=float(per_donor.median()), cells_per_donor_min=float(per_donor.min()),
                   cells_per_donor_max=float(per_donor.max()),
                   donors_by_disease="; ".join(f"{k} {v}" for k, v in dis.items()),
                   regions_data=";".join(sorted(donors.region.astype(str).unique())), n_classes=len(classes))
        obs_donor = None
        h5 = Path(harmonised) / f"{ds}.h5ad"
        if obs and h5.is_file():
            obs_donor = read_obs_donor(h5)
        for fld, (st, k, n) in donor_fields(donors, obs_donor).items():
            if fld == "pmi" and (species != "human" or m.get("pmi_reported", "").lower() == "n/a"):
                st = "n/a"
            if fld in ("smoking", "ancestry") and species != "human":
                st = "n/a"
            if fld == "age_group" and species == "human":
                continue
            compl.append(dict(dataset=ds, field=fld, kind="donor", status=st, n_with=k, n_donors=n,
                              paper=m.get(f"{fld}_reported", ""), source="harmonised data"))
        for fld in META_FIELDS:
            v = m.get(fld, "")
            compl.append(dict(dataset=ds, field=fld, kind="study", status="missing" if missing(v) else "present",
                              n_with=None, n_donors=None, paper="", source=m.get("sources", {}).get(fld, "")))
        for pid, reg, units in profiles(ds, donors):
            ctrl = units[units.disease.astype(str) == CONTROL]
            case = units[units.disease.astype(str) != CONTROL]
            pc, nc = mean_props(ctrl, classes)
            pk, nk = mean_props(case, classes)
            base = pc if pc is not None else pk
            if base is None:
                continue
            prof[pid] = dict(dataset=ds, species=species, group=grp, region=reg, props=base,
                             basis="control" if pc is not None else "all")
            for lab, p, n in (("control", pc, nc), ("case", pk, nk)):
                if p is None:
                    continue
                for c, v in p.items():
                    comp_rows.append(dict(profile=pid, dataset=ds, region=reg, group=lab, cell_class=c,
                                          prop=float(v), n_donors=n))
        rows.append(row)
    meta_t = pd.DataFrame(rows)
    # similarity within one species/model group: a silica profile is never compared with a bleomycin one
    sim = []
    ids = list(prof)
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            if prof[a]["group"] != prof[b]["group"]:
                continue
            d, k = aitchison(prof[a]["props"], prof[b]["props"])
            sim.append(dict(a=a, b=b, distance=d, n_classes=k))
    sim_t = pd.DataFrame(sim, columns=["a", "b", "distance", "n_classes"])
    flags = flag_profiles(prof, sim_t, meta_t)
    meta_t["comp_flag"] = meta_t.dataset.map(lambda d: "; ".join(x[0] for x in flags.get(d, [])))
    meta_t["comp_reason"] = meta_t.dataset.map(lambda d: "; ".join(x[1] for x in flags.get(d, [])))
    pr = pd.DataFrame([dict(profile=p, dataset=v["dataset"], species=v["species"], group=v["group"],
                            region=v["region"], basis=v["basis"]) for p, v in prof.items()])
    return dict(meta=meta_t, completeness=pd.DataFrame(compl), composition=pd.DataFrame(comp_rows),
                similarity=sim_t, profiles=pr)


def flag_profiles(prof, sim, meta_t):
    """dataset -> [(flag, likely reason)] for profiles that stand out within their species/model group."""
    md = meta_t.set_index("dataset") if len(meta_t) else pd.DataFrame()
    out = {}
    for sp in {v["group"] for v in prof.values()}:
        ids = [p for p, v in prof.items() if v["group"] == sp]
        if len(ids) < 3:
            continue
        med = {}
        for p in ids:
            d = sim[(sim.a == p) | (sim.b == p)].distance.dropna()
            med[p] = d.median() if len(d) else np.nan
        s = pd.Series(med).dropna()
        hi = s.quantile(.75) + 1.5 * (s.quantile(.75) - s.quantile(.25)) if len(s) >= 4 else np.inf
        ncls = pd.Series({p: len(prof[p]["props"]) for p in ids})
        regs = pd.Series({p: prof[p]["region"] for p in ids})
        main_reg = regs.mode().iloc[0]
        units = md.get("unit", pd.Series(dtype=str)).reindex([prof[p]["dataset"] for p in ids]).fillna("")
        main_unit = units[units != ""].mode().iloc[0] if (units != "").any() else ""
        for p in ids:
            ds, why = prof[p]["dataset"], []
            props = prof[p]["props"]
            if p in s and s[p] > hi:
                why.append(f"far from the other {sp} datasets (median distance {s[p]:.2f})")
            if ncls[p] < 0.5 * ncls.median():
                why.append(f"only {ncls[p]} of usually {int(ncls.median())} classes")
            if props.max() > 0.6:
                why.append(f"{props.idxmax()} {100 * props.max():.0f}% of cells")
            if not why:
                continue
            r = md.loc[ds] if ds in md.index else pd.Series(dtype=object)
            g = lambda k: str(r.get(k, "") or "")
            reason = ("sorting/enrichment: " + g("enrichment") if g("enrichment_class") in ("sorted", "mixed")
                      else f"different tissue: {prof[p]['region']}" if prof[p]["region"] != main_reg
                      else "targeted gene panel" if re.search(r"xenium|cosmx|merfish|panel", g("technology"), re.I)
                      else f"{g('unit')} rather than {main_unit}" if g("unit") and main_unit and g("unit") != main_unit
                      else "no reason in the metadata")
            label = p if "|" in p else ""
            out.setdefault(ds, []).append(((label + ": " if label else "") + "; ".join(why), reason))
    return out


def store_datasets(db):
    con = sqlite3.connect(db)
    t = pd.read_sql("SELECT dataset, organism FROM dataset", con)
    con.close()
    return list(t.dataset), dict(zip(t.dataset, t.organism))


def write(tables, out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for k in ("meta", "completeness", "composition", "similarity", "profiles"):
        tables[k].to_csv(out / f"{k}.tsv", sep="\t", index=False)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(prog="oktopy datasets-report", description=__doc__.split("\n\n")[0])
    ap.add_argument("--out", help="output folder (default results/datasets_report)")
    ap.add_argument("--meta", help="curated metadata table (default inventory/datasets_meta.tsv)")
    ap.add_argument("--db", help="claim store whose datasets are reported (default the project's)")
    ap.add_argument("--obs", action="store_true", help="also read donor-level obs columns of the h5ad files (srun)")
    a = ap.parse_args(argv)
    db = Path(a.db) if a.db else cfg.STORE_DB
    if db.is_file():
        datasets, organisms = store_datasets(db)
    else:
        datasets = sorted(f.name[:-len("_donors.tsv")] for f in cfg.HARMONISED.glob("*_donors.tsv"))
        organisms = {}
    meta = read_meta(a.meta or meta_file())
    t = build(datasets, cfg.HARMONISED, meta, organisms, read_inventory_models(), obs=a.obs,
              enriched=set(cfg.RATING.get("enriched_sort", [])))
    out = write(t, a.out or cfg.RESULTS / "datasets_report")
    flagged = t["meta"][t["meta"].comp_flag.fillna("").ne("")]
    print(f"datasets-report: {len(datasets)} datasets ({sum(d in meta for d in datasets)} with curated metadata), "
          f"{len(t['profiles'])} composition profiles, {len(flagged)} flagged -> {out}")
    return 0


# ---- atlas
def atlas_data(db, public=False):
    """The report's tables for the Datasets pages ({} when `oktopy datasets-report` has not run). Public builds keep
    the datasets of the store that are public, and drop every row or pair touching another dataset."""
    d = out_dir()
    if not (d / "meta.tsv").is_file():
        return {}
    con = sqlite3.connect(db)
    keep = {r[0] for r in con.execute("SELECT dataset FROM dataset")}
    con.close()
    if public:
        keep = {x for x in keep if cfg.is_public(x)}

    def rd(name):
        f = d / f"{name}.tsv"
        return pd.read_csv(f, sep="\t", dtype={"year": str, "pmid": str}) if f.is_file() and f.stat().st_size else pd.DataFrame()

    meta = rd("meta")
    meta = meta[meta.dataset.isin(keep)]
    comp, compl, sim, prof = rd("composition"), rd("completeness"), rd("similarity"), rd("profiles")
    comp = comp[comp.dataset.isin(keep)] if len(comp) else comp
    compl = compl[compl.dataset.isin(keep)] if len(compl) else compl
    prof = prof[prof.dataset.isin(keep)] if len(prof) else prof
    if len(sim):
        ok = set(prof.profile) if len(prof) else set()
        sim = sim[sim.a.isin(ok) & sim.b.isin(ok)]
    from oktopy.atlas import recs
    out = {"meta": recs(meta, 3), "complete": recs(compl, 3), "comp": recs(comp, 4), "sim": recs(sim, 3),
           "prof": recs(prof), "labels": FIELD_LABEL}
    return {"dsr": out}


if __name__ == "__main__":
    sys.exit(main())
