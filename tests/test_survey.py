"""oktopy survey on synthetic data with planted effects (the worked example's simulator): the planted composition shift,
the planted DE genes and an interferon module must come out as supported findings; the rating rule and the atlas data."""
import importlib.util
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from oktopy import survey

ad = pytest.importorskip("anndata")
SYN = Path(survey.__file__).parent / "example" / "src" / "{{package}}" / "build" / "_synthetic.py"
CON = "case_vs_control"


def _synthetic():
    spec = importlib.util.spec_from_file_location("_synthetic_survey", SYN)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def _de(counts, units):
    """A stand-in for the edgeR cache: Welch t-test on log2 CPM, case vs control."""
    from scipy import stats
    lg = np.log2(counts.div(counts.sum(0), axis=1) * 1e6 + 1)
    a, r = lg.loc[:, units.loc[lg.columns, CON].eq("case").values], lg.loc[:, units.loc[lg.columns, CON].eq("ref").values]
    p = stats.ttest_ind(a, r, axis=1, equal_var=False).pvalue
    t = pd.DataFrame({"gene": lg.index, "logFC": a.mean(1).values - r.mean(1).values, "p": p}).dropna()
    t["padj"] = stats.false_discovery_control(t.p.values)
    return t


def _project(root, n=3):
    syn = _synthetic()
    (root / "config").mkdir(parents=True)
    (root / "inventory").mkdir()
    (root / "config" / "contrasts.toml").write_text(
        '[stage]\nname = "stage"\ncolumns = ["stage"]\ngroup_column = "disease"\nzero_group = "control"\ncontrast = "stage"\n\n'
        f'[contrasts.{CON}]\ncase = {{ disease = "case" }}\nref = {{ disease = "control" }}\n')
    dsets = [f"syn{i}" for i in range(1, n + 1)]
    pd.DataFrame({"dataset": dsets, "species": "human", "model": "human: example disease"}).to_csv(
        root / "inventory" / "datasets.tsv", sep="\t", index=False)
    de_root, pb_root = root / "results" / "de_cache", root / "harmonised" / "pseudobulk"
    pb_root.mkdir(parents=True)
    for i, ds in enumerate(dsets):
        a = syn.make(ds, ["front"], 9, 9, seed=11 + i, cells_per_unit=400)
        o = a.obs
        o["unit"] = o.donor.astype(str) + "|" + o.region.astype(str)
        key = o.unit + "|" + o.cell_class.astype(str)
        codes, uniq = pd.factorize(key)
        import scipy.sparse as sp
        ind = sp.csr_matrix((np.ones(len(codes)), (codes, np.arange(len(codes)))), shape=(len(uniq), len(codes)))
        X = (ind @ a.X).toarray()
        first = o.groupby(key, sort=False).first().loc[uniq]
        pobs = first[["dataset", "donor", "region", "disease", "sex", "age", "stage", "cell_class"]].copy()
        pobs["n_cells"] = np.bincount(codes)
        pobs.index = list(uniq)
        ad.AnnData(X.astype(np.float32), obs=pobs, var=a.var.copy()).write_h5ad(pb_root / f"{ds}.h5ad")
        inp = de_root / ds / "input"
        (de_root / ds / "de").mkdir(parents=True)
        inp.mkdir(parents=True)
        units = pobs.assign(unit=pobs.donor + "|" + pobs.region).drop_duplicates("unit").set_index("unit")
        units = units[["dataset", "donor", "region", "disease", "sex", "age", "stage"]].assign(species="human")
        units[CON] = np.where(units.disease.eq("case"), "case", "ref")
        units.to_csv(inp / "units.tsv", sep="\t")
        man, log = [], []
        for cls in sorted(pobs.cell_class.unique()):
            m = pobs.cell_class.eq(cls).values
            df = pd.DataFrame(X[m].T.astype(np.int64), index=a.var_names, columns=(pobs.donor + "|" + pobs.region)[m])
            df = df[(df > 0).sum(1) >= 3]
            f = f"front__{cls}.csv.gz"
            df.to_csv(inp / f)
            man.append({"dataset": ds, "region": "front", "cell_class": cls, "file": f, "contrast": CON})
            _de(df, units).to_csv(de_root / ds / "de" / f"front__{cls}__{CON}.tsv.gz", sep="\t", index=False)
            g = units.loc[df.columns, CON]
            log.append({"file": f, "region": "front", "cell_class": cls, "contrast": CON,
                        "n_case": int(g.eq("case").sum()), "n_ref": int(g.eq("ref").sum())})
        pd.DataFrame(man).to_csv(inp / "manifest.tsv", sep="\t", index=False)
        pd.DataFrame(log).to_csv(de_root / ds / "de_log.tsv", sep="\t", index=False)
    return dsets, de_root, pb_root


OVER = {"module_min_size": 5, "module_genes": 300, "module_min_dataset_genes": 50, "module_min_units": 10,
        "module_min_corr": 0.3, "enriched_sort": [], "exclude_classes": []}


@pytest.fixture(scope="module")
def surveyed(tmp_path_factory):
    root = tmp_path_factory.mktemp("survey")
    dsets, de_root, pb_root = _project(root)
    out = root / "results" / "survey"
    tabs = survey.run(dsets, out, de_root=de_root, pb_root=pb_root, repo=root, over=OVER, log=lambda *a: None)
    return out, tabs


def test_contract_columns(surveyed):
    out, _ = surveyed
    f = pd.read_csv(out / "findings.tsv", sep="\t")
    assert list(f.columns[:17]) == ["finding_id", "kind", "species", "model", "cell_class", "region", "feature",
                                    "direction", "k_datasets", "k_same_direction", "effect", "se", "fdr", "i2",
                                    "genes", "verdict", "certainty"]
    assert f.finding_id.is_unique
    assert set(f.kind) <= {"composition", "de_gene", "module"}
    for name in ("composition", "de_consensus", "modules", "module_info", "module_meta"):
        assert (out / f"{name}.tsv").exists(), name
    assert list(pd.read_csv(out / "modules.tsv", sep="\t").columns[:3]) == ["module_id", "gene", "weight"]


def test_planted_composition(surveyed):
    out, _ = surveyed
    f = pd.read_csv(out / "findings.tsv", sep="\t")
    c = f[f.kind.eq("composition")].set_index("cell_class")
    assert c.loc["Immune", "direction"] == "up" and c.loc["Immune", "verdict"] == "Supported"
    assert c.loc["Immune", "k_datasets"] == 3 and c.loc["Immune", "k_same_direction"] == 3
    assert c.loc["Epithelial", "direction"] == "down" and c.loc["Epithelial", "verdict"] == "Supported"


def test_planted_de(surveyed):
    out, _ = surveyed
    f = pd.read_csv(out / "findings.tsv", sep="\t")
    d = f[f.kind.eq("de_gene")].set_index(["cell_class", "feature"])
    assert d.loc[("Immune", "SPP1"), "direction"] == "up" and d.loc[("Immune", "SPP1"), "verdict"] == "Supported"
    assert d.loc[("Endothelial", "HIF1A"), "direction"] == "down"
    assert d.loc[("Endothelial", "HIF1A"), "verdict"] == "Supported"
    ifn = [g for g in ("IFI6", "ISG15", "MX1", "OAS1", "IFIT3") if ("Epithelial", g) in d.index]
    assert len(ifn) >= 3
    # filler genes carry no effect: few of them are called
    filler = [g for c, g in d.index if str(g).startswith("GENE") and d.loc[(c, g), "verdict"] == "Supported"]
    assert len(filler) < 0.05 * 600 * 4


def test_planted_module(surveyed):
    out, _ = surveyed
    info = pd.read_csv(out / "module_info.tsv", sep="\t")
    genes = pd.read_csv(out / "modules.tsv", sep="\t")
    mm = pd.read_csv(out / "module_meta.tsv", sep="\t")
    ifn = {"IFI6", "ISG15", "MX1", "OAS1", "IFIT3"}
    hit = [m for m, g in genes.groupby("module_id") if len(ifn & set(g.gene)) >= 3]
    assert hit, info.to_string()
    m = hit[0]
    assert info.set_index("module_id").loc[m, "cell_class"] == "Epithelial"
    r = mm[(mm.module_id == m) & (mm.factor == CON)].iloc[0]
    assert r.est > 0 and r.verdict == "Supported"


def test_atlas_data(surveyed):
    out, _ = surveyed
    d = survey.atlas_data(None, False, d=out)["survey"]
    assert d["groups"] == [{"species": "human", "model": "", "region": "front", "contrast": CON}]
    assert d["comp"]["cell_class"] and d["de"]["gene"] and d["modules"]
    assert survey.atlas_data(None, False, d=out / "missing") == {}


def test_rate_rule():
    o = survey.opts({})
    assert survey.rate(3, 3, 0.001, 0.1, o) == ("Supported", "High")
    assert survey.rate(2, 2, 0.001, 0.1, o) == ("Supported", "Moderate")
    assert survey.rate(4, 4, 0.001, 0.8, o) == ("Supported", "Low")       # I2 > 0.5 and > 0.75
    assert survey.rate(4, 2, 0.001, 0.3, o) == ("Partly supported", "Low")  # half agree, partial
    assert survey.rate(3, 3, 0.1, 0.0, o) == ("Partly supported", "Moderate")
    assert survey.rate(3, 2, 0.5, 0.0, o)[0] == "Inconclusive"
    assert survey.rate(1, 1, 0.001, 0.0, o) == ("Untested", "Very low")


def test_never_pools_mouse_models(tmp_path):
    info = pd.DataFrame({"species": ["mouse", "mouse", "human"], "model": ["mouse: bleomycin", "mouse: silica", "human: IPF"]},
                        index=["a", "b", "c"])
    g = {d: survey.group_of(d, info, None, None) for d in info.index}
    assert g["a"] != g["b"] and g["c"] == ("human", "")
    assert survey.model_slug(*g["a"]) == "mouse-bleomycin"


def test_de_findings_are_capped():
    """findings.tsv keeps only Supported genes seen in enough datasets, the strongest per group: a genome-wide
    meta-analysis would otherwise hand translation and repurpose tens of thousands of gene findings."""
    o = survey.opts({"findings_top": 2, "findings_min_k": 3})
    rows = []
    for i in range(10):
        rows.append({"finding_id": f"g{i}", "kind": "de_gene", "species": "human", "model": "", "cell_class": "Immune",
                     "region": "lung", "feature": f"G{i}", "direction": "up", "k_datasets": 4, "k_same_direction": 4,
                     "effect": 1.0, "se": 1.0 / (i + 1), "fdr": 0.001, "i2": 0.0, "genes": "",
                     "verdict": "Supported", "certainty": "High", "contrast": "IPF", "label": ""})
    rows.append({**rows[0], "finding_id": "thin", "feature": "THIN", "k_datasets": 2, "k_same_direction": 2})
    rows.append({**rows[0], "finding_id": "weak", "feature": "WEAK", "verdict": "Partly supported"})
    rows.append({**rows[0], "finding_id": "down1", "feature": "G0", "direction": "down"})
    rows.append({**rows[0], "finding_id": "comp", "kind": "composition", "k_datasets": 1, "verdict": "Untested"})
    kept = survey.cap_de_findings(pd.DataFrame(rows, columns=survey.FINDING_COLUMNS), o)
    de = kept[kept.kind.eq("de_gene")]
    assert set(de.feature[de.direction.eq("up")]) == {"G9", "G8"}       # the two with the largest |effect / se|
    assert set(de.feature[de.direction.eq("down")]) == {"G0"}           # directions are capped apart
    assert "THIN" not in set(de.feature) and "WEAK" not in set(de.feature)
    assert set(kept.finding_id[kept.kind.ne("de_gene")]) == {"comp"}    # other kinds are never capped
    # a group with fewer datasets than findings_min_k keeps its genes
    small = pd.DataFrame([{**rows[0], "finding_id": "s1", "feature": "S1", "k_datasets": 2, "cell_class": "Rare"}],
                         columns=survey.FINDING_COLUMNS)
    assert len(survey.cap_de_findings(small, o)) == 1
