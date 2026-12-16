"""Glossary of the atlas: what each label on the page means, how it is computed and a small example.

The entries are the engine's own words and follow the code: rating rules (oktopy.rating, claims/RATING.md), test
outcomes (oktopy.retest), consensus statements (oktopy.synthesis), untested categories (oktopy.untested) and the
group / other-species tests (oktopy.groups). The thresholds quoted are read from oktopy.rating, so the glossary moves
with them. A project may reword or add entries with an optional claims/glossary.tsv (tab-separated; columns term,
label, group, short, definition, computed, example; empty cells keep the engine's text).

The atlas links here with a small (i) next to a label (info(term) in the page script) and shows the entries on the
#glossary page; #glossary/<term> opens one.
"""
import pandas as pd

from oktopy import config as cfg

FILE = cfg.REPO / "claims" / "glossary.tsv"
FIELDS = ("label", "group", "short", "definition", "computed", "example")
GROUPS = ("Ratings", "Certainty (GRADE)", "Tests and outcomes", "Data", "Synthesis and scope")


def _thresholds():
    """Thresholds of the rating rules, from oktopy.rating (its defaults when the module cannot be read)."""
    t = dict(equiv=0.2, trivial=0.2, important=0.5, large=0.8, i2_serious=0.5, i2_very=0.75, conc_serious=0.7,
             donors_ois=200, donors_min=30, weight_major=0.5, detect_supported=2 / 3)
    s = dict(supported=0.95, likely=0.80)
    try:
        from oktopy import rating
        t.update(rating.THRESH)
        s.update(rating.SCORE)
    except Exception:  # noqa: BLE001 - a project whose rating module cannot load still gets a glossary
        pass
    return t, s


def entries():
    """The engine's glossary: term key -> {label, group, short, definition, computed, example, see}."""
    t, s = _thresholds()
    eq, imp, big = f"{t['equiv']:g}", f"{t['important']:g}", f"{t['large']:g}"
    ois, dmin, wm = int(t["donors_ois"]), int(t["donors_min"]), f"{t['weight_major']:.0%}"
    sup, lik = round(100 * s["supported"]), round(100 * s["likely"])
    E = {}

    def add(key, label, group, short, definition, computed, example, see=()):
        E[key] = dict(label=label, group=group, short=short, definition=definition, computed=computed,
                      example=example, see=list(see))

    # ------------------------------------------------------------------ ratings
    add("verdict", "Verdict", "Ratings",
        "Does the claim hold when its tests in every dataset are pooled?",
        "The answer the re-analysis gives to the claim: Supported, Likely supported, Partly supported, Inconclusive, "
        "No effect, Likely not, Contradicted or Untested. It says which way the evidence points, not how sure we are: "
        "that is the certainty.",
        "Only informative tests count. For a change (a share, a gene, a score) each dataset's test becomes an "
        "approximate standardised effect, positive = as claimed, and the datasets are pooled by random effects. "
        "Supported: the 95% interval of the pooled effect lies above 0; Contradicted: below 0; No effect: inside "
        f"±{eq}; otherwise Inconclusive. With the support score, the score decides instead (see there). For claims "
        "that something exists (a subpopulation, an enrichment) the share of datasets that detect it decides.",
        "A claim that cell type X expands, tested in 5 datasets: pooled effect 0.6 (95% CI 0.3 to 0.9). The interval "
        "is above 0, so the verdict is Supported.",
        ["certainty", "support_score", "informative_test", "verdict_supported", "verdict_untested"])
    add("verdict_supported", "Supported", "Ratings",
        "The datasets, pooled, show the claimed change.",
        "The pooled evidence is on the claimed side and does not hinge on one dataset.",
        "Interval rule: the 95% CI of the pooled effect excludes 0 on the claimed side. Support score: score "
        f"≥ {sup}, at least two datasets, and still ≥ {lik} whichever single dataset is left out (detection claims: "
        "two datasets detect it on their own). \"Supported (no effect)\": a claim of no difference whose pooled "
        f"interval lies inside ±{eq}.",
        "Pooled effect 0.45 (CI 0.20 to 0.70) in 4 datasets: Supported.",
        ["verdict", "support_score"])
    add("verdict_likely_supported", "Likely supported", "Ratings",
        "Leans towards the claim, but not firmly enough for Supported.",
        "Only with the support score: the evidence points the claimed way, but it does not meet the Supported rule "
        "(not probable enough, a single dataset, or one dataset carries it).",
        f"Support score ≥ {lik} without meeting the Supported rule: score below {sup}, a single dataset, or below "
        f"{lik} when one dataset is left out.",
        "Score 88 from 2 datasets, 55 without the larger one: Likely supported.",
        ["support_score", "verdict"])
    add("verdict_partly_supported", "Partly supported", "Ratings",
        "Seen in the claimed direction, but not the claim's specific criterion.",
        "Used for detection claims (a subpopulation exists, two diseases agree): most datasets point the claimed way, "
        "but too few detect it outright.",
        f"At least {t['detect_supported']:.0%} of the datasets in the claimed direction while fewer than that "
        "detect it, and the combined z does not reach significance with half of them detecting it.",
        "A claimed subpopulation: its genes co-vary in 3 of 4 datasets, but only 1 passes the existence test: "
        "Partly supported.",
        ["verdict"])
    add("verdict_inconclusive", "Inconclusive", "Ratings",
        "Tested, but the data cannot tell.",
        "The pooled interval includes 0 and also effects larger than trivial, or the datasets disagree. It is not "
        "evidence against the claim.",
        f"Interval rule: CI crosses 0 and is not inside ±{eq}. Support score: between {100 - lik} and {lik}.",
        "Pooled effect 0.15 (CI -0.20 to 0.50): could be nothing, could be a real change. Inconclusive.",
        ["verdict", "imprecision"])
    add("verdict_no_effect", "No effect", "Ratings",
        "The claimed change is ruled out: any effect is trivial.",
        "The datasets, pooled, show at most a trivial effect, so a change of the claimed size is unlikely.",
        f"Interval rule: the whole 95% CI lies inside ±{eq} (standardised effect). Support score: probability of "
        f"at least {lik}% that the effect is inside ±{eq}.",
        "Pooled effect 0.03 (CI -0.10 to 0.15) in 6 datasets with 400 donors: No effect.",
        ["verdict"])
    add("verdict_likely_not", "Likely not", "Ratings",
        "Leans against the claim, but not firmly enough for Contradicted.",
        "Only with the support score: the probability that the effect goes the claimed way is at most "
        f"{100 - lik}%, but the Contradicted rule is not met.",
        f"Support score ≤ {100 - lik} without meeting the Contradicted rule (score above {100 - sup}, a single "
        "dataset, or one dataset carries it).",
        "Score 12 from 2 datasets that both point the other way, one not significantly: Likely not.",
        ["support_score", "verdict"])
    add("verdict_contradicted", "Contradicted", "Ratings",
        "The datasets, pooled, show the opposite of the claim.",
        "The pooled evidence is on the opposite side of the claim. For a claim of no difference: a clear "
        "difference is found.",
        f"Interval rule: the 95% CI excludes 0 on the opposite side. Support score: ≤ {100 - sup}, at least two "
        f"datasets, and at most {100 - lik} without any one of them.",
        "Claimed: X goes down. Pooled effect -0.5 as claimed means +0.5 the other way (CI 0.2 to 0.8): "
        "Contradicted.",
        ["verdict"])
    add("verdict_untested", "Untested", "Ratings",
        "No dataset could test the claim fairly. Not the same as false.",
        "The claim has no informative test: the data lack the cells, region, comparison, genes or kind of "
        "measurement it needs. Each untested claim gets one reason category.",
        "Every test of the claim ended as not testable (or none could be set up).",
        "A claim about chromatin accessibility in a project with RNA data only: Untested, category \"needs "
        "another kind of data\".",
        ["untested_categories", "outcome_not_testable"])
    add("support_score", "Support score", "Ratings",
        "0 to 100: how probable it is that the claim's effect goes the claimed way, from all datasets together.",
        "An alternative to the interval rule (projects with [rating] scheme = \"score\"), made so that no single "
        "dataset decides a verdict. 100 = certainly as claimed, 50 = no idea, 0 = certainly the opposite.",
        "Changes: a Bayesian random-effects model of the datasets' standardised effects gives the probability that "
        "the effect is on the claimed side; score = 100 × that probability. Detection claims: the probability that "
        "most datasets point the claimed way, each dataset voting with the sign of its test. The score is recomputed "
        "leaving out each dataset in turn (the range shown under the score). Bands: "
        f"≥ {sup} Supported (if it holds without any one dataset), ≥ {lik} Likely supported, ≤ {100 - lik} Likely "
        f"not, ≤ {100 - sup} Contradicted.",
        f"Score 97, between 91 and 99 when any one dataset is left out: Supported. Score 97 but 60 without "
        f"dataset A: only Likely supported, because one dataset carries it.",
        ["verdict", "verdict_likely_supported"])
    add("pooled_effect", "Pooled effect (standardised)", "Ratings",
        "One number for the size of the change across datasets, in units of the donors' spread.",
        "An approximate standardised mean difference (like Cohen's d): 0.2 small, 0.5 medium, 0.8 large. "
        "Positive = in the claimed direction.",
        "Each test's z becomes d = z × √(1/n₁ + 1/n₂) (divided by √m when m regions or classes were combined), or "
        "comes from r = z / √n for correlations; the datasets' d are pooled by DerSimonian-Laird random effects, "
        "with the 95% interval and I² (how much they disagree beyond chance).",
        "z = 2.5 with 20 cases and 20 controls gives d ≈ 0.79.",
        ["verdict", "inconsistency"])

    # ------------------------------------------------------------------ certainty
    add("certainty", "Certainty", "Certainty (GRADE)",
        "How much to trust the verdict: High, Moderate, Low or Very low (●●●● to ●○○○).",
        "Adapted from GRADE, the scheme clinical guidelines use. A Supported claim with low certainty may well "
        "change with more data; with high certainty, further data are unlikely to change it.",
        "Start from the number of independent cohorts with an informative test (3 or more High, 2 Moderate, 1 Low), "
        "then go down one level (two for very serious problems) for each of: risk of bias, inconsistency, "
        "indirectness, imprecision, dependence on the claim's own cohort (and robustness where switched on). A large "
        "effect or support from other kinds of evidence can raise it. Untested claims are Very low.",
        "4 cohorts → start High; datasets disagree (inconsistency -1) and fewer than "
        f"{ois} donors (imprecision -1) → Low.",
        ["starting_level", "grade_downgrades", "verdict"])
    add("starting_level", "Starting level", "Certainty (GRADE)",
        "Where certainty starts before any downgrade: the number of independent cohorts.",
        "Independent cohorts are distinct donor groups (two datasets of the same cohort count once).",
        "3 or more cohorts with an informative test: High; 2: Moderate; 1: Low; none: Very low.",
        "Tests in 5 datasets from 3 cohorts: starts High.",
        ["certainty"])
    add("grade_downgrades", "GRADE downgrades", "Certainty (GRADE)",
        "The five reasons certainty is lowered, each shown with its reason on the claim page.",
        "Risk of bias, inconsistency, indirectness, imprecision and dependence on the claim's own cohort (plus "
        "robustness when the method multiverse is switched on). Each costs one level, or two when very serious. "
        "None of them changes the verdict.",
        "Read from the claim's tests and the weights the pooling gave them; the thresholds are in the rating rules "
        "(claims/RATING.md).",
        "High start, -1 inconsistency, -2 imprecision → Very low.",
        ["risk_of_bias", "inconsistency", "indirectness", "imprecision", "dependence", "robustness", "upgrade"])
    add("risk_of_bias", "Risk of bias", "Certainty (GRADE)",
        "Could the way the data were made distort the result?",
        "Mostly: cell shares measured on sorted nuclei, which are not the tissue's composition.",
        f"-1 when more than {wm} of the pooled weight comes from such tests (with robustness on: also from datasets "
        "whose comparison is confounded with age and whose result an age-adjusted test loses).",
        "A composition claim tested mainly in datasets of sorted nuclei: -1.",
        ["grade_downgrades"])
    add("inconsistency", "Inconsistency", "Certainty (GRADE)",
        "Do the datasets disagree with each other?",
        "Judged against the pooled direction, so datasets that agree on the opposite of the claim are consistent.",
        f"-1 when I² ≥ {t['i2_serious']:.0%}, fewer than {t['conc_serious']:.0%} of datasets point the pooled way, or "
        f"the prediction interval of a Supported or Contradicted claim crosses 0; -2 when I² > {t['i2_very']:.0%} "
        "and few datasets agree. Detection claims: -1 when fewer than half the datasets detect it.",
        "5 datasets, 3 up and 2 down, I² 70%: -1.",
        ["grade_downgrades", "pooled_effect"])
    add("indirectness", "Indirectness", "Certainty (GRADE)",
        "Was the claim tested where and how it was made?",
        "A test in another region, on a partial stand-in for the claimed cell state, on state labels transferred "
        "from another dataset or gated on markers is indirect evidence.",
        f"-1 when more than {wm} of the weight comes from tests with one such mismatch; -2 with two mismatches, or "
        "when the claim is about an organism the project lists as indirect.",
        "A claim about region A tested mostly in datasets of region B: -1.",
        ["grade_downgrades", "region_scope"])
    add("imprecision", "Imprecision", "Certainty (GRADE)",
        "Are there enough donors for a narrow answer?",
        "Counts donor units (donors, or donor × region), never cells.",
        f"-2 with a single test or fewer than {dmin} donor units; -1 with fewer than {ois} donor units or an interval "
        f"that spans both trivial (below {t['trivial']:g}) and important (above {imp}) effects.",
        "One dataset with 12 donors: -2.",
        ["grade_downgrades", "donor_level"])
    add("dependence", "Own-cohort dependence", "Certainty (GRADE)",
        "Does the support come mostly from the paper's own data?",
        "Re-analysing the authors' own cohort (internal replication) checks the analysis, not whether the finding "
        "generalises. Evidence from other cohorts counts more.",
        f"-1 when more than {wm} of the pooled weight comes from the source cohort; -2 when all of it does.",
        "Supported, but 80% of the weight is the paper's own dataset: -1.",
        ["grade_downgrades", "internal_replication"])
    add("robustness", "Robustness", "Certainty (GRADE)",
        "Do other calibrated methods agree with the primary test?",
        "Only in projects that switch on the method multiverse ([rating] robustness = true).",
        "-1 when a method asking the same question (limma-voom, DESeq2, Wilcoxon, propeller, the covariate-adjusted "
        "score), and passing its shuffled-label check, reproduces the claim in none of the datasets where the "
        "primary test does.",
        "edgeR reproduces in 3 datasets, limma-voom in none of them: -1.",
        ["grade_downgrades"])
    add("upgrade", "Upgrade", "Certainty (GRADE)",
        "Reasons to raise certainty.",
        "A large effect, or support from another kind of evidence (genetics, imaging, animal work) recorded as "
        "reference knowledge.",
        f"+1 for a Supported effect ≥ {big} whose interval stays ≥ {imp}; +1 for triangulation with a reference "
        "record; at most +2, and none when a domain is very serious (-2).",
        f"Pooled effect 1.1 (CI 0.7 to 1.5): +1.",
        ["certainty"])

    # ------------------------------------------------------------------ tests and outcomes
    add("outcome", "Outcome", "Tests and outcomes",
        "What one re-test in one dataset found.",
        "Each claim is tested separately in each dataset; each test ends in one of five outcomes. The verdict then "
        "pools the outcomes and effects of all datasets.",
        "Significance: FDR < 0.05 for a single gene, p < 0.05 for a gene set, score or cell share; direction "
        "relative to the claim.",
        "One claim, 6 datasets: 3 reproduced, 2 same direction only, 1 not testable.",
        ["outcome_reproduced", "outcome_direction_only", "outcome_not_reproduced", "outcome_contradicted",
         "outcome_not_testable"])
    add("outcome_reproduced", "Reproduced", "Tests and outcomes",
        "Significant, in the claimed direction.",
        "The dataset shows the claimed change. For a claim of no difference: no significant difference.",
        "FDR < 0.05 (single gene) or p < 0.05 (set, score, share), sign as claimed.",
        "Claimed up; in dataset A it is up, p = 0.003: reproduced.",
        ["outcome"])
    add("outcome_direction_only", "Same direction only", "Tests and outcomes",
        "The claimed direction, but not significant.",
        "Consistent with the claim but not conclusive on its own; it still counts towards the pooled effect.",
        "Sign as claimed, p ≥ 0.05.",
        "Claimed up; up in dataset B with p = 0.2: same direction only.",
        ["outcome"])
    add("outcome_not_reproduced", "Not reproduced", "Tests and outcomes",
        "No consistent change.",
        "The opposite direction without significance, or no significant change for a claim without a direction.",
        "Sign against the claim, p ≥ 0.05.",
        "Claimed up; slightly down in dataset C, p = 0.6: not reproduced.",
        ["outcome"])
    add("outcome_contradicted", "Contradicted (test)", "Tests and outcomes",
        "Significant, in the opposite direction.",
        "The dataset shows the reverse of the claim. For a claim of no difference: a significant difference.",
        "FDR or p < 0.05, sign against the claim.",
        "Claimed up; down in dataset D, p = 0.001: contradicted.",
        ["outcome"])
    add("outcome_not_testable", "Not testable", "Tests and outcomes",
        "The dataset cannot test the claim; the reason is given.",
        "The dataset lacks the cells, region, comparison, genes or enough donors. Not testable tests are left out "
        "of the rating.",
        "Set by the engine when a test cannot be set up (e.g. fewer than 3 donor units per group).",
        "A claim about a cell type the dataset did not capture: not testable.",
        ["informative_test", "untested_categories"])
    add("informative_test", "Informative test", "Tests and outcomes",
        "A test that produced a result: any outcome except not testable.",
        "Only informative tests enter the verdict, the certainty and the counts of tested claims.",
        "Outcome reproduced, same direction only, not reproduced or contradicted, with a test statistic.",
        "8 datasets tried, 5 informative: the rating uses those 5.",
        ["outcome", "verdict"])
    add("internal_replication", "Internal replication", "Tests and outcomes",
        "The claim re-tested in the paper's own data, at donor level.",
        "Checks the analysis: does the claim survive a donor-level re-test of the same cohort? It cannot show that "
        "the finding generalises, so a rating resting on it loses certainty (own-cohort dependence).",
        "The same test as in every other dataset, run on the source dataset (role \"source\", outlined square in the "
        "claims matrix).",
        "A paper reported X up with cell-level statistics; at donor level in its own data X is up, p = 0.04.",
        ["cross_dataset", "dependence"])
    add("cross_dataset", "Cross-dataset replication", "Tests and outcomes",
        "The claim re-tested in every other dataset of its species.",
        "The main evidence: independent cohorts, other labs, other protocols. The claim's regions are mapped to "
        "each dataset's regions; tests outside the claimed region are indirect (or rated apart).",
        "The claim's test run in each other dataset with the comparison, cells and genes it needs.",
        "Reproduced in 4 of 6 other datasets.",
        ["internal_replication", "region_scope"])
    add("context_tests", "Context-only tests (other species, models)", "Tests and outcomes",
        "Tests in another species or model shown beside the claim, never counted in its rating.",
        "A human claim re-tested in each mouse model (each model kept apart) on the counterpart comparison, genes "
        "by one-to-one orthologue and states by their curated counterpart, or the claim's tests split by a dataset "
        "attribute (species, model, region, assay). They show whether the claim carries over.",
        "Run like any test; marked \"context\" and kept out of claim_dataset, so the verdict, certainty and every "
        "summary use only the claim's own species. With a support score each other species or model gets a rating "
        "of its own.",
        "A human claim Supported; in mouse model A the counterpart holds, in model B it does not. The human verdict "
        "is unchanged.",
        ["model_scope", "verdict"])

    # ------------------------------------------------------------------ data
    add("donor_level", "Donor level", "Data",
        "Donors, not cells, are the unit of every test.",
        "Thousands of cells from a few people are not thousands of independent observations. Cell-level p values "
        "overstate the evidence, so they are never used.",
        "Counts are summed per donor (× region × cell class) before testing; shares and scores are computed per "
        "donor unit.",
        "3 cases and 3 controls with 10,000 cells each: n = 6, not 60,000.",
        ["pseudobulk", "imprecision"])
    add("pseudobulk", "Pseudobulk", "Data",
        "A donor's cells of one type added up into one profile.",
        "Turns single-cell data into one sample per donor, region and cell class, so standard bulk methods (edgeR) "
        "can compare donors.",
        "Raw counts summed per donor × region × cell class (and all cells), keeping units with at least 10 nuclei; "
        "edgeR quasi-likelihood fits with at least 3 units per group, adjusting for age, sex and post-mortem "
        "interval when known.",
        "Donor 7's 820 cells of class X become one column of counts.",
        ["donor_level"])
    add("data_derived_finding", "Data-derived finding", "Data",
        "A result found in the harmonised data themselves, not claimed by a paper.",
        "Changes that recur across datasets (cell shares, genes, gene modules), found without starting from a "
        "claim, or findings of the project's own analyses. They are rated with the same rules and marked apart "
        "from the published claims.",
        "Each dataset is tested on its own, then the datasets are combined; a finding needs the same direction in "
        "several datasets.",
        "Gene G up in cell class X in 7 of 8 datasets, combined FDR 0.001: a data-derived finding no paper "
        "claimed.",
        ["verdict", "cross_dataset"])

    # ------------------------------------------------------------------ synthesis and scope
    add("consensus_statement", "Consensus statement", "Synthesis and scope",
        "A conclusion the literature shares, rated from the claims that make it.",
        "Claims from several papers that say the same thing are grouped by hand into one statement; each member "
        "supports or opposes it. The statement's rating comes from its members' verdicts by one rule.",
        "Each member counts for, against or unsettled: Supported 1 for; Likely supported 0.75 for, 0.25 unsettled; "
        "Partly supported 0.5 for, 0.5 unsettled; Inconclusive unsettled; No effect, Contradicted 1 against "
        "(opposing members swap for and against; untested members do not count). Supported: nothing against and "
        "at least two thirds for; partly supported: nothing against and at least a third for; contested: some for "
        "and some against; contradicted: two thirds against; else inconclusive; not yet tested when no member was "
        "tested. Certainty: the median of the deciding members, one level lower when they come from one paper or "
        "when partly supported.",
        "5 member claims: 4 Supported, 1 Inconclusive → for 4 of 5 → supported.",
        ["verdict", "certainty"])
    add("untested_categories", "Untested categories", "Synthesis and scope",
        "Why a claim is untested: one category per claim, so the counts add up.",
        "Data (not enough data of the same kind), modality (needs another kind of data), publication (the paper "
        "does not give what a test needs), resource (needs an outside resource), engine (needs a test the engine "
        "does not have yet), curation (needs curation in the project), by design (cannot be tested with these "
        "data), unclear.",
        "Read from the engine's own notes on every dataset it tried (e.g. \"no signature genes (19 datasets)\"); a "
        "curated row wins where only a person can judge. Each comes with what would make the claim testable.",
        "A claim about cell position in tissue: modality (spatial). A claim from a lineage-tracing experiment: by "
        "design.",
        ["verdict_untested"])
    add("region_scope", "Region scope", "Synthesis and scope",
        "Which regions the claim's rating covers.",
        "By default a claim's tests in every region count, other regions as indirect evidence. With [rating] "
        "region_scope = \"claimed\" a claim is rated only in the region(s) it names; each other region gets a rating "
        "of its own, shown under \"Beyond the claim's scope\", to show whether the claim extends.",
        "Tests are split by whether the dataset region matches the claim's; \"tested in\" and \"in the claimed "
        "direction in\" list the regions.",
        "A claim about region A: Supported in A; rated apart, Inconclusive in region B.",
        ["indirectness", "model_scope"])
    add("model_scope", "Species and model scope", "Synthesis and scope",
        "A claim is rated only in its own species; mouse models are never pooled.",
        "A mouse finding never counts as human evidence or the reverse, and each mouse model (injury, genetic, "
        "ageing ...) stays a separate group. How a claim fares in the other species is context.",
        "Cross-dataset tests use only datasets of the claim's species; other-species tests run on the counterpart "
        "comparison and are shown apart.",
        "A claim from model A is rated on model A's datasets; its test in human data is shown beside it.",
        ["context_tests", "region_scope"])
    return E


def project_entries():
    """Rows of claims/glossary.tsv (term -> fields given), or {} when the project has none."""
    if not FILE.is_file():
        return {}
    t = pd.read_csv(FILE, sep="\t", dtype=str).fillna("")
    if "term" not in t:
        raise SystemExit(f"{FILE} needs a 'term' column")
    return {r.term.strip(): {k: str(getattr(r, k)).strip() for k in FIELDS if k in t and str(getattr(r, k)).strip()}
            for r in t.itertuples() if r.term.strip()}


def glossary():
    """The engine's entries with the project's rewordings and additions."""
    out = entries()
    for k, v in project_entries().items():
        base = out.get(k, dict(label=k.replace("_", " ").capitalize(), group="Project terms", short="",
                               definition="", computed="", example="", see=[]))
        out[k] = {**base, **v}
    return out


def atlas_data(db, public=False):
    return {"glossary": glossary()}
