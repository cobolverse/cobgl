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
PAGE = ["index.html", "kit.css", "theme.css", "kit.js", "app.js", "fonts", "cob-tour"]
PROGRAMS = [
    {"name": "SWARM", "what": "A vertex program that hands records to a pixel program: 1,500 flying letters.",
     "files": [HERE / "programs/SWARM.cob", HERE / "programs/STAMP.cob"], "mode": "points", "count": 1500, "blend": "over"},
    {"name": "SMOKE", "what": "WORKING-STORAGE that outlives the frame: every pixel remembers its soot.",
     "files": [HERE / "programs/SMOKE.cob"]},
    {"name": "DUMP", "what": "Text, REDEFINES and COMP-3: one number stored four ways, and its real bytes.",
     "files": [HERE / "programs/DUMP.cob"]},
    {"name": "MARQUEE", "what": "CALL: the letters are drawn by DRAW-TEXT, another COBOL program.",
     "files": [HERE / "programs/MARQUEE.cob"]},
    {"name": "EGGS", "what": "A ray for every pixel, walking until it meets something.", "files": [HERE / "programs/EGGS.cob"]},
    {"name": "PLASMA", "what": "Three waves and a ripple.", "files": [ROOT / "examples/PLASMA.cob"]},
    {"name": "JULIA", "what": "Square a number, add another, repeat.", "files": [HERE / "programs/JULIA.cob"]},
]


def describe(program):
    """A program with its sources in it. Of two files, the first is the vertex program."""
    roles = ["vertex", "pixel"] if len(program["files"]) == 2 else ["pixel"]
    return {**program, "files": [{"name": f.name, "role": r, "source": f.read_text()} for f, r in zip(program["files"], roles)]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="_site")
    out = pathlib.Path(ap.parse_args().out)
    shutil.rmtree(out, ignore_errors=True)
    (out / "data").mkdir(parents=True)
    for name in PAGE:
        if (HERE / name).is_dir():
            shutil.copytree(HERE / name, out / name, ignore=shutil.ignore_patterns("check.mjs"))
        else:
            shutil.copy(HERE / name, out / name)
    shutil.copytree(ROOT / "src", out / "src")
    commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    (out / "data/site.json").write_text(json.dumps({
        "commit": commit,
        "programs": [describe(p) for p in PROGRAMS]}))
    print(f"built {out}")


if __name__ == "__main__":
    main()
