# The cell-type report of each dataset (`oktopy celltypes`, 0.10.0)

    oktopy celltypes [DATASET ... | all] [--force] [--out DIR]

One engine step writes, for every harmonised dataset, the two files the atlas's dataset page draws (they were written
by each project's own scripts before 0.10, so the report differed between fields):

- `results/celltypes/<dataset>.json`: the top DEGs of each cell class (one-vs-rest Wilcoxon on log1p CP10k over a
  class-stratified subsample, at most 1,500 cells per class; log2 fold change >= 1, adjusted p < 0.05, detected in >= 20%
  of the class; mitochondrial and ribosomal genes left out; each gene goes to the class where its statistic is highest),
  their mean expression z-scored over classes, and the annotation account: the authors' label -> class table, a
  per-cell marker call (`oktopy.harmonise` marker scores on the `[markers]` of `config/harmonise.toml`, then `classify`,
  as `oktopy harmonise`'s label check), the confusion matrix harmonised class x marker call, the agreement of each label
  and the labels whose markers disagree (>= 30 checked cells, under half agreeing).
- `results/umaps/<dataset>.json`: an embedding (the authors' from `obsm` when there is one, otherwise UMAP on the
  subsample), thinned to 6,000 cells stratified by class, with codes for class, authors' label, diagnosis, donor and sex.

When `author_cell_type` holds Leiden clusters (`leiden_*`), the dataset had no author labels and `oktopy harmonise`
labelled the clusters by markers: the report records `kind = "leiden"`, the page says "No author labels; Leiden clusters
labelled by markers" and the confusion matrix is a consistency check of the same markers, not an independent
confirmation.

Reading the h5ad files needs memory: run it on a compute node (e.g. `srun -c 8 --mem 200G oktopy celltypes all`);
on the lung fibrosis field (29 datasets, up to 470,000 cells) a dataset took 30 s to 3 min.

`--out DIR` writes `DIR/celltypes/` and `DIR/umaps/` instead of `results/`; to build an atlas from such a trial run,
set `[atlas] celltypes_dir = "DIR"` or `$<PREFIX>_CELLTYPES_DIR=DIR`. Options: `[celltypes]` in
[config.md](config.md). Text the page shows per dataset (where the labels come from, loader notes) can be given in
`inventory/celltypes_notes.tsv` (`dataset`, `label_source`, `notes`); without it, the notes of a report a project's
own script wrote earlier are kept.

On the page: the annotation account comes first (a key-value strip, the alluvial of the authors' labels to the classes,
the confusion matrix with each class's agreement and the flagged labels), then the DEG heatmap across the full width
(classes x genes, genes grouped under the class they mark; the earlier dot plot behind a toggle). The embedding's
controls (colour by class, authors' label, diagnosis, donor, sex; dot size, label size, plot size) are delegated event
handlers checked by `tests/js/atlas_harness.cjs`. Reports in the earlier schema still render.
