# Study timeline and blind spots (`oktopy timeline`, 0.10.0)

Arranges the field's papers in the order they were published and asks, for each one: what did it add that was new,
and does that hold in the data today? Then it lists the blind spots: data the field does not have yet.

```
oktopy timeline [--db STORE] [--out DIR] [--dates TSV] [--equivalence TSV]
```

Reads the claim store (claims, their ratings, consensus statements, claim relations, tests, untested categories) and
the harmonised donor tables (`<dataset>_donors.tsv`). Never changes a rating. Run after `oktopy rating` / `store`,
before `oktopy atlas`.

## Order

Publication date from, in increasing priority: the store's `source.year`; a `published` column of the store's source
table or of `inventory/papers.tsv`; `inventory/publication_dates.tsv`; `--dates`. Date tables have columns
`paper_id`, `published` (YYYY, YYYY-MM or YYYY-MM-DD) and optionally `date_source`. Ties are listed by paper id. Two
papers whose dates agree at the precision both have (the same day; the same year when one has only the year) are
**concurrent**: neither repeats the other, and a finding both report is **co-discovered** (new for both, counted
once in the curve). Without month or day, every paper of a year is concurrent with the others of that year, so add
dates when the order within a year matters (agents may fill them from PubMed).

## New, repeat, contradiction

Each species is its own track (human first; a claim naming two species is in both). Claims are taken in date order;
a claim is equivalent to an earlier one when (first rule that applies):

1. `claims/claim_equivalence.tsv` (claim_id, equivalent_to, optional relation `equivalent` | `contradicts` |
   `distinct`) says so — `distinct` keeps a pair apart whatever the other rules say;
2. the store relates them as the same finding (claim_relation `agrees_with`);
3. same consensus statement with the same stance and the same claim direction (`[timeline] statement_rule = false`
   turns this off when the statements are broad themes);
4. same feature and direction: same claim family (composition and state enrichment = abundance; DE of a gene or a
   pathway = expression; other types alone), overlapping cell classes, and the same genes (one list inside the other,
   or Jaccard >= `gene_jaccard`, 0.5); a composition claim about a whole cell class matches on the classes; claims
   naming no genes match on their subject text.

Equivalent to a claim of a strictly earlier paper: **repeat**; only to a concurrent paper: **co-discovered**; else
**new**. A claim **contradicts** an earlier one with the same feature and the opposite direction, or the opposite
stance in the same statement; it **overturns** it when it holds and the earlier claims it contradicts do not.

Outcomes: holds = Supported / Likely supported / Partly supported (and Supported (no effect)); not holding = Likely
not / Contradicted / No effect; unsettled = Inconclusive; untested. A repeat **confirms** when it holds.

## Contribution score

Sum over the findings a study introduced (new or co-discovered) of verdict weight x certainty weight of its best claim
in that finding. Defaults: Supported 1, Likely supported 0.75, Partly supported 0.5, any other verdict 0; High 1,
Moderate 0.75, Low 0.5, Very low 0.25 (`[timeline] verdict_weights`, `certainty_weights`). Repeats and findings that
do not hold add nothing; the score rewards findings that were new and that the data bear out.

## Figures (atlas tab "Timeline")

- **Knowledge over time**: cumulative distinct findings (black) and those that hold (green), one step per study.
- **What each study added**: one bar per study, oldest first: new claims by outcome, then repeats (confirmed or not);
  ⟂ counts contradictions; the contribution score at the right.
- **Saturation**: per study the share of its claims that are new and hold, against the date, with a least-squares
  line; the sentence says rising / flat / falling (more than ±2 percentage points per year).
- A table per track; the three largest contributions in bold.

## Blind spots

- **Coverage matrix**: cell class x species/model (inventory/datasets.tsv `model`, human first, mouse models apart) x
  modality x region; each cell = donors with >= `min_cells` (10) cells of the class, cases / controls. Cases are the
  disease values a contrast in config/contrasts.toml compares with controls; other diseases are left out. Cells with
  fewer than `thin_donors` (10) on a side are outlined.
- **Demographics**: per species/model, donors by sex, with a stage, and datasets reporting ancestry.
- **Claims untested because of data**: the untested categories `data` and `modality` by code (store table
  `claim_untested`, else computed with `oktopy.untested`).
- **Datasets the field does not have yet**, ranked by claims served, with a sentence from the counts: the data or
  modality each untested claim needs (grouped by species and need); thin coverage cells, counting the claims tested
  in that species/model that are inconclusive; donors of both sexes or with stage when claims are about sex or stage
  and the donors lack them. Top `top_wanted` (15) on the page; all in `wanted.tsv`.

## Outputs (`results/timeline/`, or `--out`)

`studies.tsv`, `claims.tsv` (status, finding id, repeat_of, co_with, contradicts, outcome, weight), `coverage.tsv`,
`demographics.tsv`, `untested_data.tsv`, `wanted.tsv`, `timeline.json` (the page's data) and `timeline_public.json`
(without claims of `[release] private_papers` and without `private_datasets`; `oktopy atlas --public` reads only this
one).

The atlas reads from `results/timeline/`, or from `$OKTOPY_TIMELINE_DIR` when set (a check build that must not write
into a project's results). No outputs: no tab.

## Settings (`[timeline]` in config/project.toml, all optional)

`min_cells` 10, `thin_donors` 10, `gene_jaccard` 0.5, `top_wanted` 15, `statement_rule` true, `verdict_weights`,
`certainty_weights`.
