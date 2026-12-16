"""The atlas glossary (oktopy.glossary): every entry complete, cross-references valid, the terms the page links to
present, and a project's claims/glossary.tsv rewording or adding entries."""
from oktopy import glossary

LINKED = ["verdict", "certainty", "outcome", "support_score", "grade_downgrades", "risk_of_bias", "inconsistency",
          "indirectness", "imprecision", "dependence", "internal_replication", "cross_dataset", "informative_test",
          "pseudobulk", "donor_level", "region_scope", "model_scope", "consensus_statement", "untested_categories",
          "context_tests", "data_derived_finding", "starting_level", "robustness", "upgrade"] + \
    [f"outcome_{o}" for o in ("reproduced", "direction_only", "not_reproduced", "contradicted", "not_testable")] + \
    [f"verdict_{v}" for v in ("supported", "likely_supported", "partly_supported", "inconclusive", "no_effect",
                              "likely_not", "contradicted", "untested")]


def test_entries_complete():
    e = glossary.entries()
    assert set(LINKED) <= set(e)
    for k, v in e.items():
        assert all(isinstance(v[f], str) and v[f] for f in ("label", "group", "short", "definition", "computed",
                                                             "example")), k
        assert all(s in e for s in v["see"]), k


def test_project_tsv(tmp_path, monkeypatch):
    f = tmp_path / "glossary.tsv"
    f.write_text("term\tlabel\tshort\nverdict\t\tOur own words.\nniche\tNiche\tA neighbourhood of cells.\n")
    monkeypatch.setattr(glossary, "FILE", f)
    g = glossary.atlas_data(None)["glossary"]
    assert g["verdict"]["short"] == "Our own words." and g["verdict"]["label"] == "Verdict"
    assert g["niche"]["label"] == "Niche" and g["niche"]["group"] == "Project terms"
