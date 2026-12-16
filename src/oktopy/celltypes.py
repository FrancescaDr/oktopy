"""The cell-type report of each harmonised dataset, for the atlas's dataset pages: an embedding, the genes that mark
each cell class, and how the classes compare with the authors' labels and with an independent marker call.

Usage: oktopy celltypes [DATASET ... | all] [--force] [--out DIR]

Reads harmonised/<dataset>.h5ad (raw counts; obs cell_class, author_cell_type, and disease, donor, sex, region when
present) and writes, under DIR (default: the project's results/):
  celltypes/<dataset>.json   classes (>= min_cells cells, the order of cell_classes in config/harmonise.toml, Unknown
                             left out), n_cells (all cells), genes and gene_class (the top DEGs of each class, grouped
                             by the class they mark), mean and frac (classes x genes: mean log1p CP10k and share of
                             cells with a count), z (mean z-scored over classes, for the heatmap), degs {class: [[gene,
                             log2 fold change, share of cells in the class, share outside, adjusted p]]}, and
                             annotation: kind (author | leiden | none), mapping [[author label, class, cells]] (the
                             largest labels, the rest summed per class as "(other labels)"), the confusion matrix of
                             harmonised class x marker call (counts and row shares), per-label agreement, labels whose
                             markers disagree (flagged), marker_check (cell-weighted agreement), method and notes.
  umaps/<dataset>.json       x, y (0..1000) of up to n_show cells (stratified by class, random drawing order) and
                             codes c, a, d, o, s into classes, authors (top 40 + "other"), disease, donors (top 60 +
                             "other") and sex; source says where the embedding came from.

How (the same for every field):
  subsample      up to n_sub cells stratified by class (each class keeps min(n, 200), the rest proportional; seed 0);
                 per-class statistics are not biased by the stratification, n_cells count all cells
  normalising    log1p(counts per 10k, library size = all genes of the cell)
  DEGs           one-vs-rest Wilcoxon (scanpy rank_genes_groups) over at most n_deg cells per class, genes detected
                 in >= 1% of those cells, mitochondrial and ribosomal genes left out; kept: log2 fold change >= 1,
                 adjusted p < 0.05, detected in >= 20% of the class; a gene goes to the class where its statistic is
                 highest; top 8 per class (6 with > 8 classes, 5 with > 16)
  marker call    oktopy.harmonise: scanpy score_genes on the [markers] lists of config/harmonise.toml, then
                 `classify` per cell (the label check of `oktopy harmonise`); the confusion matrix rows are the
                 harmonised classes, the columns the marker calls
  embedding      an embedding in obsm (X_umap, X_UMAP, umap, X_tsne ...) when there is one; otherwise normalise,
                 2,000 highly variable genes (seurat), PCA 30, 15 neighbours, UMAP (random_state 0) on the subsample
When author_cell_type holds Leiden clusters (leiden_*: the dataset had no author labels and oktopy.harmonise labelled
clusters by markers), kind is "leiden" and the page says so; the marker check is then a per-cell vs per-cluster
consistency check of the same marker lists.

Options ([celltypes] in config/project.toml, all optional): n_sub (50000), n_deg (1500), n_show (6000), min_cells
(20), top_genes (by number of classes, see above), notes (TSV with dataset, label_source, notes; default
inventory/celltypes_notes.tsv) whose text the page shows. Datasets done already are skipped unless --force.

The atlas reads DIR = results/ unless [atlas] celltypes_dir or $<PREFIX>_CELLTYPES_DIR (or $OKTOPY_CELLTYPES_DIR)
names another folder holding celltypes/ and umaps/ (e.g. a trial run written with --out). JSONs written by a project's
own scripts (the earlier schema: classes, genes, mean, frac, n_cells, gene_class, annotation; umaps: x, y, c, a, d)
still render.
"""
import argparse
import json
import os
import re
import sys
import time
from pathlib import Path

import numpy as np

from oktopy import __version__
from oktopy import config as cfg

OPT = cfg.CONFIG.get("celltypes", {})
N_SUB = int(OPT.get("n_sub", 50_000))
MIN_SUB = 200
N_DEG = int(OPT.get("n_deg", 1500))
N_SHOW, MIN_SHOW = int(OPT.get("n_show", 6000)), 30
MIN_CELLS = int(OPT.get("min_cells", 20))
MAX_MAP = 80
N_AUTHOR, N_DONOR = 40, 60
MIN_FLAG = 30          # labels with at least this many checked cells can be flagged
SEED = 0
OBSM_KEYS = ["X_umap", "X_UMAP", "umap", "UMAP", "X_umap_2d", "X_tsne", "X_TSNE"]
NOISE = re.compile(r"^(MT-|mt-|MRP[SL]\d|Mrp[sl]\d|RP[SL]\d|Rp[sl]\d|RPLP|Rplp)")
CLASS_COL, LABEL_COL = "cell_class", "author_cell_type"
UNKNOWN = "Unknown"


# ------------------------------------------------------------------ where the atlas reads the reports
def source_dir():
    """Folder holding celltypes/ and umaps/ for the atlas: $<PREFIX>_CELLTYPES_DIR, $OKTOPY_CELLTYPES_DIR,
    [atlas] celltypes_dir, else results/."""
    raw = (cfg.env("CELLTYPES_DIR") or os.environ.get("OKTOPY_CELLTYPES_DIR")
           or cfg.CONFIG.get("atlas", {}).get("celltypes_dir"))
    if not raw:
        return cfg.RESULTS
    p = Path(os.path.expanduser(os.path.expandvars(str(raw))))
    return p if p.is_absolute() else cfg.REPO / p


def celltypes_data(datasets, root=None):
    """The cell-type report of each dataset (celltypes/<dataset>.json); none: nothing added."""
    d = Path(root or source_dir()) / "celltypes"
    if not d.is_dir():
        return {}
    out = {ds: json.loads((d / f"{ds}.json").read_text()) for ds in datasets.dataset if (d / f"{ds}.json").exists()}
    return {"celltypes": out} if out else {}


def umaps_data(datasets, n=3000, root=None):
    """Embeddings of the datasets (umaps/<dataset>.json), thinned to n points each for the page; none: nothing added.
    Keys: classes, authors, disease, donors, sex, x, y (0..1000), c, a, d, o, s (indices)."""
    d = Path(root or source_dir()) / "umaps"
    if not d.is_dir():
        return {}
    out = {}
    for ds in datasets.dataset:
        f = d / f"{ds}.json"
        if not f.exists():
            continue
        u = json.loads(f.read_text())
        k = len(u["x"])
        step = max(1, -(-k // n))
        keep = range(0, k, step)
        out[ds] = {"classes": u["classes"], "authors": u.get("authors", []), "disease": u.get("disease", []),
                   "donors": u.get("donors", []), "sex": u.get("sex", []),
                   "source": u.get("source", ""), "n_cells_total": u.get("n_cells_total", k),
                   **{key: [u[key][i] for i in keep] for key in ("x", "y", "c", "a", "d", "o", "s") if key in u}}
    return {"umaps": out} if out else {}


def atlas_data(db, public=False):
    """atlas.py reads the reports itself (celltypes_data, umaps_data with the dataset table): nothing more here."""
    return {}


# ------------------------------------------------------------------ helpers
def stratified(labels, n_target, min_per, rng):
    """Indices of a class-stratified subsample: each class keeps min(n_c, min_per), the rest proportional."""
    labels = np.asarray(labels)
    n = len(labels)
    if n <= n_target:
        return np.arange(n)
    classes, inv, counts = np.unique(labels, return_inverse=True, return_counts=True)
    base = np.minimum(counts, min_per)
    if base.sum() >= n_target:
        base = np.minimum(counts, max(1, n_target // len(classes)))
    left = n_target - base.sum()
    spare = counts - base
    extra = np.floor(spare / spare.sum() * left).astype(int) if spare.sum() > 0 else np.zeros_like(base)
    quota = base + np.minimum(extra, spare)
    out = []
    for k in range(len(classes)):
        idx = np.flatnonzero(inv == k)
        out.append(rng.choice(idx, size=int(quota[k]), replace=False) if quota[k] < len(idx) else idx)
    return np.sort(np.concatenate(out))


def labels_of(obs, col, missing="unknown"):
    if col not in obs:
        return np.full(len(obs), missing, dtype=object)
    s = obs[col].astype("object").where(obs[col].notna(), missing).astype(str)
    return s.replace({"nan": missing, "": missing, "NaN": missing, "None": missing}).to_numpy()


def to_grid(xy):
    """Coordinates as integers 0..1000, aspect ratio kept (robust to a few far outliers)."""
    lo, hi = np.percentile(xy, 0.1, axis=0), np.percentile(xy, 99.9, axis=0)
    span = float(max(hi - lo)) or 1.0
    g = (xy - (lo + hi) / 2) / span * 1000 + 500
    return np.clip(np.rint(g), 0, 1000).astype(int)


def codes(values, top=None, other="other"):
    """(names, codes): names by frequency (the top `top`, the rest as `other`)."""
    import pandas as pd
    vc = pd.Series(values).value_counts()
    names = list(vc.index)
    if top and len(names) > top:
        names = names[:top - 1] + [other]
    pos = {v: i for i, v in enumerate(names)}
    oth = pos.get(other, len(names) - 1)
    return [str(x) for x in names], [pos.get(v, oth) for v in values]


def class_order(present):
    from oktopy import harmonise as hm
    order = [c for c in hm.CELL_CLASSES if c != UNKNOWN]
    return [c for c in order if c in present] + sorted(c for c in present if c not in order and c != UNKNOWN)


def lognorm(X):
    """log1p CP10k of a csr counts matrix (library size = the cell's total)."""
    import scipy.sparse as sp
    X = sp.csr_matrix(X, dtype=np.float32, copy=True)
    tot = np.asarray(X.sum(axis=1)).ravel()
    scale = np.where(tot > 0, 1e4 / np.maximum(tot, 1e-12), 0.0).astype(np.float32)
    X = sp.diags(scale) @ X
    X = sp.csr_matrix(X)
    X.data = np.log1p(X.data)
    return X


def top_n(n_classes):
    t = OPT.get("top_genes")
    if t:
        return int(t)
    return 8 if n_classes <= 8 else 6 if n_classes <= 16 else 5


def notes_for(name):
    """label_source and notes of a dataset from the notes TSV ([celltypes] notes), else ("", "")."""
    import pandas as pd
    p = Path(OPT.get("notes", "inventory/celltypes_notes.tsv"))
    p = p if p.is_absolute() else cfg.REPO / p
    if not p.is_file():
        return "", ""
    t = pd.read_csv(p, sep="\t", dtype=str).fillna("")
    r = t[t.dataset == name]
    if r.empty:
        return "", ""
    r = r.iloc[0]
    return str(r.get("label_source", "")), str(r.get("notes", ""))


def previous_notes(name):
    """Notes of a report a project's own script wrote earlier (results/celltypes/<dataset>.json without 'engine')."""
    p = cfg.RESULTS / "celltypes" / f"{name}.json"
    try:
        doc = json.loads(p.read_text())
    except (OSError, ValueError):
        return ""
    return "" if doc.get("engine") else str(doc.get("annotation", {}).get("notes", ""))


def r3(v):
    return round(float(v), 3)


# ------------------------------------------------------------------ the parts of a report
def degs(L, var_names, cls, classes, rng):
    """Top DEGs per class: one-vs-rest Wilcoxon on log1p CP10k over at most N_DEG cells per class."""
    import anndata as ad
    import pandas as pd
    import scanpy as sc

    keep = []
    for c in classes:
        idx = np.flatnonzero(cls == c)
        keep.append(rng.choice(idx, N_DEG, replace=False) if len(idx) > N_DEG else idx)
    keep = np.sort(np.concatenate(keep)) if keep else np.array([], int)
    if len(classes) < 2 or not len(keep):
        return keep, [], {}, {}
    Ls = L[keep]
    det = np.asarray((Ls > 0).mean(axis=0)).ravel()
    gok = np.flatnonzero((det >= 0.01) & ~np.array([bool(NOISE.match(g)) for g in var_names]))
    b = ad.AnnData(Ls[:, gok], obs=pd.DataFrame({"g": pd.Categorical(cls[keep], categories=classes)},
                                                 index=[str(i) for i in range(len(keep))]))
    b.var_names = [str(var_names[i]) for i in gok]
    sc.tl.rank_genes_groups(b, "g", method="wilcoxon", pts=True, use_raw=False, tie_correct=False)
    tabs = {}
    for c in classes:
        t = sc.get.rank_genes_groups_df(b, group=c)
        t = t.rename(columns={"pct_nz_group": "pin", "pct_nz_reference": "pout", "logfoldchanges": "lfc",
                              "pvals_adj": "padj"})
        tabs[c] = t
    top = top_n(len(classes))
    best = {}  # gene -> (class, score): the class where its statistic is highest among the classes passing the filter
    cand = {}
    for c, t in tabs.items():
        ok = t[(t.lfc >= 1) & (t.padj < 0.05) & (t.pin >= 0.2)]
        if len(ok) < top:  # weak classes: the best positive genes
            ok = t[(t.lfc > 0) & (t.scores > 0)]
        ok = ok.sort_values("scores", ascending=False).head(top * 6)
        cand[c] = ok
        for g, s in zip(ok.names, ok.scores):
            if g not in best or s > best[g][1]:
                best[g] = (c, s)
    genes, gene_class, deg = [], {}, {}
    for c in classes:
        rows = [r for r in cand[c].itertuples() if best[r.names][0] == c][:top]
        deg[c] = [[str(r.names), r3(r.lfc), r3(r.pin), r3(r.pout), float(f"{r.padj:.3g}")] for r in rows]
        for r in rows:
            genes.append(str(r.names))
            gene_class[str(r.names)] = c
    return keep, genes, gene_class, deg


def marker_call(Xc, obs, var_names):
    """Per-cell marker class (oktopy.harmonise.marker_scores + classify, as the label check of `oktopy harmonise`)."""
    import anndata as ad
    from oktopy import harmonise as hm

    a = ad.AnnData(Xc, obs=obs.copy())
    a.var_names = list(var_names)
    a.obs_names = [str(i) for i in range(a.n_obs)]
    s = hm.marker_scores(a, max_cells=a.n_obs + 1)
    if s.shape[1] == 0:
        return None
    region = obs["region"].astype(str).values if "region" in obs else np.full(a.n_obs, "unknown")
    return hm.classify(s, region, min_sub=0.0).values.astype(str)


def annotation(name, auth_all, cls_all, auth_s, cls_s, call, classes, counts):
    import pandas as pd

    labs = pd.Series(auth_all)
    n_labels = int(labs.nunique())
    if (labs == "unknown").all():
        kind = "none"
    elif labs.str.startswith("leiden_").all():
        kind = "leiden"
    else:
        kind = "author"
    tab = pd.DataFrame({"a": auth_all, "c": cls_all}).value_counts().rename("n").reset_index()
    tab = tab.sort_values("n", ascending=False)
    shown, rest = tab.head(MAX_MAP), tab.iloc[MAX_MAP:]
    rank = {c: i for i, c in enumerate(classes + [UNKNOWN])}
    shown = shown.assign(r=shown.c.map(rank).fillna(len(rank))).sort_values(["r", "n", "a"], ascending=[True, False, True])
    mapping = [[str(a), str(c), int(n)] for a, c, n in zip(shown.a, shown.c, shown.n)]
    for c, n in rest.groupby("c").n.sum().items():
        mapping.append(["(other labels)", str(c), int(n)])

    ann = {"label_column": LABEL_COL, "kind": kind, "has_author_labels": kind == "author",
           "n_author_labels": n_labels if kind == "author" else 0, "n_clusters": n_labels if kind == "leiden" else 0,
           "mapping": mapping}
    if call is not None:
        rows = classes + ([UNKNOWN] if (cls_s == UNKNOWN).any() else [])
        cols = class_order(set(call)) + ([UNKNOWN] if (call == UNKNOWN).any() else [])
        ct = pd.crosstab(pd.Categorical(cls_s, categories=rows), pd.Categorical(call, categories=cols), dropna=False)
        ct = ct.loc[[r for r in rows if ct.loc[r].sum() > 0]]
        frac = ct.div(ct.sum(axis=1), axis=0)
        agree = {r: (r3(frac.loc[r, r]) if r in frac.columns else 0.0) for r in ct.index}
        ann["confusion"] = {"rows": list(ct.index.astype(str)), "cols": list(ct.columns.astype(str)),
                            "n": ct.values.astype(int).tolist(), "frac": [[r3(v) for v in row] for row in frac.values],
                            "agree": [agree[r] for r in ct.index]}
        t = pd.DataFrame({"a": auth_s, "c": cls_s, "m": call})
        t["ok"] = t.m == t.c
        full = labs.value_counts()
        per = []
        for (a, c), g in t.groupby(["a", "c"], sort=False):
            mm = g.m.value_counts()
            per.append([str(a), str(c), int(full.get(a, 0)), int(len(g)), r3(g.ok.mean()), str(mm.index[0]),
                        r3(mm.iloc[0] / len(g))])
        per.sort(key=lambda r: -r[2])
        ann["labels"] = per[:MAX_MAP]
        ann["flagged"] = [[a, c, nchk, ag, mm] for a, c, _, nchk, ag, mm, _ in per
                          if nchk >= MIN_FLAG and ag < 0.5 and c != UNKNOWN][:40]
        # cell-weighted agreement: each class's agreement weighted by all its cells (the subsample is stratified)
        w = {r: counts.get(r, 0) for r in ct.index}
        tot = sum(w.values()) or 1
        value = sum(agree[r] * w[r] for r in ct.index) / tot
        known = [r for r in ct.index if r != UNKNOWN]
        wk = sum(w[r] for r in known) or 1
        value_known = sum(agree[r] * w[r] for r in known) / wk
        what = ("per-cell marker class = the class given to the cell's Leiden cluster (a per-cell vs per-cluster "
                "consistency check of the same marker lists, not an independent confirmation)" if kind == "leiden"
                else "per-cell marker class = the class mapped from the cell's label")
        ann["marker_check"] = {
            "metric": "marker agreement (cell-weighted)", "value": r3(value), "value_known": r3(value_known),
            "n_checked": int(len(call)),
            "text": f"{value:.0%} of cells agree: {what}. Marker class: highest scanpy score_genes score on the "
                    f"config/harmonise.toml marker lists (oktopy.harmonise), over {len(call):,} cells subsampled by "
                    f"class, weighted by each class's cells." + (f" Without Unknown: {value_known:.0%}."
                                                                if abs(value_known - value) >= 0.005 else "")}
    return ann


def method_text(kind, label_source):
    if kind == "leiden":
        return ("No author cell labels (none released, or not readable): oktopy.harmonise clustered the cells (Leiden) "
                "and gave each cluster the class whose canonical markers (config/harmonise.toml) scored highest.")
    if kind == "none":
        return "No author cell labels; classes come from the dataset's loader."
    src = f" ({label_source})" if label_source else ""
    return (f"The authors' cell labels{src} were mapped to the project's cell classes by the loader's table, then "
            f"checked per cell against the canonical markers of config/harmonise.toml.")


def embedding(a, sub_idx, L_sub, rng):
    """(cell indices into a, 2-D coordinates, source text)."""
    import anndata as ad
    import scanpy as sc

    key = next((k for k in OBSM_KEYS if k in a.obsm and np.asarray(a.obsm[k]).shape[1] >= 2), None)
    if key is not None:
        emb = np.asarray(a.obsm[key])[:, :2].astype(float)
        keep = np.flatnonzero(np.isfinite(emb).all(axis=1))
        return keep, emb[keep], f"authors' embedding ({key})"
    tot = np.asarray(L_sub.sum(axis=1)).ravel()
    ok = tot > 0
    b = ad.AnnData(L_sub[ok])
    b.var_names = [str(v) for v in a.var_names]
    det = np.asarray((b.X > 0).sum(axis=0)).ravel()
    b = b[:, det > 0].copy()
    n_hvg = min(2000, b.n_vars)
    if b.n_vars > 2000:
        sc.pp.highly_variable_genes(b, n_top_genes=n_hvg, flavor="seurat")
        b = b[:, b.var["highly_variable"]].copy()
    n_pc = max(2, min(30, b.n_vars - 1, b.n_obs - 1))
    sc.pp.pca(b, n_comps=n_pc, random_state=SEED)
    sc.pp.neighbors(b, n_neighbors=15, n_pcs=n_pc, random_state=SEED)
    sc.tl.umap(b, random_state=SEED)
    hvg = f"{n_hvg} HVG (seurat)" if n_hvg == 2000 else f"all {n_hvg} measured genes"
    fit = f"{b.n_obs:,} cells subsampled by class" if len(sub_idx) < a.n_obs else f"all {b.n_obs:,} cells"
    return (sub_idx[ok], b.obsm["X_umap"],
            f"computed ({fit}; log1p CP10k, {hvg}, PCA {n_pc}, 15 neighbours, UMAP random_state {SEED})")


# ------------------------------------------------------------------ one dataset
def run(name, out_root, force=False):
    import anndata as ad
    import pandas as pd
    import scipy.sparse as sp

    f_ct, f_um = out_root / "celltypes" / f"{name}.json", out_root / "umaps" / f"{name}.json"
    if f_ct.exists() and f_um.exists() and not force:
        print(f"[{name}] done already, skipped (--force to redo)", flush=True)
        return "skipped"
    t0 = time.time()
    a = ad.read_h5ad(cfg.HARMONISED / f"{name}.h5ad")
    if a.n_obs == 0:
        print(f"[{name}] no cells, skipped", flush=True)
        return "empty"
    t_read = time.time() - t0
    obs = a.obs
    cls_all = labels_of(obs, CLASS_COL, UNKNOWN)
    auth_all = labels_of(obs, LABEL_COL)
    counts = pd.Series(cls_all).value_counts().to_dict()
    classes = [c for c in class_order(set(counts)) if counts.get(c, 0) >= MIN_CELLS]
    rng = np.random.default_rng(SEED)

    sub = stratified(cls_all, N_SUB, MIN_SUB, rng)
    Xc = a.X[sub]
    Xc = sp.csr_matrix(Xc) if not sp.issparse(Xc) else Xc.tocsr()
    L = lognorm(Xc)
    cls_s, auth_s = cls_all[sub], auth_all[sub]
    var = np.asarray(a.var_names).astype(str)

    # DEGs and the heatmap matrix
    rows = np.flatnonzero(np.isin(cls_s, classes))
    keep_rel, genes, gene_class, deg = degs(L[rows], var, cls_s[rows], classes, rng)
    sel = rows[keep_rel] if len(keep_rel) else rows
    gi = [int(np.flatnonzero(var == g)[0]) for g in genes]
    G = L[sel][:, gi].toarray() if gi else np.zeros((len(sel), 0))
    gc = cls_s[sel]
    mean = np.zeros((len(classes), len(genes)))
    frac = np.zeros((len(classes), len(genes)))
    for i, c in enumerate(classes):
        m = gc == c
        if m.any() and genes:
            mean[i], frac[i] = G[m].mean(axis=0), (G[m] > 0).mean(axis=0)
    sd = mean.std(axis=0)
    z = (mean - mean.mean(axis=0)) / np.where(sd > 0, sd, 1) if genes else mean

    # the marker call and the comparison with the labels
    call = marker_call(Xc, obs.iloc[sub].reset_index(drop=True), var)
    ann = annotation(name, auth_all, cls_all, auth_s, cls_s, call, classes, counts)
    label_source, notes = notes_for(name)
    notes = notes or previous_notes(name)
    ann["method"] = method_text(ann["kind"], label_source)
    extra = []
    if counts.get(UNKNOWN):
        extra.append(f"{counts[UNKNOWN]:,} cells Unknown (no class), not shown")
    small = [c for c in class_order(set(counts)) if 0 < counts.get(c, 0) < MIN_CELLS]
    if small:
        extra.append(f"classes with fewer than {MIN_CELLS} cells not shown: " +
                     ", ".join(f"{c} ({counts[c]})" for c in small))
    ann["notes"] = notes
    ann["notes_engine"] = "; ".join(extra)
    doc = {
        "dataset": name, "engine": f"oktopy {__version__}", "n_cells_total": int(a.n_obs), "n_genes": int(a.n_vars),
        "n_sub": int(len(sub)), "classes": classes, "n_cells": {c: int(counts[c]) for c in classes},
        "genes": genes, "gene_class": gene_class,
        "mean": [[r3(v) for v in row] for row in mean], "frac": [[r3(v) for v in row] for row in frac],
        "z": [[round(float(v), 2) for v in row] for row in z], "degs": deg,
        "deg_method": (f"one-vs-rest Wilcoxon on log1p CP10k over {len(sel):,} cells (at most {N_DEG:,} per class); "
                       f"log2 fold change >= 1, adjusted p < 0.05, detected in >= 20% of the class; top "
                       f"{top_n(len(classes))} per class"),
        "annotation": ann,
    }

    # embedding
    emb_idx, emb, source = embedding(a, sub, L, rng)
    e_cls = cls_all[emb_idx]
    show = rng.permutation(stratified(e_cls, N_SHOW, MIN_SHOW, rng))
    pick = emb_idx[show]
    classes_u = class_order(set(e_cls[show])) + ([UNKNOWN] if (e_cls[show] == UNKNOWN).any() else [])
    ci = {c: i for i, c in enumerate(classes_u)}
    authors, a_codes = codes(auth_all[pick], N_AUTHOR)
    disease = sorted(set(labels_of(obs, "disease")[pick]))
    di = {d: i for i, d in enumerate(disease)}
    xy = to_grid(emb[show])
    um = {"dataset": name, "engine": f"oktopy {__version__}", "source": source, "n_cells_total": int(a.n_obs),
          "classes": classes_u, "authors": authors, "disease": disease,
          "x": xy[:, 0].tolist(), "y": xy[:, 1].tolist(), "c": [ci[v] for v in e_cls[show]], "a": a_codes,
          "d": [di[v] for v in labels_of(obs, "disease")[pick]]}
    for col, key, nm, top in (("donor", "o", "donors", N_DONOR), ("sex", "s", "sex", None)):
        vals = labels_of(obs, col)[pick]
        if col in obs and not (vals == "unknown").all():
            um[nm], um[key] = codes(vals, top)
    del a, Xc, L

    for f, d in ((f_ct, doc), (f_um, um)):
        f.parent.mkdir(parents=True, exist_ok=True)
        tmp = f.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(d, separators=(",", ":")))
        os.replace(tmp, f)
    mc = ann.get("marker_check", {}).get("value")
    print(f"[{name}] {len(classes)} classes, {len(genes)} DEGs, kind {ann['kind']}, marker agreement {mc}, "
          f"{len(ann.get('flagged', []))} flagged labels, umap {source.split(' (')[0]}; read {t_read:.0f} s, "
          f"total {time.time() - t0:.0f} s", flush=True)
    return "ok"


def all_datasets():
    return sorted(p.stem for p in cfg.HARMONISED.glob("*.h5ad"))


def main(argv=None):
    ap = argparse.ArgumentParser(prog="oktopy celltypes", description=__doc__.split("\n")[0])
    ap.add_argument("datasets", nargs="*", help="dataset names or 'all' (default: [pipeline] datasets, else all)")
    ap.add_argument("--force", action="store_true", help="redo datasets done already")
    ap.add_argument("--out", help="folder for celltypes/ and umaps/ (default: results/)")
    a = ap.parse_args(sys.argv[1:] if argv is None else argv)
    names = a.datasets
    if names == ["all"] or not names:
        names = all_datasets() if names == ["all"] or not cfg.DATASETS else list(cfg.DATASETS)
    out = Path(a.out).expanduser().resolve() if a.out else cfg.RESULTS
    failed = []
    for name in names:
        try:
            run(name, out, a.force)
        except Exception as e:  # report and go on with the next dataset
            import traceback
            traceback.print_exc()
            print(f"[{name}] FAILED: {type(e).__name__}: {e}", flush=True)
            failed.append(name)
    if failed:
        print("failed:", " ".join(failed), flush=True)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
