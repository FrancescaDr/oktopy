# oktopy 0.10.0: shared rules for the parallel work (dev note, removed before release)

Plan: /home/icb/sergio.salas/notebooks/pd_striatum/pd_sc_replication/scratch/oktopy_next_release_plan.md
(the user's decisions: version 0.10.0; drug candidates owner-only until the user approves (`[repurpose] public = false`
default, never in `--public` pages unless set true); claim-free survey in its own tab; metadata may be filled from
papers by agents; apply to the lung fibrosis field first).

## Where things are
- Base branch `release-0.10` (worktree .../oktopy_010/wt). Each workstream has its own worktree and branch
  `r010-<key>` under .../oktopy_010/<key>. Commit only on your branch. Never push, never tag, never touch other
  worktrees, the main checkout ~/notebooks/oktopy-framework, or any project repo's git history.
- Python: `~/miniconda3/envs/spatial_agent/bin/python` (pandas 2.3, scanpy, anndata). Run from the source tree:
  `PYTHONPATH=<your worktree>/src`. Tests: `cd <worktree> && $PY -m pytest -q tests` (≈2 min).
- Node for page checks: `PATH=/ictstr01/groups/ml01/datasets/projects/2025_pdstriatum_sergio.salas/oktopy_010/nodeenv/bin:$PATH`
  `NODE_PATH=/ictstr01/groups/ml01/datasets/projects/2025_pdstriatum_sergio.salas/oktopy_010/jsh/node_modules`
  `node tests/js/atlas_harness.cjs <page.html> --max 10` renders every route in jsdom; must print `"ok": true`.
- Test project: lung fibrosis, `~/notebooks/lung_fibrosis_claims` (read-only for you: do not edit or commit there;
  write outputs to its data dir only under new subfolders named in your brief). Its data:
  `/lustre/groups/ml01/datasets/projects/2025_pdstriatum_sergio.salas/lung_fibrosis_claims/` (harmonised/*.h5ad,
  results/{store,pseudobulk,de_cache,tests,umaps,celltypes...}). Build its atlas with your code:
  `cd ~/notebooks/lung_fibrosis_claims && PYTHONPATH=<wt>/src $PY -m oktopy atlas --out <your out dir>/lung_atlas.html`
  (the "made for oktopy 0.7.0" warning is expected).
- Heavy compute (reading h5ad, DE): never on the login node. `srun -p cpu_p --qos cpu_normal -c 8 --mem 64G -t 2:00:00 ...`
  (hpc-submit04 has a Lustre fault; set TMPDIR to a folder on group Lustre; QOS limit 2 TB memory per user).
- Private data: GLIAD / MGH striatum datasets (PD field) never appear in a public export. Public pages are built with
  `--public`; new tables must respect `public` in `atlas_data(db, public)` (use `cfg` public-dataset helpers as
  existing code does).

## Plug-in points (already in release-0.10)
- Page: `src/oktopy/atlas/shell.html`, `atlas/css/*.css`, `atlas/js/*.js`, joined in name order into one script by
  `atlas.template_text()`. All files share ONE global scope: a new top-level name must not repeat one in another file
  (tests/test_synthesis.py checks). Prefix new top-level names with your key (e.g. `gls`, `svy`, `tl`, `tr`, `rp`).
- Tabs: in your own js file call `navAdd(view, label, order, hidden)`; define `pages.<view> = (arg1, arg2) => html`.
  Orders in use: home 10, summary 20, consensus 30, claims 40, papers 50, datasets 60, cells 70, genes 80,
  programmes 90, regions 100, overview 150, methods 170, ask 180, graph 190. New: survey 110, timeline 120,
  translation 130, repurpose 140, glossary (no tab; linked from ⓘ and Methods).
- Router: after rendering it calls `drawUmaps()`. If your page needs post-render work, define a function and ask me
  (the integrator) to call it, or use a `setTimeout(...,0)` from your page function. Do not edit 990_router.js or
  010_core.js / 000_core.css unless your brief says so; put new helpers and CSS in your own files
  (`atlas/js/<nnn>_<key>.js`, `atlas/css/<nnn>_<key>.css`). If you need a core change, make it minimal and list it in
  your final report.
- Data: a module `src/oktopy/<name>.py` with `atlas_data(db, public) -> dict` is picked up by `atlas.section_data`
  (names: glossary, celltypes, datasets_report, survey, timeline, translation, repurpose) and returns {} when its
  outputs do not exist. CLI: `oktopy <command>` maps to `<module>.main(argv)` (celltypes, datasets-report, survey,
  timeline, translation, repurpose already registered in cli.py; add a line to cli.py's usage text for yours).
- Outputs of new steps go under `cfg.RESULTS / "<name>"/`; curated inputs under the project's `claims/` or
  `inventory/`; options under a `[<name>]` table in config/project.toml, all optional with sensible defaults.

## Style (the user's preferences, keep to them)
White page, Source Serif 4 + IBM Plex Sans, hairline rules, colour only for data, no gradients, no boxed rounded
cards, no Inter. Visual first, short text. Text blocks use the full content width (`--measure`). Mouse models are
never pooled as "mouse": each model is its own column/group; human first, mouse models last. Verdict colours (one
palette everywhere): supported green, partly supported light green, contested yellow/amber, not supported red,
untested grey. Long lists: two columns or top N + "show all". Every chart has a one-line reading guide.

## Data contract between workstreams
`results/survey/findings.tsv` (written by `oktopy survey`, read by translation and repurpose):
finding_id, kind (composition|de_gene|module), species, model, cell_class, region, feature (gene, module id or the
class), direction (up|down), k_datasets, k_same_direction, effect (meta estimate), se, fdr, i2, genes (; list for
modules), verdict, certainty. Modules also `results/survey/modules.tsv` (module_id, gene, weight).

## Done means
Your tests pass (`pytest -q tests`), the lung atlas built with your branch passes the harness, docs updated
(docs/*.md for new commands, CHANGELOG "Unreleased 0.10.0" bullet), work committed on your branch with author
`sergiomarco25 <55990938+sergiomarco25@users.noreply.github.com>` and trailer
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Rating rules (2.2.0) and every existing verdict stay
unchanged. Final report: what you built, files touched, any core change, what you could not verify, and any
screenshot-worthy page paths for the user.
