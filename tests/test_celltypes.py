"""oktopy celltypes on the worked example's synthetic nuclei: the report's schema, DEGs that are the planted markers,
a confusion matrix that agrees with the labels, the Leiden case, and the atlas readers with a folder override."""
import json
import os
import sys
from pathlib import Path

import pandas as pd
import pytest

pytest.importorskip("scanpy")

from oktopy import config as cfg  # noqa: E402


def synthetic(dataset, seed=1):
    sys.path.insert(0, str(Path(os.environ["OKTOPY_PROJECT"]) / "src"))
    from example_claims.build import _synthetic
    a = _synthetic.make(dataset, regions=["front"], n_case=4, n_control=4, seed=seed, cells_per_unit=120)
    return a, _synthetic.MARKERS


@pytest.fixture(scope="module")
def reports(tmp_path_factory):
    from oktopy import celltypes as ct
    harm = tmp_path_factory.mktemp("harmonised")
    out = tmp_path_factory.mktemp("out")
    a, markers = synthetic("toy")
    a.write_h5ad(harm / "toy.h5ad")
    b, _ = synthetic("toyleiden", seed=2)
    b.obs["author_cell_type"] = "leiden_" + b.obs.cell_class.map({c: str(i) for i, c in enumerate(markers)})
    b.write_h5ad(harm / "toyleiden.h5ad")
    old = cfg.HARMONISED
    cfg.HARMONISED = harm
    try:
        assert ct.main(["toy", "toyleiden", "--out", str(out)]) == 0
        assert ct.run("toy", out) == "skipped"  # done already
    finally:
        cfg.HARMONISED = old
    return out, markers


def test_report_schema_and_degs(reports):
    out, markers = reports
    t = json.loads((out / "celltypes" / "toy.json").read_text())
    assert t["classes"] == ["Epithelial", "Immune", "Fibroblast", "Endothelial"]  # config/harmonise.toml order
    n, g = len(t["classes"]), len(t["genes"])
    assert g and all(len(r) == g for k in ("mean", "frac", "z") for r in t[k]) and len(t["mean"]) == n
    # the planted markers come out as each class's DEGs, with positive fold changes and pct in > pct out
    for c in t["classes"]:
        got = [r[0] for r in t["degs"][c]]
        assert set(got) & set(markers[c]), (c, got)
        assert all(r[1] > 0 and r[2] > r[3] for r in t["degs"][c])
        assert all(t["gene_class"][x] == c for x in got)
    a = t["annotation"]
    assert a["kind"] == "author" and a["has_author_labels"] and a["n_author_labels"] == 4
    assert sorted(m[0] for m in a["mapping"]) == ["Endo", "Epi", "Fib", "Imm"]
    cm = a["confusion"]
    assert cm["rows"] == t["classes"] and len(cm["frac"]) == n
    assert min(cm["agree"]) > 0.9 and a["marker_check"]["value"] > 0.9 and not a["flagged"]
    assert all(abs(sum(r) - 1) < 0.01 for r in cm["frac"])


def test_umap_codes(reports):
    out, _ = reports
    u = json.loads((out / "umaps" / "toy.json").read_text())
    k = len(u["x"])
    assert k == len(u["y"]) == len(u["c"]) == len(u["a"]) == len(u["d"]) == len(u["o"]) == len(u["s"])
    assert set(u["sex"]) <= {"F", "M"} and max(u["s"]) < len(u["sex"]) and max(u["o"]) < len(u["donors"])
    assert u["source"].startswith("computed") and 0 <= min(u["x"]) and max(u["x"]) <= 1000


def test_leiden_dataset_says_no_author_labels(reports):
    out, _ = reports
    a = json.loads((out / "celltypes" / "toyleiden.json").read_text())["annotation"]
    assert a["kind"] == "leiden" and not a["has_author_labels"] and a["n_author_labels"] == 0 and a["n_clusters"] == 4
    assert "Leiden" in a["method"] and "consistency" in a["marker_check"]["text"]


def test_atlas_reads_the_override_folder(reports, monkeypatch):
    from oktopy import atlas, celltypes as ct
    out, _ = reports
    ds = pd.DataFrame({"dataset": ["toy", "toyleiden", "missing"]})
    assert atlas.celltypes_data(ds) == {} or "toy" not in atlas.celltypes_data(ds).get("celltypes", {})
    monkeypatch.setenv("OKTOPY_CELLTYPES_DIR", str(out))
    assert ct.source_dir() == out
    c = atlas.celltypes_data(ds)["celltypes"]
    u = atlas.umaps_data(ds, n=500)["umaps"]
    assert set(c) == set(u) == {"toy", "toyleiden"}
    assert len(u["toy"]["x"]) <= 500 and u["toy"]["sex"] and len(u["toy"]["s"]) == len(u["toy"]["x"])
    assert ct.atlas_data(None) == {}
