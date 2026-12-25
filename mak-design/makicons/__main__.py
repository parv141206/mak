"""makicons command line.

  python3 -B -m makicons analyze [--names a,b]           analyse (cached) and print class counts
  python3 -B -m makicons build STYLE [--tint C] [--out DIR] [--sizes ...]
        STYLE: dark | clear-dark | clear-light | tinted | tinted-light | all
        --tint: accent name (blue, teal, green, yellow, orange, red, pink, purple, slate) or #hex;
                'all' builds every accent
  python3 -B -m makicons review [--round N] [--names a,b]    contact sheets -> ~/.cache/mak-icons/review
  python3 -B -m makicons sample [--n 60] [--seed S] [--out DIR] random-sample sheet per built theme (default DIR ~/.cache/mak-icons/out)
"""
import argparse
import collections
import os
import sys
import time
from pathlib import Path

from . import color, pipeline, raster, styles


def main(argv=None):
    ap = argparse.ArgumentParser(prog="makicons", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["analyze", "build", "review", "sample", "report"])
    ap.add_argument("style", nargs="?")
    ap.add_argument("--src", default=str(raster.SRC_THEME / "apps" / "scalable"))
    ap.add_argument("--tint", default="blue")
    ap.add_argument("--out", default=str(Path.home() / ".local" / "share" / "icons"))
    ap.add_argument("--sizes", default=",".join(map(str, styles.SIZES)))
    ap.add_argument("--names", default=None)
    ap.add_argument("--jobs", type=int, default=os.cpu_count())
    ap.add_argument("--round", default="1")
    ap.add_argument("--n", type=int, default=100)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args(argv)
    names = a.names.split(",") if a.names else None

    if a.cmd == "analyze":
        t = time.time()
        res = pipeline.analyze_all(a.src, names, a.jobs)
        c = collections.Counter(r[1] for r in res)
        print(f"{len(res)} icons in {time.time() - t:.1f}s:", dict(c))
        for n, cls, m, dt in res:
            if cls == "error":
                print("  error", n, m)
        return
    if a.cmd == "build":
        sizes = tuple(int(s) for s in a.sizes.split(","))
        todo = []
        stys = ["dark", "clear-dark", "clear-light", "tinted", "tinted-light"] if a.style == "all" else [a.style]
        for st in stys:
            if st.startswith("tinted"):
                tints = list(color.ACCENTS) if a.tint == "all" else a.tint.split(",")
                todo += [(st, t) for t in tints]
            else:
                todo.append((st, None))
        for st, tint in todo:
            if tint:
                color.parse(tint)  # validate early
            out, counts, dt, errs = pipeline.build(a.src, st, tint, a.out, sizes, names, a.jobs)
            print(f"{out}  {dt:.1f}s  {counts}")
            for n, e in errs[:10]:
                print("  ", n, e)
        return
    from . import review
    if a.cmd == "review":
        review.review(a.src, a.round, names, a.jobs)
    elif a.cmd == "sample":
        review.sample(a.src, a.n, a.seed, a.jobs, a.out if a.out != ap.get_default('out') else None)
    elif a.cmd == "report":
        review.report(a.src, a.jobs)


if __name__ == "__main__":
    main()
