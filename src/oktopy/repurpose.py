"""Drug candidates for the field's disease from the findings that hold up (oktopy 0.11.0, `oktopy repurpose`).

Computational hypotheses for research, not treatment advice. The scores are deterministic; no language model is used.

Targets come only from what holds:
  - human claims rated Supported / Likely supported / Partly supported that name genes (each gene with the claim's
    direction in disease; marker genes of a state or cell type take the direction of that state's change);
  - supported or partly supported consensus statements: the genes of their supporting member claims;
  - the claim-free survey (results/survey/findings.tsv, kinds de_gene and module) when present, findings rated
    Supported / Likely supported / Partly supported;
  - genetics, when the store has a `genetics` table or [repurpose] genetics names a TSV (gene, optional direction,
    source, weight).

Each evidence item has a weight: verdict (Supported 1, Likely supported 0.75, Partly supported 0.5) x certainty
(High 1, Moderate 0.8, Low 0.6, Very low 0.4) x basis (gene named in a disease-vs-control expression claim 1, gene of a
named gene set 0.6, marker of a state that rises or falls 0.5, marker of a state whose change comes from another claim
0.35, marker of a cell share change 0.3, consensus statement member 0.5, survey DE gene 1, survey module gene 0.5,
genetics 0.6) x specificity 1/sqrt(max(1, n_genes/3)) (a claim naming many genes says less about each). A target's
direction is the side with more weight (up in disease: an inhibitor or antagonist fits; down: an agonist or activator
fits).

Its evidence E rewards corroboration and never reaches 1 (0.11). Every item enters capped at ITEM_CAP x weight -- no
single observation is conclusive -- and the items on the target's side combine in two steps: within a source (the
paper of a claim, the consensus statement, the survey, a genetics source) by a noisy-or in which the i-th item counts
REPEAT_D ** i, because those are the same study read again; then across sources by a plain noisy-or, x the share of
weight on that side. One Supported / High item gives 0.70, two of one source 0.81, two sources 0.91, three 0.97.
Before 0.11 a single item of weight 1 (a one-gene expression claim or survey DE gene) pinned E at 1, where no further
evidence could move it and dozens of targets tied.

Lookups (raw responses cached under <out>/cache/, one JSON file per request, reused on every later run: a run is
deterministic given its cache; --refresh fetches again; --offline never touches the network):
  - Open Targets Platform GraphQL: gene symbol -> Ensembl id, each target's drugs and clinical candidates (mechanism of
    action and action type, maximum clinical stage, indications) and chemical probes (tool compounds), the disease's
    association score for each target, the disease's own drugs and clinical candidates (the clinic check);
  - ChEMBL REST: the mechanism (action type) of a candidate when Open Targets gives none for its target;
  - ClinicalTrials.gov API v2: trials of the drug in the disease (count, phases, status, NCT ids);
  - Europe PMC REST: papers on the drug and the disease, and on the drug, the target and the disease's models.

Score of a candidate drug = S x M x N:
  S  target support: each fitting target contributes q = E x d x s, with d = 1 when the action type fits the target's
     direction, 0.5 when the action type is unclear (binding agent, modulator, unknown) or the target's direction is
     unknown, and s = 1/sqrt(max(1, n_drugs/DRUGS_REF)) the target's selectivity (a target with dozens of
     interchangeable ligands says less about any one of them). The targets are sorted by q and combined as a noisy-or
     in which the i-th counts TARGET_D ** i, so every further target raises S by less than the one before and S stays
     below 1; a target where the action would push the wrong way (an inhibitor of a gene that falls in disease) is a
     "would worsen" flag and adds nothing; a drug with only such targets is listed apart;
  M  clinical maturity from the drug's highest stage anywhere: approved / phase 4 1.0, phase 3 0.8, phase 2/3 0.7,
     phase 2 0.6, phase 1/2 0.5, phase 1 0.4, early phase 1 0.3, withdrawn 0.3, tool compound 0.2;
  N  novelty for this disease: approved for it 0.5, trialled in it 0.6, papers on drug and disease (>= 5) but no
     trial 0.8, otherwise 1.0.
Trials and papers are looked up for the `lookup_top` candidates by S x M (default 80); the rest keep N from Open Targets.

Categories: approved for this disease; in trials for this disease; approved for another indication (repurposing);
clinical-stage elsewhere; tool compound.

Config ([repurpose] in config/project.toml, all optional except efo):
  efo           the disease's EFO / MONDO id in Open Targets (lung IPF: "EFO_0000768")
  related_efo   other ids that count as this disease (e.g. ["MONDO_0002771", "MONDO_0015925"])
  disease_terms names for ClinicalTrials.gov and Europe PMC (default: the Open Targets disease name)
  model_terms   names of the disease's models for Europe PMC (default: disease_terms)
  species       claim organisms used (default ["human"])
  genetics      TSV of genetic targets (gene, direction, source, weight)
  lookup_top    candidates with trial and paper lookups (default 80)
  public        show the page in --public atlases (default false: owner-only until the owner has looked)

Outputs: results/repurpose/ (or --out DIR): targets.tsv, candidates.tsv, evidence.tsv, trials.tsv, known.tsv,
meta.json, cache/. The atlas reads them from results/repurpose, or from $OKTOPY_REPURPOSE_DIR when set (a check build
of outputs written elsewhere).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import sqlite3
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

import pandas as pd

from oktopy import config as cfg

CAVEAT = ("Computational hypotheses for research, not treatment advice. Candidates are ranked from re-tested published "
          "findings and public drug databases; none has been tested here.")
USER_AGENT = "oktopy-repurpose/0.11 (claim-replication engine; https://github.com/sergiomarco25/oktopy)"
OT_URL = "https://api.platform.opentargets.org/api/v4/graphql"
CHEMBL_URL = "https://www.ebi.ac.uk/chembl/api/data/mechanism.json"
CTGOV_URL = "https://clinicaltrials.gov/api/v2/studies"
EPMC_URL = "https://www.ebi.ac.uk/europepmc/webservices/rest/search"

VERDICT_W = {"supported": 1.0, "likely supported": 0.75, "partly supported": 0.5}
CERT_W = {"high": 1.0, "moderate": 0.8, "low": 0.6, "very low": 0.4, "": 0.4}
BASIS_W = {"expression": 1.0, "gene_set": 0.6, "state": 0.5, "state_marker": 0.35, "cell_share": 0.3,
           "statement": 0.5, "survey_gene": 1.0, "survey_module": 0.5, "genetics": 0.6}
UP = {"up", "enriched", "increased", "higher", "associated_pos", "expanded", "gained"}
DOWN = {"down", "depleted", "decreased", "lower", "associated_neg", "reduced", "lost"}
INHIBIT = {"INHIBITOR", "ANTAGONIST", "BLOCKER", "NEGATIVE ALLOSTERIC MODULATOR", "INVERSE AGONIST", "NEGATIVE MODULATOR",
           "ANTISENSE INHIBITOR", "RNAI INHIBITOR", "DEGRADER", "DISRUPTING AGENT", "ALLOSTERIC ANTAGONIST",
           "PROTEOLYTIC ENZYME", "HYDROLYTIC ENZYME", "SEQUESTERING AGENT", "CHELATING AGENT"}
ACTIVATE = {"AGONIST", "ACTIVATOR", "POSITIVE ALLOSTERIC MODULATOR", "PARTIAL AGONIST", "OPENER", "STABILISER",
            "POSITIVE MODULATOR", "RELEASING AGENT", "EXOGENOUS PROTEIN", "EXOGENOUS GENE", "SUBSTRATE"}
STAGE_M = {"APPROVAL": 1.0, "PHASE_4": 1.0, "PHASE_3": 0.8, "PHASE_2_3": 0.7, "PHASE_2": 0.6, "PHASE_1_2": 0.5,
           "PHASE_1": 0.4, "EARLY_PHASE_1": 0.3, "WITHDRAWAL": 0.3, "TOOL": 0.2}
STAGE_LABEL = {"APPROVAL": "approved", "PHASE_4": "phase 4", "PHASE_3": "phase 3", "PHASE_2_3": "phase 2/3",
               "PHASE_2": "phase 2", "PHASE_1_2": "phase 1/2", "PHASE_1": "phase 1", "EARLY_PHASE_1": "early phase 1",
               "WITHDRAWAL": "withdrawn", "TOOL": "tool compound"}
CATEGORIES = {"disease_approved": "Approved for this disease", "disease_trials": "In trials for this disease",
              "approved_elsewhere": "Approved for another indication", "clinical_elsewhere": "Clinical-stage elsewhere",
              "tool": "Tool compound"}
CAT_ORDER = list(CATEGORIES)
NOVELTY = {"disease_approved": 0.5, "disease_trials": 0.6, "papers": 0.8, "new": 1.0}
DISEASE_CONTRAST = re.compile(r"_vs_control$|_vs_healthy$|_vs_ctrl$", re.I)
# Scale constants of the score (0.11). Each is a cap or a discount, so every combination stays strictly below 1 and
# rises with every further independent observation; none of them depends on where an item came from.
ITEM_CAP = 0.7    # no single observation is conclusive: an item of weight w contributes at most ITEM_CAP * w
REPEAT_D = 0.5    # within one source, the i-th further item counts REPEAT_D ** i (the same study, re-read)
TARGET_D = 0.7    # for a drug, the i-th further target counts TARGET_D ** i (hitting more of them helps, less each time)
DRUGS_REF = 20    # a target with more than this many drugs is tempered: its ligands are interchangeable


def settings(overrides=None):
    s = dict(cfg.CONFIG.get("repurpose", {}) or {})
    s.update({k: v for k, v in (overrides or {}).items() if v not in (None, [], "")})
    s.setdefault("related_efo", [])
    s.setdefault("species", ["human"])
    s.setdefault("lookup_top", 80)
    s.setdefault("public", False)
    return s


def out_dir():
    env = os.environ.get("OKTOPY_REPURPOSE_DIR")
    return Path(env) if env else cfg.RESULTS / "repurpose"


# ------------------------------------------------------------------ targets from what holds
def _tables(con):
    return {r[0] for r in con.execute("select name from sqlite_master where type in ('table','view')")}


def _norm(v):
    return str(v or "").strip().lower()


def _dir(d):
    d = _norm(d)
    return "up" if d in UP else "down" if d in DOWN else None


def _genes(s):
    out = []
    for g in re.split(r"[;,\s]+", str(s or "")):
        g = g.strip()
        if g and g.upper() not in ("NA", "NAN", "NONE") and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9\-\.]*", g):
            out.append(g.upper())
    return list(dict.fromkeys(out))


def _spec(n):
    return 1.0 / math.sqrt(max(1.0, n / 3.0))


def claim_items(con, species=("human",)):
    """Evidence items from holding claims that name genes: gene, direction, weight, source."""
    if "claim" not in _tables(con):
        return []
    cl = pd.read_sql("select * from claim", con)
    if cl.empty:
        return []
    for c in ("organisms", "verdict", "certainty", "direction", "contrast", "subject", "subject_kind", "genes", "paper",
              "statement", "k_cohorts"):
        if c not in cl:
            cl[c] = None
    sp = set(species)
    cl = cl[cl.organisms.fillna("").map(lambda s: bool(set(x.strip() for x in s.split(";")) & sp))]
    hold = cl[cl.verdict.map(_norm).isin(VERDICT_W)].copy()
    # the direction of a state in disease, from holding claims about the same subject in a disease contrast
    state_dir = {}
    for _, r in hold.iterrows():
        d = _dir(r.direction)
        if d and DISEASE_CONTRAST.search(str(r.contrast or "")):
            for key in (_norm(r.subject), (r.paper, _norm(r.subject))):
                state_dir.setdefault(key, []).append(d)
    items = []
    for _, r in hold.iterrows():
        genes = _genes(r.genes)
        if not genes:
            continue
        d, kind = _dir(r.direction), _norm(r.subject_kind)
        disease = bool(DISEASE_CONTRAST.search(str(r.contrast or "")))
        if d and disease:
            basis = ("expression" if kind == "gene" else "gene_set" if kind == "gene_set"
                     else "cell_share" if kind == "cell_type" else "state")
        else:
            dirs = state_dir.get((r.paper, _norm(r.subject))) or state_dir.get(_norm(r.subject)) or []
            if not dirs or len(set(dirs)) > 1:
                continue
            d, basis = dirs[0], "state_marker"
        w = VERDICT_W[_norm(r.verdict)] * CERT_W.get(_norm(r.certainty), 0.4) * BASIS_W[basis] * _spec(len(genes))
        k = int(r.k_cohorts) if pd.notna(r.k_cohorts) else None
        for g in genes:
            items.append(dict(gene=g, direction=d, weight=round(w, 4), kind="claim", ref=r.claim_id, basis=basis,
                              source=f"paper:{r.paper or r.claim_id}", verdict=r.verdict, certainty=r.certainty,
                              k=k, text=r.statement))
    return items


def statement_items(con, species=("human",)):
    """Evidence items from supported consensus statements: the genes of their supporting member claims."""
    t = _tables(con)
    if "synthesis_statement" not in t or "synthesis_member" not in t or "claim" not in t:
        return []
    st = pd.read_sql("select * from synthesis_statement", con)
    mem = pd.read_sql("select * from synthesis_member", con)
    cl = pd.read_sql("select claim_id, organisms, genes, direction, contrast, subject, paper, verdict from claim", con)
    cl = cl.set_index("claim_id")
    sp = set(species)
    items = []
    for _, s in st.iterrows():
        v = _norm(s.verdict)
        if v not in VERDICT_W:
            continue
        w0 = VERDICT_W[v] * CERT_W.get(_norm(s.get("certainty")), 0.4) * BASIS_W["statement"]
        for _, m in mem[(mem.statement_id == s.statement_id) & (mem.stance.map(_norm) == "supporting")].iterrows():
            if m.claim_id not in cl.index:
                continue
            c = cl.loc[m.claim_id]
            if not set(x.strip() for x in str(c.organisms or "").split(";")) & sp:
                continue
            if _norm(m.verdict) not in VERDICT_W:
                continue
            d = _dir(c.direction)
            genes = _genes(c.genes)
            if not d or not genes:
                continue
            w = w0 * _spec(len(genes))
            for g in genes:
                items.append(dict(gene=g, direction=d, weight=round(w, 4), kind="statement", ref=s.statement_id,
                                  basis="statement", source=f"statement:{s.statement_id}", verdict=s.verdict,
                                  certainty=s.get("certainty"), k=None, text=s.get("short") or s.statement))
    return items


def survey_items(path, species=("human",)):
    """Evidence items from the claim-free survey (findings.tsv contract of 0.10)."""
    path = Path(path) if path else None
    if not path or not path.is_file():
        return []
    f = pd.read_csv(path, sep="\t")
    sp = set(species)
    items = []
    for _, r in f.iterrows():
        if _norm(r.get("species")) not in sp or _norm(r.get("verdict")) not in VERDICT_W:
            continue
        d = _dir(r.get("direction"))
        kind = _norm(r.get("kind"))
        if not d or kind not in ("de_gene", "module"):
            continue
        genes = _genes(r.get("feature")) if kind == "de_gene" else _genes(r.get("genes"))
        basis = "survey_gene" if kind == "de_gene" else "survey_module"
        w = VERDICT_W[_norm(r.verdict)] * CERT_W.get(_norm(r.get("certainty")), 0.4) * BASIS_W[basis] * _spec(len(genes))
        k = int(r.k_datasets) if pd.notna(r.get("k_datasets")) else None
        txt = f"{r.get('feature')} {d} in {r.get('cell_class')}" + (f" ({r.get('region')})" if pd.notna(r.get("region")) and r.get("region") else "")
        for g in genes:
            items.append(dict(gene=g, direction=d, weight=round(w, 4), kind="finding", ref=r.finding_id, basis=basis,
                              source=f"survey:{kind}", verdict=r.verdict, certainty=r.get("certainty"), k=k,
                              text=txt))
    return items


def genetics_items(con, path=None):
    frames = []
    if "genetics" in _tables(con):
        frames.append(pd.read_sql("select * from genetics", con))
    if path and Path(path).is_file():
        frames.append(pd.read_csv(path, sep="\t"))
    items = []
    for f in frames:
        for _, r in f.iterrows():
            g = _genes(r.get("gene"))
            if not g:
                continue
            w = BASIS_W["genetics"] * float(r.get("weight", 1) if pd.notna(r.get("weight", 1)) else 1)
            items.append(dict(gene=g[0], direction=_dir(r.get("direction")) or "unknown", weight=round(min(w, 1), 4),
                              kind="genetics", ref=str(r.get("source", "genetics")), basis="genetics",
                              source=f"genetics:{r.get('source', 'genetics')}", verdict="",
                              certainty="", k=None, text=str(r.get("source", "genetic association"))))
    return items


def noisy_or(ws):
    p = 1.0
    for w in ws:
        p *= 1 - max(0.0, min(1.0, w))
    return 1 - p


def discounted_or(ws, d):
    """Noisy-or over ws with the i-th largest discounted by d ** i. Every further term still raises the result, by
    less each time, and the result stays strictly below 1 whenever every term is."""
    p = 1.0
    for i, w in enumerate(sorted((max(0.0, min(1.0, float(w))) for w in ws), reverse=True)):
        p *= 1 - w * d ** i
    return 1 - p


def target_evidence(side):
    """E of one target from its items on the chosen side. Items of one source (a paper, a consensus statement, the
    survey, a genetics source) are the same study read again, so they combine with the REPEAT_D discount; sources
    combine as a plain noisy-or. Each item is capped at ITEM_CAP * weight, so no number of items ever reaches 1."""
    src = side["source"] if "source" in side else side["ref"]
    per_source = [discounted_or([ITEM_CAP * w for w in side.weight[src == k]], REPEAT_D)
                  for k in sorted(set(src.astype(str)))]
    return noisy_or(per_source)


def selectivity(n_drugs):
    """How much a target's evidence is worth to one of its drugs: a target with dozens of interchangeable ligands
    says less about any one of them. 1 up to DRUGS_REF drugs, then 1/sqrt(n / DRUGS_REF)."""
    n = float(n_drugs or 0)
    return 1.0 / math.sqrt(max(1.0, n / DRUGS_REF))


VORD = ["supported", "likely supported", "partly supported"]
CORD = ["high", "moderate", "low", "very low", ""]


def summarise_targets(items):
    """One row per gene: direction, evidence E, best verdict and certainty, counts, max k datasets."""
    if not items:
        return pd.DataFrame(columns=["gene", "direction", "evidence", "consistency", "n_sources", "best_verdict",
                                     "best_certainty", "k_datasets", "n_claims", "n_statements", "n_findings",
                                     "n_genetics", "sources"])
    ev = pd.DataFrame(items)
    if "source" not in ev:
        ev["source"] = ev["ref"]
    rows = []
    for g, e in ev.groupby("gene", sort=True):
        up, dn = e.weight[e.direction == "up"].sum(), e.weight[e.direction == "down"].sum()
        if up == 0 and dn == 0:
            d, cons, side = "unknown", 1.0, e
        else:
            d = "up" if up >= dn else "down"
            cons = max(up, dn) / (up + dn)
            side = e[e.direction.isin([d, "unknown"])]
        E = target_evidence(side) * cons
        vs = [_norm(v) for v in e.verdict if _norm(v) in VORD]
        cs = [_norm(c) if _norm(c) in CORD else "" for c in e.certainty.fillna("")]
        rows.append(dict(gene=g, direction=d, evidence=round(E, 4), consistency=round(cons, 3),
                         n_sources=int(side.source.astype(str).nunique()),
                         best_verdict=(min(vs, key=VORD.index).capitalize() if vs else ""),
                         best_certainty=(min(cs, key=CORD.index).capitalize() if any(cs) else ""),
                         k_datasets=int(e.k.dropna().max()) if e.k.notna().any() else None,
                         n_claims=int((e.kind == "claim").sum()), n_statements=int(e[e.kind == "statement"].ref.nunique()),
                         n_findings=int((e.kind == "finding").sum()), n_genetics=int((e.kind == "genetics").sum()),
                         sources=";".join(dict.fromkeys(e.ref.astype(str)))))
    return pd.DataFrame(rows).sort_values(["evidence", "gene"], ascending=[False, True]).reset_index(drop=True)


# ------------------------------------------------------------------ lookups (cached)
class Lookup:
    """Cached JSON requests. Every response is written to cache/<api>/<sha1 of the request>.json and read from there on
    later runs, so a run is deterministic given its cache. `transport(method, url, body) -> dict` does the network
    request (replaced by fixtures in the tests); offline=True never calls it (a missing entry gives None)."""

    def __init__(self, cache, offline=False, refresh=False, delay=0.34, transport=None):
        self.cache, self.offline, self.refresh, self.delay = Path(cache), offline, refresh, delay
        self.transport = transport or self._http
        self.calls, self.misses, self._last = 0, 0, {}
        self.fails, self.down = {}, set()  # consecutive failures per host; hosts given up on for this run

    def _http(self, method, url, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, data=data, method=method, headers={
            "User-Agent": USER_AGENT, "Accept": "application/json",
            **({"Content-Type": "application/json"} if data else {})})
        for attempt in range(3):
            try:
                with urllib.request.urlopen(req, timeout=90) as r:
                    return json.loads(r.read().decode())
            except Exception as e:  # noqa: BLE001  (network: retry with backoff, then give up on this request)
                code = getattr(e, "code", None)
                if code in (400, 404):
                    try:
                        return json.loads(e.read().decode())
                    except Exception:  # noqa: BLE001
                        return {"error": str(e)}
                time.sleep(2 * 2 ** attempt)
        return None

    def get(self, api, method, url, params=None, body=None):
        if params:
            url = url + "?" + urllib.parse.urlencode(params, doseq=True)
        key = hashlib.sha1(json.dumps([method, url, body], sort_keys=True).encode()).hexdigest()
        f = self.cache / api / f"{key}.json"
        if f.is_file() and not self.refresh:
            return json.loads(f.read_text())["response"]
        if self.offline:
            self.misses += 1
            return None
        host = urllib.parse.urlparse(url).netloc
        if host in self.down:
            self.misses += 1
            return None
        wait = self.delay - (time.time() - self._last.get(host, 0))
        if wait > 0:
            time.sleep(wait)
        resp = self.transport(method, url, body)
        self._last[host] = time.time()
        self.calls += 1
        bad = resp is None or (isinstance(resp, dict) and (resp.get("error") or resp.get("errCode")))
        self.fails[host] = self.fails.get(host, 0) + 1 if bad else 0
        if self.fails[host] >= 3:  # three failed requests in a row: skip this service for the rest of the run
            print(f"repurpose: {host} is not answering; its lookups are left empty (rerun later to fill them)",
                  file=sys.stderr)
            self.down.add(host)
        if resp is not None and not (isinstance(resp, dict) and (resp.get("error") or resp.get("errCode") or resp.get("errors"))):
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(json.dumps({"request": {"method": method, "url": url, "body": body}, "response": resp}))
        return resp

    def ot(self, query):
        r = self.get("opentargets", "POST", OT_URL, body={"query": query})
        return (r or {}).get("data") or {}


DRUG_FIELDS = ("id name drugType maximumClinicalStage parentMolecule { id name } "
               "mechanismsOfAction { rows { actionType mechanismOfAction targets { approvedSymbol } } }")


def map_genes(lk, genes, batch=50):
    """Gene symbol -> Ensembl id. The batches are sorted, so the cache keys do not depend on the order the targets
    came in (that order follows the evidence, which changes whenever the scoring does)."""
    out = {}
    genes = sorted(set(genes))
    for i in range(0, len(genes), batch):
        terms = json.dumps(genes[i:i + batch])
        d = lk.ot(f'{{ mapIds(queryTerms: {terms}, entityNames: ["target"]) {{ mappings {{ term hits {{ id name }} }} }} }}')
        for m in (d.get("mapIds") or {}).get("mappings", []):
            hit = next((h for h in m["hits"] if h["name"].upper() == m["term"].upper()), None)
            if hit:
                out[m["term"].upper()] = hit["id"]
    return out


def target_drugs(lk, ens, batch=8):
    """ensembl id -> {"drugs": rows, "probes": rows}."""
    ids = sorted(set(ens))
    out = {}
    for i in range(0, len(ids), batch):
        part = ids[i:i + batch]
        q = " ".join(f't{j}: target(ensemblId: "{e}") {{ id approvedSymbol drugAndClinicalCandidates {{ rows {{ '
                     f'maxClinicalStage drug {{ {DRUG_FIELDS} }} diseases {{ disease {{ id name }} }} }} }} '
                     f'chemicalProbes {{ id drugId mechanismOfAction isHighQuality }} }}' for j, e in enumerate(part))
        d = lk.ot("{ " + q + " }")
        for j, e in enumerate(part):
            t = d.get(f"t{j}") or {}
            out[e] = {"drugs": (t.get("drugAndClinicalCandidates") or {}).get("rows") or [],
                      "probes": t.get("chemicalProbes") or []}
    return out


def disease_info(lk, efo, ens):
    d = lk.ot(f'{{ disease(efoId: "{efo}") {{ id name descendants drugAndClinicalCandidates {{ rows {{ maxClinicalStage '
              f'drug {{ {DRUG_FIELDS} }} }} }} }} }}').get("disease") or {}
    assoc = {}
    ids = sorted(set(ens))
    for i in range(0, len(ids), 200):
        part = json.dumps(ids[i:i + 200])
        a = lk.ot(f'{{ disease(efoId: "{efo}") {{ associatedTargets(Bs: {part}, page: {{index: 0, size: 200}}) '
                  f'{{ rows {{ target {{ id }} score }} }} }} }}').get("disease") or {}
        for r in (a.get("associatedTargets") or {}).get("rows", []):
            assoc[r["target"]["id"]] = r["score"]
    return d, assoc


def chembl_actions(lk, chembl_id):
    r = lk.get("chembl", "GET", CHEMBL_URL, params={"molecule_chembl_id": chembl_id, "limit": 100}) or {}
    return [(m.get("action_type") or "", m.get("mechanism_of_action") or "", m.get("target_chembl_id") or "")
            for m in r.get("mechanisms", [])]


def _or_terms(terms):
    return " OR ".join(f'"{t}"' for t in terms)


def trials(lk, drug, terms):
    """(total count, trials); (None, []) when ClinicalTrials.gov did not answer."""
    r = lk.get("ctgov", "GET", CTGOV_URL, params={
        "query.cond": _or_terms(terms), "query.intr": f'"{drug}"', "pageSize": 100, "countTotal": "true",
        "fields": "NCTId,BriefTitle,OverallStatus,Phase,StartDate,Condition"})
    if not r or "studies" not in r:
        return None, []
    out = []
    for s in r.get("studies", []):
        p = s.get("protocolSection", {})
        out.append(dict(nct_id=p.get("identificationModule", {}).get("nctId"),
                        title=p.get("identificationModule", {}).get("briefTitle"),
                        status=p.get("statusModule", {}).get("overallStatus"),
                        phases=";".join(p.get("designModule", {}).get("phases", []) or []),
                        start=(p.get("statusModule", {}).get("startDateStruct") or {}).get("date"),
                        conditions=";".join(p.get("conditionsModule", {}).get("conditions", []) or [])))
    return r.get("totalCount", len(out)), sorted(out, key=lambda t: t["nct_id"] or "")


def papers(lk, query, n=3):
    """(hit count, top papers by citations); (None, []) when Europe PMC did not answer (not cached: a later run
    fills it)."""
    r = lk.get("europepmc", "GET", EPMC_URL, params={"query": query, "format": "json", "pageSize": n,
                                                      "resultType": "lite", "sort": "CITED desc"})
    if not r or "hitCount" not in r:
        return None, []
    res = [dict(pmid=x.get("pmid"), doi=x.get("doi"), title=x.get("title"), year=x.get("pubYear"),
                journal=x.get("journalTitle"), cited_by=x.get("citedByCount"), source=x.get("source"), id=x.get("id"))
           for x in (r.get("resultList") or {}).get("result", [])]
    return int(r.get("hitCount") or 0), res


# ------------------------------------------------------------------ scoring
def action_class(action):
    a = str(action or "").upper().replace("_", " ").strip()
    return "inhibit" if a in INHIBIT else "activate" if a in ACTIVATE else "unclear"


def direction_fit(target_dir, action):
    """1 fits, 0.5 unclear, 0 would worsen."""
    c = action_class(action)
    if target_dir not in ("up", "down") or c == "unclear":
        return 0.5
    return 1.0 if (target_dir == "up") == (c == "inhibit") else 0.0


def _stage_of(drug, row_stage=None):
    st = (drug or {}).get("maximumClinicalStage") or row_stage or ""
    return st if st in STAGE_M else ("TOOL" if not st else "PHASE_1" if "PHASE" in st else "TOOL")


def build_edges(tgt, drugmap, symbol_of, disease_ids):
    """Drug x target edges with the action type on that target. Drugs merge onto their parent molecule."""
    edges, drugs = [], {}
    for ens, d in drugmap.items():
        sym = symbol_of.get(ens)
        if sym is None:
            continue
        for row in d["drugs"]:
            dr = row.get("drug") or {}
            par = dr.get("parentMolecule") or {}
            did, name = par.get("id") or dr.get("id"), par.get("name") or dr.get("name")
            if not did:
                continue
            acts = sorted({m.get("actionType") or "" for m in ((dr.get("mechanismsOfAction") or {}).get("rows") or [])
                           if sym in {t.get("approvedSymbol") for t in m.get("targets") or []}})
            moa = sorted({m.get("mechanismOfAction") for m in ((dr.get("mechanismsOfAction") or {}).get("rows") or [])
                          if sym in {t.get("approvedSymbol") for t in m.get("targets") or []} and m.get("mechanismOfAction")})
            info = drugs.setdefault(did, dict(drug_id=did, drug=name, drug_type=dr.get("drugType") or "", stage="TOOL",
                                              indications=set(), disease_rows=set(), mechanism=set(), probe=False))
            st = _stage_of(dr, row.get("maxClinicalStage"))
            if STAGE_M[st] > STAGE_M[info["stage"]] or (info["stage"] == "TOOL"):
                info["stage"] = st
            for x in row.get("diseases") or []:
                if x.get("disease"):
                    info["indications"].add(x["disease"]["name"])
                    if x["disease"]["id"] in disease_ids:
                        info["disease_rows"].add(row.get("maxClinicalStage") or "")
            info["mechanism"].update(moa)
            edges.append(dict(drug_id=did, gene=sym, action=";".join(a for a in acts if a) or "", source="opentargets"))
        for p in d["probes"]:
            did = p.get("drugId") or f"probe:{p.get('id')}"
            info = drugs.setdefault(did, dict(drug_id=did, drug=p.get("id"), drug_type="Chemical probe", stage="TOOL",
                                              indications=set(), disease_rows=set(), mechanism=set(), probe=True))
            acts = ";".join(str(m).upper() for m in p.get("mechanismOfAction") or [])
            edges.append(dict(drug_id=did, gene=sym, action=acts, source="probe"))
    e = pd.DataFrame(edges, columns=["drug_id", "gene", "action", "source"])
    if not e.empty:
        e = (e.groupby(["drug_id", "gene"], as_index=False)
              .agg(action=("action", lambda s: ";".join(sorted({a for x in s for a in x.split(";") if a}))),
                   source=("source", lambda s: ";".join(sorted(set(s))))))
    return e, drugs


def edge_fit(target_dir, actions):
    fits = [direction_fit(target_dir, a) for a in str(actions or "").split(";") if a] or [0.5]
    return max(fits) if 1.0 in fits else (0.0 if all(f == 0 for f in fits) else 0.5)


def score_drugs(edges, drugs, targets, extra=None):
    """Candidates table (ranked) and would-worsen table. `extra` drug_id -> dict(novelty_key, ...)."""
    T = targets.set_index("gene")
    sel = (dict(zip(targets.gene, targets.selectivity)) if "selectivity" in targets else
           dict(zip(targets.gene, targets.n_drugs.map(selectivity))) if "n_drugs" in targets else {})
    extra = extra or {}
    rows = []
    for did, e in edges.groupby("drug_id", sort=True):
        info = drugs[did]
        fit, worse = [], []
        for _, r in e.iterrows():
            if r.gene not in T.index:
                continue
            t = T.loc[r.gene]
            f = edge_fit(t.direction, r.action)
            q = float(t.evidence) * float(sel.get(r.gene, 1.0))
            rec = (r.gene, t.direction, r.action or "unknown", float(t.evidence), f, q * f, q)
            (worse if f == 0 else fit).append(rec)
        fit.sort(key=lambda x: (-x[5], x[0]))
        worse.sort(key=lambda x: (-x[6], x[0]))
        S = discounted_or([x[5] for x in fit], TARGET_D)
        M = STAGE_M[info["stage"]]
        x = extra.get(did, {})
        if info["disease_rows"] & {"APPROVAL", "PHASE_4"} or x.get("approved_disease"):
            cat, nk = "disease_approved", "disease_approved"
        elif info["disease_rows"] or (x.get("n_trials") or 0) > 0:
            cat, nk = "disease_trials", "disease_trials"
        else:
            cat = ("approved_elsewhere" if info["stage"] in ("APPROVAL", "PHASE_4") else
                   "tool" if info["stage"] == "TOOL" else "clinical_elsewhere")
            nk = "papers" if (x.get("papers_disease") or 0) >= 5 else "new"
        N = NOVELTY[nk]
        rows.append(dict(drug_id=did, drug=info["drug"].title() if info["drug"] and info["drug"].isupper() else info["drug"],
                         drug_type=info["drug_type"], category=cat, category_label=CATEGORIES[cat],
                         max_stage=STAGE_LABEL[info["stage"]],
                         targets=";".join(f"{g}({d}:{a.lower()})" for g, d, a, _, _, _, _ in fit),
                         worsens=";".join(f"{g}({d}:{a.lower()})" for g, d, a, _, _, _, _ in worse),
                         target_support=round(S, 4), n_targets=len(fit),
                         support_sum=round(sum(x[5] for x in fit), 4),
                         direction_match=(max([x[4] for x in fit]) if fit else 0.0),
                         maturity=M, novelty=N, score=round(S * M * N, 4),
                         worsen_score=round(discounted_or([x[6] for x in worse], TARGET_D) * M, 4),
                         mechanism=";".join(sorted(info["mechanism"]))[:300],
                         indications=";".join(sorted(info["indications"]))[:400],
                         n_trials_disease=x.get("n_trials"), trial_phases=x.get("trial_phases", ""),
                         trial_status=x.get("trial_status", ""), nct_ids=x.get("nct_ids", ""),
                         papers_disease=x.get("papers_disease"), papers_model=x.get("papers_model"),
                         looked_up=bool(x)))
    c = pd.DataFrame(rows)
    if c.empty:
        return c, c
    worsen = c[(c.target_support == 0) & (c.worsens != "")].sort_values(["worsen_score", "drug"], ascending=[False, True])
    # remaining ties go to the drug with more fitting evidence in total, then to the one on more targets
    cand = c[c.target_support > 0].sort_values(["score", "support_sum", "n_targets", "drug"],
                                               ascending=[False, False, False, True])
    cand = cand.reset_index(drop=True)
    cand.insert(0, "rank", range(1, len(cand) + 1))
    return cand, worsen.reset_index(drop=True)


# ------------------------------------------------------------------ run
def run(db, out, s, lk=None, survey=None, log=print):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    lk = lk or Lookup(out / "cache", offline=s.get("offline", False), refresh=s.get("refresh", False))
    con = sqlite3.connect(db)
    sp = tuple(s["species"])
    survey = survey or s.get("survey") or (cfg.RESULTS / "survey" / "findings.tsv")
    items = (claim_items(con, sp) + statement_items(con, sp) + survey_items(survey, sp)
             + genetics_items(con, s.get("genetics")))
    con.close()
    targets = summarise_targets(items)
    log(f"repurpose: {len(items)} evidence items, {len(targets)} target genes")
    efo = s.get("efo")
    if not efo:
        raise SystemExit("repurpose: set [repurpose] efo (the disease's id in Open Targets) or pass --efo")
    ens = map_genes(lk, list(targets.gene))
    targets["ensembl_id"] = targets.gene.map(ens)
    dinfo, assoc = disease_info(lk, efo, list(ens.values()))
    targets["ot_association"] = targets.ensembl_id.map(assoc).round(4)
    disease_name = dinfo.get("name") or efo
    disease_ids = {efo, *s["related_efo"], *(dinfo.get("descendants") or [])}
    terms = s.get("disease_terms") or [disease_name]
    model_terms = s.get("model_terms") or terms
    drugmap = target_drugs(lk, list(ens.values()))
    symbol_of = {v: k for k, v in ens.items()}
    edges, drugs = build_edges(targets, drugmap, symbol_of, disease_ids)
    # the disease's own drugs (clinic check): mark them on candidates by parent id
    known = []
    for row in (dinfo.get("drugAndClinicalCandidates") or {}).get("rows", []):
        dr = row.get("drug") or {}
        par = dr.get("parentMolecule") or {}
        did = par.get("id") or dr.get("id")
        tg = sorted({t.get("approvedSymbol") for m in ((dr.get("mechanismsOfAction") or {}).get("rows") or [])
                     for t in m.get("targets") or [] if t.get("approvedSymbol")})
        known.append(dict(drug_id=did, drug=(par.get("name") or dr.get("name") or "").title(),
                          stage=row.get("maxClinicalStage") or "", targets=";".join(tg)))
        if did in drugs:
            drugs[did]["disease_rows"].add(row.get("maxClinicalStage") or "")
    targets["n_drugs"] = targets.gene.map(edges.groupby("gene").drug_id.nunique() if not edges.empty else {}).fillna(0).astype(int)
    targets["selectivity"] = targets.n_drugs.map(selectivity).round(4)
    cand, _ = score_drugs(edges, drugs, targets)
    # ChEMBL: action types where Open Targets gives none for a candidate's target
    top_ids = list(cand.drug_id[:int(s["lookup_top"])]) if not cand.empty else []
    for did in top_ids:
        if did.startswith("CHEMBL") and edges[(edges.drug_id == did) & (edges.action == "")].shape[0]:
            acts = {a for a, _, _ in chembl_actions(lk, did) if a}
            if acts:
                edges.loc[(edges.drug_id == did) & (edges.action == ""), "action"] = ";".join(sorted(acts))
                edges.loc[(edges.drug_id == did), "source"] += ";chembl"
    pre, _ = score_drugs(edges, drugs, targets)
    top = list(pre.drug_id[:int(s["lookup_top"])]) if not pre.empty else []
    extra, trial_rows, ev_rows = {}, [], []
    for did in top:
        name = drugs[did]["drug"]
        if not name or drugs[did]["probe"] and not did.startswith("CHEMBL"):
            continue
        n, tr = trials(lk, name.lower(), terms)
        for t in tr:
            trial_rows.append(dict(drug_id=did, drug=name.title(), **t))
        np_d, top_d = papers(lk, f'"{name.lower()}" AND ({_or_terms(terms)})')
        genes = list(edges[edges.drug_id == did].gene)
        tg = targets.set_index("gene").loc[[g for g in genes if g in set(targets.gene)]]
        best = tg.evidence.idxmax() if len(tg) else (genes[0] if genes else "")
        np_m, top_m = papers(lk, f'"{name.lower()}" AND "{best}" AND ({_or_terms(model_terms)})') if best else (0, [])
        phases = sorted({p for t in tr for p in t["phases"].split(";") if p})
        status = sorted({t["status"] for t in tr if t["status"]})
        extra[did] = dict(n_trials=None if n is None else int(n), trial_phases=";".join(phases), trial_status=";".join(status),
                          nct_ids=";".join(t["nct_id"] for t in tr[:50] if t["nct_id"]), papers_disease=np_d,
                          papers_model=np_m)
        for kind, lst in (("paper_disease", top_d), ("paper_model", top_m)):
            for p in lst:
                ev_rows.append(dict(subject=did, kind=kind, ref=p["pmid"] or p["id"], text=p["title"],
                                    url=(f"https://europepmc.org/article/{p['source']}/{p['id']}" if p.get("id") else ""),
                                    year=p["year"], cited_by=p["cited_by"], gene=best if kind == "paper_model" else "",
                                    direction="", verdict="", certainty="", weight=None, k=None))
    cand, worsen = score_drugs(edges, drugs, targets, extra)
    for it in items:
        ev_rows.append(dict(subject=it["gene"], kind=it["kind"], ref=it["ref"], text=it["text"], url="",
                            year=None, cited_by=None, gene=it["gene"], direction=it["direction"],
                            verdict=it["verdict"], certainty=it["certainty"], weight=it["weight"], k=it["k"],
                            basis=it["basis"], source=it.get("source", it["ref"])))
    kn = pd.DataFrame(known, columns=["drug_id", "drug", "stage", "targets"]).drop_duplicates("drug_id")
    reached = set(cand.drug_id) if not cand.empty else set()
    kn["reached"] = kn.drug_id.isin(reached)
    kn["rank"] = kn.drug_id.map(dict(zip(cand.drug_id, cand["rank"]))) if not cand.empty else None
    kn["why_not"] = [why_not(r, targets, edges) for _, r in kn.iterrows()]
    kn = kn.sort_values(["stage", "drug"], key=lambda c: c.map(lambda v: -STAGE_M.get(v, 0)) if c.name == "stage" else c)
    targets.to_csv(out / "targets.tsv", sep="\t", index=False)
    cand.to_csv(out / "candidates.tsv", sep="\t", index=False)
    worsen.to_csv(out / "worsen.tsv", sep="\t", index=False)
    edges.to_csv(out / "edges.tsv", sep="\t", index=False)
    pd.DataFrame(ev_rows).to_csv(out / "evidence.tsv", sep="\t", index=False)
    pd.DataFrame(trial_rows, columns=["drug_id", "drug", "nct_id", "title", "status", "phases", "start", "conditions"]
                 ).to_csv(out / "trials.tsv", sep="\t", index=False)
    kn.to_csv(out / "known.tsv", sep="\t", index=False)
    meta = dict(efo=efo, disease=disease_name, related_efo=list(s["related_efo"]), disease_terms=list(terms),
                model_terms=list(model_terms), species=list(sp), n_items=len(items), n_targets=len(targets),
                n_targets_mapped=int(targets.ensembl_id.notna().sum()), n_candidates=len(cand), n_worsen=len(worsen),
                lookup_top=int(s["lookup_top"]), survey=str(survey) if Path(survey).is_file() else "",
                caveat=CAVEAT, requests=lk.calls, cache_misses=lk.misses, services_down=sorted(lk.down))
    (out / "meta.json").write_text(json.dumps(meta, indent=1))
    log(f"repurpose: {len(cand)} candidates, {len(worsen)} would-worsen, {kn.reached.sum()}/{len(kn)} of the disease's "
        f"own drugs reached; {lk.calls} requests, outputs in {out}")
    return cand, worsen, targets


def why_not(r, targets, edges):
    if r.reached:
        return ""
    tg = [g for g in str(r.targets or "").split(";") if g]
    if not tg:
        return "no molecular target in Open Targets"
    T = targets.set_index("gene")
    hit = [g for g in tg if g in T.index]
    if not hit:
        return "its targets (" + ", ".join(tg[:6]) + ") are not among the targets that hold"
    return "its targets that hold (" + ", ".join(f"{g} {T.loc[g].direction}" for g in hit[:6]) + ") point the other way"


# ------------------------------------------------------------------ atlas
def _read(d, name):
    f = d / name
    return pd.read_csv(f, sep="\t", keep_default_na=False, na_values=[""]) if f.is_file() and f.stat().st_size else pd.DataFrame()


def atlas_data(db, public=False, top=150):
    """{"repurpose": ...} for the page, or {} when the step has not run, or when public and [repurpose] public is not
    true (owner-only until the owner has looked at the candidates)."""
    s = settings()
    if public and not s.get("public"):
        return {}
    d = out_dir()
    if not (d / "candidates.tsv").is_file():
        return {}
    from oktopy.atlas import recs
    cand, targets, ev = _read(d, "candidates.tsv"), _read(d, "targets.tsv"), _read(d, "evidence.tsv")
    worsen, trials_t, known, edges = _read(d, "worsen.tsv"), _read(d, "trials.tsv"), _read(d, "known.tsv"), _read(d, "edges.tsv")
    meta = json.loads((d / "meta.json").read_text()) if (d / "meta.json").is_file() else {}
    cand = cand.head(top)
    keep = set(cand.drug_id) | set(worsen.head(40).drug_id if not worsen.empty else [])
    genes = set(g.split("(")[0] for col in ("targets", "worsens") for x in pd.concat([cand, worsen.head(40)])[col].fillna("")
                for g in str(x).split(";") if g)
    tev = ev[(ev.kind.isin(["claim", "statement", "finding", "genetics"])) & ev.subject.isin(genes)] if not ev.empty else ev
    pev = ev[(ev.kind.isin(["paper_disease", "paper_model"])) & ev.subject.isin(keep)] if not ev.empty else ev
    cols = lambda df, c: df[[x for x in c if x in df]] if not df.empty else df  # noqa: E731
    return {"repurpose": dict(
        meta=meta, caveat=CAVEAT, categories=CATEGORIES,
        candidates=recs(cand), worsen=recs(worsen.head(40)),
        targets=recs(targets[targets.gene.isin(genes) | (targets.index < 60)]) if not targets.empty else [],
        target_evidence=recs(cols(tev, ["subject", "kind", "ref", "text", "direction", "verdict", "certainty", "weight", "k", "basis"])),
        papers=recs(cols(pev, ["subject", "kind", "ref", "text", "url", "year", "cited_by", "gene"])),
        trials=recs(trials_t[trials_t.drug_id.isin(keep)]) if not trials_t.empty else [],
        known=recs(known) if not known.empty else [],
        edges=recs(edges[edges.drug_id.isin(keep)]) if not edges.empty else [])}


def main(argv=None):
    ap = argparse.ArgumentParser(prog="oktopy repurpose", description=__doc__.split("\n\n")[0])
    ap.add_argument("--db", default=None, help="claim store (default: the project's)")
    ap.add_argument("--out", default=None, help="output folder (default results/repurpose)")
    ap.add_argument("--efo", default=None, help="the disease's Open Targets id (else [repurpose] efo)")
    ap.add_argument("--related-efo", nargs="*", default=None, help="other ids that count as this disease")
    ap.add_argument("--disease-terms", nargs="*", default=None, help="names for ClinicalTrials.gov / Europe PMC")
    ap.add_argument("--model-terms", nargs="*", default=None, help="names of the disease's models for Europe PMC")
    ap.add_argument("--survey", default=None, help="findings.tsv of `oktopy survey` (default results/survey/)")
    ap.add_argument("--genetics", default=None, help="TSV of genetic targets (gene, direction, source, weight)")
    ap.add_argument("--lookup-top", type=int, default=None, help="candidates with trial and paper lookups (80)")
    ap.add_argument("--offline", action="store_true", help="use the cache only")
    ap.add_argument("--refresh", action="store_true", help="fetch every request again")
    a = ap.parse_args(argv)
    s = settings(dict(efo=a.efo, related_efo=a.related_efo, disease_terms=a.disease_terms, model_terms=a.model_terms,
                      survey=a.survey, genetics=a.genetics, lookup_top=a.lookup_top, offline=a.offline, refresh=a.refresh))
    out = Path(a.out) if a.out else out_dir()
    run(a.db or cfg.STORE_DB, out, s)
    print(CAVEAT, file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
