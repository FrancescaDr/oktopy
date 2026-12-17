"""oktopy translation (0.10): human findings that hold, checked in each animal model kept apart. A synthetic store with
two human claims, a human statement, a survey findings.tsv and a DE cache; two mouse models (bleomycin with two
datasets, silica with one). Plus the worked example project, which has no animal data: nothing to compare, no page."""
import gzip
import sqlite3
import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from oktopy import orthology, translation  # noqa: E402

CONFIG = {"groups": {"by": {"species": "species", "model": "model"},
                     "labels": {"model": {"bleo": "mouse: bleomycin", "silica": "mouse: silica"}}},
          "tests": {"cross_species": {"contrasts": {"IPF_vs_control": ["bleo_vs_control", "silica_vs_control"]}}}}


def _store(db):
    con = sqlite3.connect(db)
    pd.DataFrame({"dataset": ["hs1", "b1", "b2", "s1"],
                  "organism": ["Homo sapiens", "Mus musculus", "Mus musculus", "Mus musculus"]}).to_sql("dataset", con)
    pd.DataFrame({"claim_id": ["h-C01", "h-C02", "h-C03", "m-C01"], "organisms": ["human", "human", "human", "mouse"],
                  "cell_types": ["AT2", "Macrophages", "AT1", "AT2"], "direction": ["down", "up", "down", "up"],
                  "statement": ["AT2 cells are lost", "SPP1 rises in macrophages", "AT1 cells are lost",
                                "mouse claim"],
                  "verdict": ["Supported", "Likely supported", "Inconclusive", "Supported"],
                  "certainty": ["High", "Moderate", "Low", "High"]}).to_sql("claim", con)
    rows = [  # claim, dataset, outcome, z (as signed by the test), template, contrast
        ("h-C01", "b1", "reproduced", -3.0, "composition_clr", "bleo_vs_control"),
        ("h-C01", "b2", "direction_only", -1.0, "composition_clr", "bleo_vs_control"),
        ("h-C01", "s1", "contradicted", 2.5, "composition_clr", "silica_vs_control"),
        ("h-C02", "b1", "not_reproduced", -0.5, "de_genes", "bleo_vs_control"),
        ("h-C02", "b2", "not_testable", None, "de_genes", "bleo_vs_control"),
        ("h-C03", "b1", "reproduced", -3.0, "composition_clr", "bleo_vs_control"),
        ("m-C01", "hs1", "reproduced", 3.0, "composition_clr", "IPF_vs_control")]
    pd.DataFrame([dict(claim_id=c, dataset=d, role="other_species", variant="", contrast=k, outcome=o, z=z,
                       effect=abs(z) / 5 if z else None, n_case=5, n_ref=5, template_used=t,
                       note="no region/class/contrast with enough units" if o == "not_testable" else "")
                  for c, d, o, z, t, k in rows]).to_sql("claim_dataset_species", con)
    pd.DataFrame({"claim_id": ["h-C01"], "facet": ["species"], "target": ["bleo_vs_control"],
                  "verdict": ["Supported"]}).to_sql("claim_rating_scope", con)
    pd.DataFrame({"statement_id": ["CS-1"], "short": ["epithelial loss"], "statement": ["Alveolar cells are lost"],
                  "verdict": ["supported"], "certainty": ["High"]}).to_sql("synthesis_statement", con)
    pd.DataFrame({"statement_id": ["CS-1", "CS-1"], "claim_id": ["h-C01", "h-C03"]}).to_sql("synthesis_member", con)
    con.close()


def _de(res, ds, cell, con, genes):
    d = res / "de_cache" / ds / "de"
    d.mkdir(parents=True, exist_ok=True)
    with gzip.open(d / f"lung__{translation.fname(cell)}__{con}.tsv.gz", "wt") as f:
        f.write("gene\tlogFC\tp\n" + "".join(f"{g}\t{lfc}\t{p}\n" for g, lfc, p in genes))
    log = res / "de_cache" / ds / "de_log.tsv"
    head = "" if log.exists() else "file\tregion\tcell_class\tcontrast\tn_case\tn_ref\n"
    with open(log, "a") as f:
        f.write(head + f"x\tlung\t{cell}\t{con}\t5\t5\n")


@pytest.fixture
def project(tmp_path, monkeypatch):
    db = tmp_path / "store.sqlite"
    _store(db)
    inv = tmp_path / "datasets.tsv"
    pd.DataFrame({"cohort": ["hs1", "b1", "b2", "s1"], "species": ["human", "mouse", "mouse", "mouse"],
                  "model": ["human: IPF", "bleo", "bleo", "silica"]}).to_csv(inv, sep="\t", index=False)
    res = tmp_path / "results"
    _de(res, "b1", "Macrophages", "bleo_vs_control", [("Spp1", 2.0, 1e-4), ("Mmp12", 1.0, 0.2)])
    _de(res, "b2", "Macrophages", "bleo_vs_control", [("Spp1", 1.5, 0.01), ("Mmp12", -0.2, 0.7)])
    _de(res, "s1", "Macrophages", "silica_vs_control", [("Spp1", -1.0, 0.01), ("Mmp12", 0.5, 0.4)])
    _de(res, "b1", "T cells", "bleo_vs_control", [("Cd3e", 1.8, 1e-3)])
    _de(res, "b2", "T cells", "bleo_vs_control", [("Cd3e", 1.2, 0.01)])
    (res / "survey").mkdir(parents=True)
    pd.DataFrame([
        dict(finding_id="S1", kind="de_gene", species="human", model="", cell_class="Macrophages", feature="SPP1",
             direction="up", verdict="Supported", certainty="High"),
        dict(finding_id="S2", kind="composition", species="human", model="", cell_class="AT2", feature="AT2",
             direction="down", verdict="Supported", certainty="Moderate"),
        dict(finding_id="S3", kind="composition", species="mouse", model="mouse: bleomycin", cell_class="AT2",
             feature="AT2", direction="down", verdict="Likely supported", certainty="Low"),
        dict(finding_id="S4", kind="de_gene", species="human", model="", cell_class="Macrophages", feature="FOO1",
             direction="up", verdict="Contradicted", certainty="Low"),
        dict(finding_id="S5", kind="de_gene", species="human", model="", cell_class="T cells", feature="CD3E",
             direction="up", verdict="Supported", certainty="High")]).to_csv(res / "survey" / "findings.tsv",
                                                                             sep="\t", index=False)
    orth = tmp_path / "orth.tsv"
    pd.DataFrame({"human": ["SPP1", "MMP12", "CD3E"], "mouse": ["Spp1", "Mmp12", "Cd3e"]}).to_csv(orth, sep="\t", index=False)
    monkeypatch.setattr(orthology, "_cs", lambda: {"orthology": str(orth)})
    orthology.pairs.cache_clear()
    yield db, inv, res, tmp_path
    orthology.pairs.cache_clear()


def test_wilson_and_combine():
    lo, hi = translation.wilson(5, 10)
    assert 0.23 < lo < 0.24 and 0.76 < hi < 0.77
    assert all(x != x for x in translation.wilson(0, 0))  # NaN pair
    assert translation.combine(1, 1, 0, 0) == "reproduced"
    assert translation.combine(0, 2, 1, 0) == "direction_only"
    assert translation.combine(1, 0, 0, 1) == "contradicted"
    assert translation.combine(0, 0, 2, 0) == "not_reproduced"
    assert translation.combine(0, 0, 0, 0) == "not_testable"


def test_translation_tables(project, monkeypatch):
    db, inv, res, tmp = project
    out = tmp / "out"
    fm, fid, best = translation.run(db, out, datasets_tsv=inv, results=res, config=CONFIG)
    for f in ("feature_model.tsv", "model_fidelity.tsv", "best_model.tsv"):
        assert (out / f).is_file()
    st = {(r.feature_id, r.model): r.status for r in fm.itertuples()}
    assert set(fm.model) == {"mouse: bleomycin", "mouse: silica"}  # never pooled as "mouse"
    assert "h-C03" not in set(fm.feature_id) and "m-C01" not in set(fm.feature_id)  # only human findings that hold
    assert st[("h-C01", "mouse: bleomycin")] == "reproduced"
    assert st[("h-C01", "mouse: silica")] == "contradicted"
    assert st[("h-C02", "mouse: bleomycin")] == "not_reproduced"
    assert st[("h-C02", "mouse: silica")] == "not_testable"
    r = fm[(fm.feature_id == "h-C01") & (fm.model == "mouse: bleomycin")].iloc[0]
    assert r.n_datasets == 2 and r.z > 0 and "Supported" in r.model_rating and r.group == "CS-1"
    assert st[("CS-1", "mouse: bleomycin")] == "reproduced"  # its holding member reproduces
    assert st[("S1", "mouse: bleomycin")] == "reproduced"  # Spp1 up in both bleomycin datasets
    assert st[("S1", "mouse: silica")] == "contradicted"  # Spp1 down, p 0.01
    assert st[("S2", "mouse: bleomycin")] == "reproduced" and st[("S2", "mouse: silica")] == "not_testable"
    assert "S4" not in set(fm.feature_id)  # a survey finding that does not hold is no feature
    # a class whose name has a space: the DE cache file is lung__T_cells__..., so it must still be read
    assert st[("S5", "mouse: bleomycin")] == "reproduced"
    a = fid[(fid.scope == "all") & (fid.model == "mouse: bleomycin")].iloc[0]
    assert a.n_testable == 5 and a.n_reproduced == 4 and 0 < a.lo < a.share_reproduced < a.hi <= 1
    b = best[best.feature_id == "h-C01"]
    assert list(b.model) == ["mouse: bleomycin"] and b["rank"].iloc[0] == 1
    # the atlas section reads the outputs from the override folder; human ratings untouched
    monkeypatch.setenv("OKTOPY_TRANSLATION_DIR", str(out))
    d = translation.atlas_data(db, public=True)["translation"]
    assert [m["model"] for m in d["models"]] == ["mouse: bleomycin", "mouse: silica"]
    assert d["cells"]["h-C01|mouse: silica"][0] == "contradicted"
    con = sqlite3.connect(db)
    assert pd.read_sql("SELECT verdict FROM claim WHERE claim_id='h-C01'", con).verdict[0] == "Supported"
    con.close()


def test_no_animal_data(store_db, tmp_path, monkeypatch):
    """The example project is human only: the command writes nothing and the page tab stays hidden."""
    assert translation.run(store_db, tmp_path / "t") is None
    assert not (tmp_path / "t").exists()
    monkeypatch.setenv("OKTOPY_TRANSLATION_DIR", str(tmp_path / "t"))
    assert translation.atlas_data(store_db) == {}


def test_page_file():
    js = (Path(translation.__file__).parent / "atlas" / "js" / "220_translation.js").read_text()
    assert 'navAdd("translation", "Models vs human", 130, !TR)' in js and "pages.translation" in js


def test_public_drops_model_of_removed_dataset(project, monkeypatch):
    """A public store without one of a model's datasets (a private dataset): that model is left out of the page whole,
    since its counts carry the removed dataset."""
    db, inv, res, tmp = project
    out = tmp / "out"
    translation.run(db, out, datasets_tsv=inv, results=res, config=CONFIG)
    con = sqlite3.connect(db)
    con.execute("DELETE FROM dataset WHERE dataset='b2'")
    con.commit()
    con.close()
    monkeypatch.setenv("OKTOPY_TRANSLATION_DIR", str(out))
    d = translation.atlas_data(db, public=True)["translation"]
    assert [m["model"] for m in d["models"]] == ["mouse: silica"]
    assert all(r["model"] == "mouse: silica" for r in d["fidelity"] + d["best"])
    assert len(translation.atlas_data(db, public=False)["translation"]["models"]) == 2


def test_public_statement_rows_count_only_public_claims(project, monkeypatch):
    """A statement row names and counts its member claims. In a public store without one member (a private paper's
    claim) the row is rebuilt from the claims left: the removed claim is neither listed nor counted."""
    db, inv, res, tmp = project
    out = tmp / "out"
    translation.run(db, out, datasets_tsv=inv, results=res, config=CONFIG)
    fm = pd.read_csv(out / "feature_model.tsv", sep="\t", dtype=str).fillna("")
    i = (fm.feature_id == "CS-1") & (fm.model == "mouse: bleomycin")
    fm.loc[i, "datasets"] = "h-C01;priv-C01"  # as a full run with a private member would have written it
    fm.loc[i, "n_datasets"] = "2"
    fm.to_csv(out / "feature_model.tsv", sep="\t", index=False)
    monkeypatch.setenv("OKTOPY_TRANSLATION_DIR", str(out))
    d = translation.atlas_data(db, public=True)["translation"]
    c = d["cells"]["CS-1|mouse: bleomycin"]
    assert c[0] == "reproduced" and c[1] == 1 and c[7] == "h-C01"
    assert "priv-C01" not in repr(d)
    assert translation.atlas_data(db, public=False)["translation"]["cells"]["CS-1|mouse: bleomycin"][7] == \
        "h-C01;priv-C01"  # the owner page reads the run as it is
