"""oktopy 0.10.0: study timeline (new or repeat, contribution, saturation) and blind spots (oktopy.timeline)."""
import json

import pandas as pd

from oktopy import timeline as tl


def claim(cid, paper, cells="AT2", genes="", direction="up", ctype="de_gene", subject="AT2", kind="cell_type",
          verdict="Supported", certainty="High"):
    c = dict(claim_id=cid, paper=paper, cell_types=cells, genes=genes, direction=direction, claim_type=ctype,
             subject=subject, subject_kind=kind, organisms="human", verdict=verdict, certainty=certainty)
    c["f"] = tl.features(c)
    return c


def ctx(curated=None, stance=None):
    return dict(curated=curated or {}, rel_same=set(), rel_contra=set(), stance=stance or {})


DATES = {"a2019": (2019, 3, 0), "b2020": (2020, 7, 8), "c2020": (2020, 7, 8), "d2021": (2021, 0, 0)}


def test_dates_parse_and_compare():
    assert tl.parse_date("2020-07-08") == (2020, 7, 8) and tl.parse_date("2020") == (2020, 0, 0)
    assert tl.cmp_dates((2020, 7, 8), (2020, 7, 8)) == 0
    assert tl.cmp_dates((2020, 0, 0), (2020, 7, 8)) == 0  # year only: concurrent with any date that year
    assert tl.cmp_dates((2019, 3, 0), (2020, 1, 1)) == -1
    assert tl.fmt_date((2019, 3, 0)) == "2019-03"


def test_new_repeat_codiscovered_and_contradiction():
    cl = [claim("a-1", "a2019", genes="SPP1"),
          claim("b-1", "b2020", genes="SPP1;MMP9"),                        # same feature, earlier paper: repeat
          claim("b-2", "b2020", genes="KRT17", verdict="Likely not"),      # new, does not hold
          claim("c-1", "c2020", genes="KRT17"),                            # same day as b: co-discovered
          claim("d-1", "d2021", genes="SPP1", direction="down"),           # opposite direction: contradicts a-1
          claim("d-2", "d2021", cells="AT1", ctype="composition", direction="down", verdict="Inconclusive")]
    rows, order = tl.novelty(cl, DATES, ctx())
    st = rows.set_index("claim_id").status.to_dict()
    assert order == ["a2019", "b2020", "c2020", "d2021"]
    assert st == {"a-1": "new", "b-1": "repeat", "b-2": "new", "c-1": "co_discovered", "d-1": "new", "d-2": "new"}
    r = rows.set_index("claim_id")
    assert r.loc["b-1", "repeat_of"] == "a-1" and r.loc["c-1", "co_with"] == "b-2"
    assert r.loc["d-1", "contradicts"] == "a-1;b-1"  # both earlier SPP1-up claims
    studies = tl.study_table(rows, order, DATES, {}).set_index("paper")
    assert studies.loc["b2020", "repeats"] == 1 and studies.loc["b2020", "repeats_confirmed"] == 1
    assert studies.loc["b2020", "novel_not_holding"] == 1 and studies.loc["b2020", "contribution"] == 0
    assert studies.loc["c2020", "contribution"] == 1.0  # co-discovered finding that holds, High certainty
    assert studies.loc["d2021", "contradictions"] == 1 and studies.loc["d2021", "overturned"] == 0
    assert list(studies.cum_findings) == [1, 2, 2, 4]  # the co-discovered finding is counted once


def test_curated_and_statement_rules():
    a, b = claim("a-1", "a2019", genes="X"), claim("b-1", "b2020", genes="Y", cells="AT1")
    assert tl.relate(b, a, ctx()) is None
    assert tl.relate(b, a, ctx(curated={("b-1", "a-1"): "equivalent"})) == "same"
    assert tl.relate(b, a, ctx(stance={"a-1": {"S1": "for"}, "b-1": {"S1": "for"}})) == "same"
    assert tl.relate(b, a, ctx(stance={"a-1": {"S1": "for"}, "b-1": {"S1": "against"}})) == "contra"
    c = claim("b-2", "b2020", genes="X")
    assert tl.relate(c, a, ctx()) == "same"
    assert tl.relate(c, a, ctx(curated={("b-2", "a-1"): "distinct"})) is None


def test_weights_and_outcomes():
    assert tl.weight("Supported", "High") == 1.0 and tl.weight("Partly supported", "Very low") == 0.125
    assert tl.weight("Inconclusive", "High") == 0 and tl.weight("Contradicted", "High") == 0
    assert [tl.outcome(v) for v in ("Likely supported", "Likely not", "Inconclusive", None)] == \
        ["holds", "not_holding", "unsettled", "untested"]


def test_trend_sign():
    st = pd.DataFrame({"paper": ["a", "b", "c"], "share_new_robust": [0.6, 0.4, 0.1]})
    t = tl.trend(st, {"a": (2018, 1, 1), "b": (2020, 1, 1), "c": (2022, 1, 1)})
    assert t["slope"] < 0 and "falling" in t["text"]


def test_example_project(store_db, tmp_path, monkeypatch):
    """The example project: build, write, and the atlas section read from $OKTOPY_TIMELINE_DIR."""
    out = tmp_path / "tl"
    assert tl.main(["--db", str(store_db), "--out", str(out)]) == 0
    for f in ("studies.tsv", "claims.tsv", "coverage.tsv", "wanted.tsv", "timeline.json", "timeline_public.json"):
        assert (out / f).is_file(), f
    page = json.loads((out / "timeline.json").read_text())
    papers = {s["paper"] for t in page["tracks"] for s in t["studies"]}
    assert {"smith2024", "jones2025"} <= papers
    first = page["tracks"][0]["studies"]
    assert first[0]["published"] <= first[-1]["published"]  # time order
    assert all(s["contribution"] == 0 for t in page["tracks"] for s in t["studies"])  # every claim Untested
    monkeypatch.setenv("OKTOPY_TIMELINE_DIR", str(out))
    assert "timeline" in tl.atlas_data(store_db) and "timeline" in tl.atlas_data(store_db, public=True)
    monkeypatch.setenv("OKTOPY_TIMELINE_DIR", str(tmp_path / "none"))
    assert tl.atlas_data(store_db) == {}
