#!/usr/bin/env python3
"""Build the GitHub Pages site: python3 site/build.py [--out _site]

Copies the page, the compiler as it is in src/, and the programs the page opens with.
"""
import argparse
import json
import pathlib
import shutil
import subprocess

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
PAGE = ["index.html", "kit.css", "theme.css", "kit.js", "app.js", "fonts"]
PROGRAMS = [HERE / "programs/EGGS.cob", ROOT / "examples/PLASMA.cob", HERE / "programs/JULIA.cob"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="_site")
    out = pathlib.Path(ap.parse_args().out)
    shutil.rmtree(out, ignore_errors=True)
    (out / "data").mkdir(parents=True)
    for name in PAGE:
        (shutil.copytree if (HERE / name).is_dir() else shutil.copy)(HERE / name, out / name)
    shutil.copytree(ROOT / "src", out / "src")
    commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    (out / "data/site.json").write_text(json.dumps({
        "commit": commit,
        "triangle": (ROOT / "examples/TRIANGLE.cob").read_text(),
        "programs": [{"name": p.stem, "source": p.read_text()} for p in PROGRAMS]}))
    print(f"built {out}")


if __name__ == "__main__":
    main()
