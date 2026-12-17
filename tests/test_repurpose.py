"""oktopy repurpose: targets from what holds, direction fit, scoring, categories, cache determinism and the public
switch. No network: every request goes to a fixture transport."""
import json
import sqlite3

import pandas as pd
import pytest

from oktopy import repurpose as rp


def _store(path):
    con = sqlite3.connect(path)
    pd.DataFrame([
        dict(claim_id="p-C1", paper="p", organisms="human", subject_kind="gene", subject="SPP1", direction="up",
             contrast="IPF_vs_control", genes="SPP1", verdict="Supported", certainty="High", k_cohorts=6,
             statement="SPP1 is higher in IPF macrophages"),
        dict(claim_id="p-C2", paper="p", organisms="human", subject_kind="cell_type", subject="AT1", direction="down",
             contrast="IPF_vs_control", genes="AGER", verdict="Likely supported", certainty="Moderate", k_cohorts=4,
             statement="AT1 cells are lost"),
        dict(claim_id="p-C3", paper="p", organisms="human", subject_kind="cell_state", subject="basaloid",
             direction="exists", contrast="within", genes="KRT17", verdict="Supported", certainty="High", k_cohorts=5,
             statement="basaloid cells express KRT17"),
        dict(claim_id="p-C4", paper="p", organisms="human", subject_kind="cell_state", subject="basaloid",
             direction="enriched", contrast="IPF_vs_control", genes="TP63", verdict="Supported", certainty="Moderate",
             k_cohorts=3, statement="basaloid cells are enriched"),
        dict(claim_id="p-C5", paper="p", organisms="human", subject_kind="gene", subject="MMP7", direction="up",
             contrast="IPF_vs_control", genes="MMP7", verdict="Contradicted", certainty="High", k_cohorts=5,
             statement="does not hold"),
        dict(claim_id="m-C1", paper="m", organisms="mouse", subject_kind="gene", subject="Col1a1", direction="up",
             contrast="bleo_vs_control", genes="Col1a1", verdict="Supported", certainty="High", k_cohorts=4,
             statement="mouse only"),
    ]).to_sql("claim", con, index=False)
    pd.DataFrame([dict(statement_id="CS-1", statement="s", short="macrophage genes", verdict="supported",
                       certainty="High")]).to_sql("synthesis_statement", con, index=False)
    pd.DataFrame([dict(statement_id="CS-1", claim_id="p-C1", stance="supporting", verdict="Supported",
                       certainty="High", stratum="h")]).to_sql("synthesis_member", con, index=False)
    con.close()
    return path


def _survey(path):
    pd.DataFrame([
        dict(finding_id="F1", kind="de_gene", species="human", model="", cell_class="Fibroblasts", region="lung",
             feature="CTHRC1", direction="up", k_datasets=5, k_same_direction=5, effect=1.2, se=0.2, fdr=1e-4, i2=0.1,
             genes="", verdict="Supported", certainty="Moderate"),
        dict(finding_id="F2", kind="composition", species="human", model="", cell_class="AT2", region="lung",
             feature="AT2", direction="down", k_datasets=5, k_same_direction=5, effect=-1, se=0.2, fdr=1e-4, i2=0.1,
             genes="", verdict="Supported", certainty="High"),
    ]).to_csv(path, sep="\t", index=False)
    return path


def _drug(did, name, stage, acts, parent=None):
    return {"id": did, "name": name, "drugType": "Small molecule", "maximumClinicalStage": stage,
            "parentMolecule": parent,
            "mechanismsOfAction": {"rows": [{"actionType": a, "mechanismOfAction": f"{g} {a.lower()}",
                                             "targets": [{"approvedSymbol": g}]} for g, a in acts]}}


ENS = {"SPP1": "ENSG1", "AGER": "ENSG2", "KRT17": "ENSG3", "TP63": "ENSG4", "CTHRC1": "ENSG5"}
TARGET_ROWS = {
    "ENSG1": [{"maxClinicalStage": "APPROVAL", "drug": _drug("CHEMBL1", "SPPIBLOCK", "APPROVAL", [("SPP1", "INHIBITOR")]),
               "diseases": [{"disease": {"id": "EFO_X", "name": "other disease"}}]},
              {"maxClinicalStage": "PHASE_2", "drug": _drug("CHEMBL2", "SPPAGON", "PHASE_2", [("SPP1", "AGONIST")]),
               "diseases": []}],
    "ENSG2": [{"maxClinicalStage": "PHASE_3", "drug": _drug("CHEMBL3S", "AGERUP SALT", "PHASE_3", [("AGER", "AGONIST")],
                                                           parent={"id": "CHEMBL3", "name": "AGERUP"}),
               "diseases": [{"disease": {"id": "EFO_D", "name": "the disease"}}]}],
    "ENSG5": [{"maxClinicalStage": "PHASE_1", "drug": _drug("CHEMBL5", "CTHMOD", "PHASE_1", [("CTHRC1", "BINDING AGENT")]),
               "diseases": []}],
}


def transport(calls):
    def t(method, url, body=None):
        calls.append(url)
        if "opentargets" in url:
            q = body["query"]
            if "mapIds" in q:
                terms = json.loads(q.split("queryTerms: ")[1].split(", entityNames")[0])
                return {"data": {"mapIds": {"mappings": [{"term": g, "hits": [{"id": ENS[g], "name": g}] if g in ENS else []}
                                                          for g in terms]}}}
            if "associatedTargets" in q:
                return {"data": {"disease": {"associatedTargets": {"rows": [{"target": {"id": "ENSG1"}, "score": 0.4}]}}}}
            if "disease(efoId" in q:
                return {"data": {"disease": {"id": "EFO_D", "name": "the disease", "descendants": [],
                                             "drugAndClinicalCandidates": {"rows": [
                                                 {"maxClinicalStage": "APPROVAL", "drug": _drug("CHEMBL9", "KNOWNDRUG", "APPROVAL", [("PDGFRB", "INHIBITOR")])}]}}}}
            out = {}
            import re
            for alias, ens in re.findall(r"(t\d+): target\(ensemblId: \"(\w+)\"\)", q):
                out[alias] = {"id": ens, "drugAndClinicalCandidates": {"rows": TARGET_ROWS.get(ens, [])},
                              "chemicalProbes": [{"id": "PROBE-K", "drugId": None, "mechanismOfAction": ["inhibitor"],
                                                  "isHighQuality": True}] if ens == "ENSG3" else []}
            return {"data": out}
        if "chembl" in url:
            return {"mechanisms": [{"action_type": "INHIBITOR", "mechanism_of_action": "x", "target_chembl_id": "T"}]}
        if "clinicaltrials" in url:
            hit = "sppiblock" in url
            return {"totalCount": 1 if hit else 0, "studies": [{"protocolSection": {
                "identificationModule": {"nctId": "NCT00000001", "briefTitle": "A trial"},
                "statusModule": {"overallStatus": "COMPLETED", "startDateStruct": {"date": "2020-01"}},
                "designModule": {"phases": ["PHASE2"]}, "conditionsModule": {"conditions": ["the disease"]}}}] if hit else []}
        if "europepmc" in url:
            return {"hitCount": 2, "resultList": {"result": [{"id": "1", "pmid": "1", "source": "MED", "title": "A paper",
                                                             "pubYear": "2021", "citedByCount": 3}]}}
        raise AssertionError(url)
    return t


def test_targets_from_what_holds(tmp_path):
    con = sqlite3.connect(_store(tmp_path / "s.sqlite"))
    items = rp.claim_items(con) + rp.statement_items(con) + rp.survey_items(_survey(tmp_path / "f.tsv"))
    t = rp.summarise_targets(items).set_index("gene")
    assert set(t.index) == {"SPP1", "AGER", "KRT17", "TP63", "CTHRC1"}  # not MMP7 (contradicted), not mouse, not composition
    assert t.loc["SPP1", "direction"] == "up" and t.loc["AGER", "direction"] == "down"
    assert t.loc["KRT17", "direction"] == "up"  # state marker takes the state's direction (p-C4)
    assert t.loc["SPP1", "n_statements"] == 1 and t.loc["CTHRC1", "n_findings"] == 1
    assert t.loc["SPP1", "evidence"] > t.loc["KRT17", "evidence"]  # direct expression claim beats an inherited marker


def test_direction_fit():
    assert rp.direction_fit("up", "INHIBITOR") == 1 and rp.direction_fit("down", "AGONIST") == 1
    assert rp.direction_fit("up", "AGONIST") == 0 and rp.direction_fit("down", "ANTAGONIST") == 0
    assert rp.direction_fit("up", "BINDING AGENT") == 0.5 and rp.direction_fit("unknown", "INHIBITOR") == 0.5


def test_run_scores_categories_and_cache(tmp_path, monkeypatch):
    db = _store(tmp_path / "s.sqlite")
    s = rp.settings(dict(efo="EFO_D", survey=str(_survey(tmp_path / "f.tsv"))))
    calls = []
    lk = rp.Lookup(tmp_path / "out" / "cache", delay=0, transport=transport(calls))
    cand, worsen, targets = rp.run(db, tmp_path / "out", s, lk=lk, log=lambda *a: None)
    c = cand.set_index("drug_id")
    assert c.loc["CHEMBL1", "category"] == "disease_trials"  # trial found on ClinicalTrials.gov
    assert c.loc["CHEMBL3", "category"] == "disease_trials" and c.loc["CHEMBL3", "drug"] == "Agerup"  # parent molecule
    assert c.loc["CHEMBL5", "direction_match"] == 0.5  # binding agent: unclear
    assert "CHEMBL2" in set(worsen.drug_id)  # agonist of a gene that rises: would worsen, not ranked
    assert "CHEMBL2" not in c.index
    assert c.loc["probe:PROBE-K", "category"] == "tool"
    for did, r in c.iterrows():
        assert abs(r.score - round(r.target_support * r.maturity * r.novelty, 4)) < 1e-3
    assert list(cand["rank"]) == list(range(1, len(cand) + 1))
    for f in ("targets.tsv", "candidates.tsv", "evidence.tsv", "trials.tsv", "known.tsv", "meta.json"):
        assert (tmp_path / "out" / f).is_file()
    known = pd.read_csv(tmp_path / "out" / "known.tsv", sep="\t")
    assert not known.reached.any() and "not among" in known.why_not[0]
    # second run offline from the cache: no transport calls, identical table
    lk2 = rp.Lookup(tmp_path / "out" / "cache", offline=True, transport=lambda *a: (_ for _ in ()).throw(AssertionError))
    cand2, _, _ = rp.run(db, tmp_path / "out", s, lk=lk2, log=lambda *a: None)
    assert lk2.misses == 0
    pd.testing.assert_frame_equal(cand.reset_index(drop=True), cand2.reset_index(drop=True))


def test_failed_service_is_left_empty(tmp_path):
    db = _store(tmp_path / "s.sqlite")
    calls = []
    ok = transport(calls)
    lk = rp.Lookup(tmp_path / "c", delay=0, transport=lambda m, u, b=None: None if "europepmc" in u else ok(m, u, b))
    cand, _, _ = rp.run(db, tmp_path / "o", rp.settings(dict(efo="EFO_D")), lk=lk, log=lambda *a: None)
    assert cand.papers_disease.isna().all() and "www.ebi.ac.uk" in lk.down
    assert not list((tmp_path / "c").glob("europepmc/*.json"))  # failures are not cached


def test_atlas_data_public_switch(tmp_path, monkeypatch):
    db = _store(tmp_path / "s.sqlite")
    lk = rp.Lookup(tmp_path / "out" / "cache", delay=0, transport=transport([]))
    rp.run(db, tmp_path / "out", rp.settings(dict(efo="EFO_D")), lk=lk, log=lambda *a: None)
    monkeypatch.setenv("OKTOPY_REPURPOSE_DIR", str(tmp_path / "out"))
    d = rp.atlas_data(db, public=False)["repurpose"]
    assert d["candidates"] and d["caveat"].startswith("Computational hypotheses for research, not treatment advice")
    assert rp.atlas_data(db, public=True) == {}  # owner-only by default
    monkeypatch.setattr(rp, "settings", lambda o=None: {"public": True})
    assert rp.atlas_data(db, public=True)["repurpose"]["candidates"]
    monkeypatch.setenv("OKTOPY_REPURPOSE_DIR", str(tmp_path / "nothing"))
    assert rp.atlas_data(db, public=False) == {}


def test_more_targets_score_strictly_higher():
    """A drug on three supported targets beats one on a single target of the same strength, and neither reaches 1."""
    targets = pd.DataFrame([{"gene": "A", "direction": "up", "evidence": 0.9},
                            {"gene": "B", "direction": "up", "evidence": 0.9},
                            {"gene": "C", "direction": "up", "evidence": 0.9}])
    edges = pd.DataFrame([{"drug_id": "D1", "gene": "A", "action": "INHIBITOR"},
                          {"drug_id": "D1", "gene": "B", "action": "INHIBITOR"},
                          {"drug_id": "D1", "gene": "C", "action": "INHIBITOR"},
                          {"drug_id": "D2", "gene": "A", "action": "INHIBITOR"}])
    drugs = {d: {"drug": d, "drug_type": "Small molecule", "stage": "PHASE_2", "disease_rows": set(),
                 "mechanism": set(), "indications": set()} for d in ("D1", "D2")}
    cand, _ = rp.score_drugs(edges, drugs, targets)
    assert list(cand.drug_id) == ["D1", "D2"]
    assert cand.iloc[0].score > cand.iloc[1].score  # three targets beat one; the score no longer saturates
    assert cand.iloc[0].support_sum > cand.iloc[1].support_sum
    assert cand.target_support.max() < 1.0
    assert list(cand["rank"]) == [1, 2]


def test_evidence_does_not_saturate_and_rises_with_independent_sources():
    """One Supported / High item of a single gene used to reach E = 1 and pin every later item out of the score."""
    def item(ref, source, w=1.0):
        return dict(gene="G", direction="up", weight=w, kind="finding", ref=ref, source=source, basis="survey_gene",
                    verdict="Supported", certainty="High", k=None, text=ref)
    one = rp.summarise_targets([item("f1", "survey:de_gene")]).iloc[0]
    same = rp.summarise_targets([item("f1", "survey:de_gene"), item("f2", "survey:de_gene")]).iloc[0]
    two = rp.summarise_targets([item("f1", "survey:de_gene"), item("c1", "paper:p1")]).iloc[0]
    assert one.evidence < 1.0 and two.evidence < 1.0                 # bounded: nothing reaches the ceiling
    assert one.evidence < same.evidence < two.evidence               # more items help, a second source helps more
    assert one.n_sources == same.n_sources == 1 and two.n_sources == 2


def test_a_promiscuous_target_is_tempered():
    """A target with dozens of interchangeable ligands is worth less to any one of them."""
    assert rp.selectivity(0) == rp.selectivity(rp.DRUGS_REF) == 1.0
    assert rp.selectivity(4 * rp.DRUGS_REF) == pytest.approx(0.5)
