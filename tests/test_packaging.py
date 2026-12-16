"""What a fresh clone and an installed package hold: every file of the project template, the worked example and the
skill is tracked by git (an ignore rule once left the example's loaders out of the repository), and the package-data
globs of pyproject.toml cover them. Standard library only; skipped outside a git checkout."""
import fnmatch
import shutil
import subprocess
import tomllib
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
PKG = ROOT / "src" / "oktopy"
DATA_DIRS = ("template", "example", "skill", "atlas")  # atlas/: the page parts, joined at build time


def _data_files():
    return sorted(p.relative_to(ROOT).as_posix() for d in DATA_DIRS for p in (PKG / d).rglob("*")
                  if p.is_file() and "__pycache__" not in p.parts and p.suffix != ".pyc")


def test_atlas_parts_are_all_in_the_page():
    """Every part under atlas/ reaches the built page: template_text() globs css/*.css and js/*.js, so a part with
    another extension, or in a subfolder, would be dropped without a word."""
    import sys
    sys.path.insert(0, str(ROOT / "src"))
    from oktopy import atlas
    parts = [p for p in (PKG / "atlas").rglob("*") if p.is_file() and "__pycache__" not in p.parts]
    joined = atlas.template_text()
    stray = [p.relative_to(PKG).as_posix() for p in parts
             if p.name != "shell.html" and (p.parent.name not in ("css", "js") or p.suffix not in (".css", ".js"))]
    assert not stray, f"never joined into the page (template_text globs atlas/css/*.css and atlas/js/*.js): {stray}"
    for p in parts:
        if p.suffix in (".css", ".js") and p.parent.name in ("css", "js"):
            head = next((ln for ln in p.read_text().splitlines() if ln.strip()), "")
            assert head in joined, f"{p.name} is not in the built page"


def test_package_data_is_tracked_by_git():
    if shutil.which("git") is None or not (ROOT / ".git").exists():
        pytest.skip("not a git checkout")
    tracked = set(subprocess.run(["git", "ls-files", "src/oktopy"], cwd=ROOT, capture_output=True, text=True,
                                 check=True).stdout.splitlines())
    untracked = [f for f in _data_files() if f not in tracked]
    assert not untracked, f"not in git (check .gitignore): {untracked}"


def test_package_data_globs_cover_the_data():
    globs = tomllib.loads((ROOT / "pyproject.toml").read_text())["tool"]["setuptools"]["package-data"]["oktopy"]
    rel = [Path(f).relative_to("src/oktopy").as_posix() for f in _data_files()]
    missed = [f for f in rel if not any(fnmatch.fnmatch(f, g) or fnmatch.fnmatch(f, g.replace("/**/", "/"))
                                        for g in globs)]
    assert not missed, missed
    for f in ("de_cache.R", "de_sensitivity.R", "atlas/shell.html", "atlas/js/010_core.js", "atlas/css/000_core.css", "methods.toml"):
        assert any(fnmatch.fnmatch(f, g) or fnmatch.fnmatch(f, g.replace("/**/", "/")) for g in globs), f


def test_atlas_is_byte_reproducible(store_db, tmp_path):
    """The same store must give the same page: a set reaching the JSON once made the bytes depend on the hash seed,
    which breaks a release checksum. (The end-to-end test checks this too, but it needs R and is often skipped.)"""
    import os
    import sys
    env = {**os.environ, "OKTOPY_PROJECT": os.environ["OKTOPY_PROJECT"], "PYTHONPATH": str(ROOT / "src")}
    pages = []
    for seed in ("0", "1"):
        out = tmp_path / f"seed{seed}.html"
        r = subprocess.run([sys.executable, "-m", "oktopy", "atlas", "--db", str(store_db), "--out", str(out)],
                           cwd=env["OKTOPY_PROJECT"], env={**env, "PYTHONHASHSEED": seed},
                           capture_output=True, text=True, timeout=900)
        assert r.returncode == 0, r.stdout[-2000:] + r.stderr[-2000:]
        pages.append(out.read_bytes())
    assert pages[0] == pages[1], "the atlas is not byte-reproducible across PYTHONHASHSEED"
