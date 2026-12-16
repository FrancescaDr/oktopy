# Drug candidates (`oktopy repurpose`, 0.10.0)

**Computational hypotheses for research, not treatment advice.** The step proposes drugs whose targets are genes that
hold up in the field's disease, checks each against the clinic (trials, approvals) and the literature, and ranks them
with a fixed formula. Nothing here was tested in patients or in the lab by this project, and no language model scores
anything.

## Run

```bash
oktopy repurpose                       # uses [repurpose] in config/project.toml
oktopy repurpose --efo EFO_0000768 --related-efo MONDO_0002771 MONDO_0015925 \
    --disease-terms "idiopathic pulmonary fibrosis" "pulmonary fibrosis" "interstitial lung disease" \
    --model-terms bleomycin "pulmonary fibrosis" "lung fibrosis" --out results/repurpose
oktopy repurpose --offline             # from the cache only (no network)
oktopy repurpose --refresh             # fetch every request again
```

Needs network access to the four public APIs on the first run (a few hundred requests, rate-limited to about three a
second per service, generic User-Agent). Every raw response is kept in `results/repurpose/cache/<api>/<sha1>.json`
and reused, so later runs are deterministic and offline. A service that fails three requests in a row is skipped for
the rest of the run; its fields stay empty (shown as "–"), nothing failed is cached, and a later run fills them in.

## Config

```toml
[repurpose]
efo = "EFO_0000768"                                  # the disease in Open Targets (required)
related_efo = ["MONDO_0002771", "MONDO_0015925"]     # other ids that count as this disease
disease_terms = ["idiopathic pulmonary fibrosis", "pulmonary fibrosis", "interstitial lung disease"]
model_terms = ["bleomycin", "pulmonary fibrosis", "lung fibrosis"]
species = ["human"]                                  # claim organisms used for targets
genetics = "inventory/genetics.tsv"                  # optional: gene, direction, source, weight
lookup_top = 80                                      # candidates with trial and paper lookups
public = false                                       # true: also in --public atlases (after the owner has looked)
```

## Targets: only what holds

| Source | Used when | Basis weight |
|---|---|---|
| Human claim naming genes, disease-vs-control expression change | verdict Supported / Likely supported / Partly supported | 1.0 (gene), 0.6 (gene set) |
| Human claim on a state or cell share that rises or falls (its marker genes) | same | 0.5 (state), 0.3 (cell share) |
| Marker claim ("state X expresses ...") whose state changes in another holding claim | same | 0.35 |
| Supported / partly supported consensus statement: genes of its supporting members | statement verdict | 0.5 |
| Survey (`results/survey/findings.tsv`), kinds de_gene / module | finding verdict | 1.0 / 0.5 |
| Genetics (store table `genetics` or `[repurpose] genetics`) | always | 0.6 x weight |

Item weight = verdict (Supported 1, Likely supported 0.75, Partly supported 0.5) x certainty (High 1, Moderate 0.8,
Low 0.6, Very low 0.4) x basis x specificity `1/sqrt(max(1, n_genes/3))`. A gene's direction is the side with more
weight; its evidence `E` = noisy-or of the weights on that side x the share of weight on that side.

## Drugs and score

Open Targets Platform (GraphQL) gives each target's drugs and clinical candidates with mechanism, action type, highest
clinical stage and indications, plus chemical probes (tool compounds). Salts merge onto the parent molecule. ChEMBL
fills action types Open Targets lacks. For the `lookup_top` drugs, ClinicalTrials.gov v2 counts trials of the drug in
`disease_terms` and Europe PMC counts papers on the drug and the disease, and on the drug, its best target and
`model_terms`.

`score = S x M x N`; equal scores are ordered by `support_sum` (the evidence x fit of all fitting targets), then S

- **S** target support: noisy-or over the drug's best three targets of `E x d`; `d` = 1 when the action fits the
  direction (inhibitor / antagonist for a gene that rises, agonist / activator for one that falls), 0.5 when the action
  is unclear (binding agent, modulator, none) or the direction unknown, 0 when it would push the wrong way. A drug
  whose only targets push the wrong way is listed under **would worsen**, not ranked; a ranked drug that also has
  such a target carries a ⚑ flag.
- **M** clinical maturity (highest stage anywhere): approved / phase 4 1.0, phase 3 0.8, phase 2/3 0.7, phase 2 0.6,
  phase 1/2 0.5, phase 1 0.4, early phase 1 0.3, withdrawn 0.3, tool compound 0.2.
- **N** novelty for this disease: approved for it 0.5, trialled in it 0.6, >= 5 papers on drug and disease without a
  trial 0.8, otherwise 1.0.

Categories: approved for this disease · in trials for this disease · approved for another indication (repurposing) ·
clinical-stage elsewhere · tool compound.

**Clinic check.** The disease's own approved and late-stage drugs in Open Targets are listed with whether the targets
recover them, and if not why (no molecular target, targets not among those that hold, or pointing the other way).

## Outputs (`results/repurpose/`)

| File | Rows |
|---|---|
| `targets.tsv` | gene, direction, evidence, consistency, best verdict / certainty, k datasets, counts per source, Ensembl id, Open Targets association score, number of drugs |
| `candidates.tsv` | ranked drugs: category, stage, fitting targets `GENE(dir:action)`, would-worsen targets, S, d, M, N, score, trials (count, phases, status, NCT ids), paper counts, mechanism, indications |
| `worsen.tsv` | drugs whose only targets push the wrong way |
| `edges.tsv` | drug x target with action types and source |
| `evidence.tsv` | target evidence items (claims, statements, findings, genetics) and the top papers per candidate |
| `trials.tsv` | trials of each looked-up drug in the disease (NCT id, title, status, phases, start, conditions) |
| `known.tsv` | the disease's own drugs and whether they were recovered |
| `meta.json` | settings, counts, services that did not answer |

## Atlas

Tab **Drug candidates** (order 140): the caveat banner, candidates per category, the clinic check, a target → drug
link figure of the top 20, the ranked table with category badges, the would-worsen list, and one page per drug with
the claims, statements and findings it rests on, its trials (NCT links) and papers. The page is **owner-only**:
`atlas_data(db, public=True)` returns nothing unless `[repurpose] public = true`. The atlas reads
`results/repurpose/`, or `$OKTOPY_REPURPOSE_DIR` when set (to build a check atlas from outputs written elsewhere).
