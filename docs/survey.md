# The survey: across-dataset findings without claims

`oktopy survey` compares the harmonised datasets directly, with no paper claim: which cell classes change in share,
which genes change in the same direction in several datasets, and which gene modules recur. Each pooled result is a
**data-derived finding** with a verdict and certainty from one fixed rule (below). Findings live in
`results/survey/` and in the atlas tab "Across datasets"; they are never written into, or counted with, the ratings
of published claims.

```
oktopy survey [--out DIR] [--datasets DS ...] [--contrasts C ...] [--no-modules] [--jobs N]
```

Needs the analysis environment and, per dataset, the outputs of `oktopy pseudobulk` and `oktopy de-cache`
(`results/de_cache/<dataset>/{input,de,de_log.tsv}`) and `harmonised/pseudobulk/<dataset>.h5ad`. Run it on a compute
node; the lung project (26 datasets) takes about 2 minutes with 8 processes.

## Groups: what is pooled with what

Datasets are pooled only within one **species, model, region and comparison**. The model (`inventory/datasets.tsv`
column `model`) splits every species except human (`[survey] split_models`), so each mouse model is its own group and
mouse models are never pooled; human datasets of one comparison are pooled. Human groups come first everywhere.

Comparisons: `[survey] contrasts`, default every contrast of `config/contrasts.toml` whose reference side is only the
control group (e.g. `ref = { disease = "control" }`). A dataset joins a comparison in a region when it has at least
`min_units` (3) case and reference units there.

## Analyses

**Composition.** Per dataset and region, nuclei per donor unit and cell class from the pseudobulk table (sorted nuclei
left out; datasets in `[rating] enriched_sort` left out entirely, as their shares are not tissue shares). Effect:
difference in mean logit share, case minus reference (shares with a 0.5 pseudocount), Welch SE. Datasets pooled by
DerSimonian-Laird random effects, with I²; BH FDR across the classes of a group.

**Consensus DEGs.** The edgeR fits of the DE cache per class and dataset (not the all-nuclei "ALL" pseudobulk, whose
expression mixes in composition; `de_all = true` adds it). Per gene: a weighted Stouffer z (weights
sqrt(n_case + n_ref), z from each p with the sign of its log fold change) gives the meta p (BH FDR per group x
class); an inverse-variance log fold change (SE of each fit = |logFC| / |z|) gives the effect, its SE and I² from
Cochran's Q. `k_same_direction` counts datasets whose log fold change has the pooled sign; `k_sig` those also
significant alone (padj < 0.05). A consensus DEG has FDR < `fdr`, a pooled |log2 fold change| >= `min_lfc` (0.5) and `k_same_direction` >= max(`min_datasets`,
`dir_share` x k).

**Gene modules.** Per class, region and dataset (`results/de_cache/<dataset>/input/<region>__<class>.csv.gz`; at least
`module_min_units` units and `module_min_dataset_genes` genes, so targeted imaging panels are skipped): log2 CPM, the
`module_genes` most variable genes with mean log2 CPM >= 1, Pearson correlation across units, average-linkage
clustering cut at 1 - `module_min_corr`, clusters of >= `module_min_size` genes (largest `module_max`). Modules of the
same group and class are matched across datasets by average-linkage Jaccard overlap (>= `module_jaccard`, at most one
module per dataset). A match found in >= `min_datasets` datasets is a consensus module: its genes are those in at
least half of its member modules (and >= 2). Weight = share of member modules holding the gene; kME = mean
correlation of the gene with the module score in the member datasets.
Each consensus module is scored per unit (mean z of its log2 CPM) in every dataset of its group that measured the
class, and tested per dataset against each comparison (Hedges' g), sex (male vs female, Hedges' g), age and the stage
(`[stage]` of contrasts.toml; Spearman rho as Fisher z, SE 1/sqrt(n-3)). Datasets pooled by DerSimonian-Laird, BH FDR
per factor. Sex and age are descriptive (all units, no adjustment for disease).

## The rating rule (deterministic)

For each pooled result with k datasets (k >= `min_datasets`, 2), `k_same` of them in the pooled direction
(share = k_same / k), FDR and I²:

| Verdict | Rule |
|---|---|
| Supported | FDR < `fdr` (0.05), share >= `dir_share` (0.75) and k_same >= 2 |
| Partly supported | FDR < `fdr` with a smaller share, or FDR < 0.25 with the share met |
| Inconclusive | otherwise |

Certainty starts **High** with k >= 3 and **Moderate** with k = 2, and drops one level each for I² > `i2_high` (0.5),
for I² > 0.75, for share < `dir_share`, and for a Partly supported verdict; Inconclusive is at most Low (floor Very
low). The verdict words are the claims' words so the page can colour them alike, but no finding is a test of a claim.

`findings.tsv` holds every pooled composition result, the DEGs rated Supported or Partly supported with |log2 FC| >= `min_lfc`, and each module's
pooled association with each comparison and with the stage (sex and age associations are in `module_meta.tsv`).

## Outputs (`results/survey/` or `--out`)

| File | Content |
|---|---|
| findings.tsv | the contract: finding_id, kind (composition, de_gene, module), species, model, cell_class, region, feature, direction, k_datasets, k_same_direction, effect, se, fdr, i2, genes, verdict, certainty; then contrast, label |
| composition.tsv | per dataset (`level` dataset: est, se, p, n_case, n_ref, prop_case, prop_ref) and pooled rows (k, k_same, est, se, p, fdr, i2, tau2, verdict, certainty) |
| de_consensus.tsv | rated DEGs (Supported or Partly supported) with k, k_same, k_sig, est, se, zs, p, fdr, i2 |
| de_summary.tsv | per group x class: genes pooled, consensus up and down |
| modules.tsv | module_id, gene, weight, kme |
| module_info.tsv, module_recurrence.tsv | each module's group, genes and datasets; per dataset whether it was found and its Jaccard overlap |
| module_assoc.tsv, module_meta.tsv | per dataset and pooled associations of the module scores |
| groups.tsv, params.json | each dataset's species and model, the options used |

Effect units: composition in logit share, DEGs in log2 fold change, modules in Hedges' g (comparisons, sex) or Fisher z
(age, stage). Finding ids: `SV:comp:<contrast>:<species[-model]>:<region>:<class>`,
`SV:de:...:<class>:<gene>`, `SV:mod:<factor>:<module_id>`.

## Private datasets and the atlas

With `[release] private_datasets` set, the survey is run a second time without them into `results/survey/public/`;
`oktopy atlas --public` reads only that folder (none: no tab), so no pooled number includes a private dataset.

The atlas reads `results/survey/` by default. Override (e.g. a check build from a survey written elsewhere):
`$OKTOPY_SURVEY_DIR`, `$<PREFIX>_SURVEY_DIR` or `[survey] dir`.

## Options (`config/project.toml [survey]`, all optional)

`contrasts`, `split_models`, `min_datasets` (2), `fdr` (0.05), `dir_share` (0.75), `i2_high` (0.5), `min_units` (3),
`exclude_classes` (["Unknown"]), `min_lfc` (0.5), `de_all` (false), `enriched_sort` (default `[rating] enriched_sort`), `de_keep` (60 DEGs per group x
class x direction on the page), `module_genes` (1500), `module_min_units` (10), `module_min_size` (20),
`module_min_corr` (0.3), `module_jaccard` (0.15), `module_min_dataset_genes` (3000), `module_max` (12),
`findings_top` (20) and `findings_min_k` (3): the gene findings written to `findings.tsv`
(and used by `oktopy translation` and `oktopy repurpose`) are the Supported genes in at least `findings_min_k`
datasets (every dataset of a smaller group), the `findings_top` with the largest |effect / se| per species x model x
region x comparison x class x direction; every consensus gene stays in `de_consensus.tsv`. `dir`.
