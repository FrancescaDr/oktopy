# Mouse models against the human disease (`oktopy translation`)

Added in oktopy 0.10.0. **Context only**: nothing here changes a human claim's verdict or certainty, and the command
writes only its own folder. It answers two questions for a field with animal datasets: do the human findings that
hold up reproduce in each model, and which model is suited to study which feature of the human disease.

## What it needs
- A store with animal datasets (any dataset whose organism is not *Homo sapiens*) and their cross-species tests
  (`[tests] cross_species`, docs/groups.md; store table `claim_dataset_species`). Without animal datasets the command
  prints that there is nothing to compare and writes nothing; the atlas tab stays hidden.
- The model of each animal dataset: the `[groups]` grouping named `model` (a column of `inventory/datasets.tsv`, its
  `[groups.labels.model]` rules apply), else the dataset's species. Models are **never pooled**: bleomycin, silica and a
  genetic model are separate columns even when all are mouse.
- Optional: `results/survey/findings.tsv` (and `modules.tsv`) from `oktopy survey`; the DE cache
  (`results/de_cache/`) and `[tests.cross_species] orthology` for the survey findings.

```
oktopy translation [--db STORE] [--out DIR] [--findings TSV]
```

## Features
| kind | what counts as a human feature |
|---|---|
| claim | human claims rated Supported, Likely supported or Partly supported |
| statement | consensus statements whose members are all human claims, rated supported or partly supported (synthesis layer; else the store's `consensus_statement`) |
| survey | human rows of `results/survey/findings.tsv` whose verdict holds |

## Status of a feature in a model
One of *reproduced*, *direction only*, *not reproduced*, *contradicted*, *not testable*.

- **Claim**: its cross-species tests in the model's datasets (one per dataset, the claim's main variant). With r
  reproduced, d direction-only, n not-reproduced and c contradicted datasets: contradicted if c ≥ 1 and c ≥ r + d;
  reproduced if r ≥ 1 and r ≥ n + c; direction only if r + d ≥ n + c; else not reproduced. With no informative test
  it is not testable, with the most frequent reason of its not-testable rows (no counterpart comparison, no gene
  orthologue, too few cells ...). The pooled z (weighted Stouffer, positive = as in human) ranks models, and the
  claim's own rating in that model (`claim_rating_scope`, support-score projects) is shown beside it.
- **Statement**: over its human member claims that hold. Reproduced when at least half of the members testable in
  the model are reproduced; contradicted when contradicted members outnumber reproduced plus direction-only ones;
  direction only when reproduced plus direction-only members are at least half; else not reproduced.
- **Survey finding**: `de_gene`, the gene's one-to-one orthologue in the same cell class of each model dataset's DE
  cache on the model's counterpart comparison (`[tests.cross_species] contrasts`, or `[translation] contrasts`):
  same sign and p < 0.05 reproduced, same sign direction only, opposite sign not reproduced, opposite sign and
  p < 0.05 contradicted. `module`: a sign test of the module genes' orthologues (signed by their weight) against the
  module's direction (binomial p < 0.05). `composition`: the same class's composition finding of that model in
  `findings.tsv`. The datasets combine as for claims.

## Outputs (`results/translation/`)
- `feature_model.tsv`: feature_id, kind, label, group (the first human statement a claim supports), group_label,
  cell_class, human_verdict, human_certainty, direction, model, species, status, n_datasets, n_reproduced,
  n_direction_only, n_not_reproduced, n_contradicted, n_not_testable, z, datasets, model_rating, reason.
- `model_fidelity.tsv`: per model and scope (`all` = claims and survey findings; statements summarise claims and are
  counted only under `kind`; `kind`; `group`; `cell_class`): n_features, n_testable, the four counts,
  share_reproduced with a Wilson 95% interval (lo, hi).
- `best_model.tsv`: per feature the models that reproduce it, then those with the same direction only, ranked by
  status, reproducing datasets and pooled z.

## Options (`[translation]`, all optional)
```toml
[translation]
contrasts = { "mouse: bleomycin" = ["bleo_fibrotic_vs_control"] }  # survey DE lookups per model label
p = 0.05                                                         # threshold for a single gene or module sign test
```

## Atlas
`atlas_data(db, public)` adds `translation` to the page data when `results/translation/feature_model.tsv` exists;
the tab "Models vs human" shows the fidelity of each model (share reproduced, 95% interval, the split by outcome), a
model x cell type panel, the finding x model matrix grouped by consensus statement or cell type (scrollable, never
wrapping), and the "which model for which finding" table. A public build leaves out any model one of whose tested
datasets is not in the public store or is in `[release] private_datasets`. For check builds that must not write into
a project, set `OKTOPY_TRANSLATION_DIR` to the folder holding the three tables.

## Reading it
A model that reproduces a feature is a candidate to study that feature; it is not evidence that the model reproduces
the disease. Few datasets per model (often one) make the per-model shares imprecise: read the intervals. A feature that
is not testable in a model is untested, not absent.
