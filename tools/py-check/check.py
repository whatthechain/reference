#!/usr/bin/env python3
"""Independent re-implementation of @whatthechain/scoring (standard library only).

Reads golden JSON files, recomputes normalised weights, overall, overall confidence, frontier and
ranking from their inputs with integer math only, and fails loudly on any mismatch.
Usage: check.py <golden file or directory>...
"""
import json, pathlib, sys

LEVELS = ["high", "medium", "low", "estimate"]  # strongest first


def normalise(w, crit):  # largest remainder; equal remainders go to the earlier criterion
    total = sum(w.get(c, 0) for c in crit)
    parts = [divmod(w.get(c, 0) * 100, total) for c in crit]
    out = [q for q, _ in parts]
    for i in sorted(range(len(crit)), key=lambda i: (-parts[i][1], i))[: 100 - sum(out)]:
        out[i] += 1
    return dict(zip(crit, out))


def overall(p, w, rules):  # round half even of sum(w*s)/sum(w); a null is skipped, never 0
    rated = [c for c in rules["criteria"] if w.get(c, 0) > 0 and p["scores"].get(c) is not None]
    gaps = [c for c in rules["criteria"] if w.get(c, 0) > 0 and p["scores"].get(c) is None]
    if not rated or (gaps and rules["null_policy"] == "not_fully_rated"):
        return None, gaps, None, "not_fully_rated"
    d = sum(w[c] for c in rated)
    q, r = divmod(sum(w[c] * p["scores"][c] for c in rated), d)
    q += 1 if 2 * r > d or (2 * r == d and q % 2 == 1) else 0  # round half even
    conf = max((p["confidence"][c] for c in rated), key=LEVELS.index)  # lowest weighted label
    return q, gaps, conf, rules["null_policy"] if gaps else "complete"


def check(path):
    g = json.loads(path.read_text(encoding="utf-8"))
    live = [p for p in g["products"] if not p.get("retired")]
    front = {c: max((p["scores"][c] for p in live if p["scores"].get(c) is not None), default=None)
             for c in g["rules"]["criteria"]}
    errors = [] if front == g["frontier"] else [f"frontier: {front} != {g['frontier']}"]
    for case in g["cases"]:
        rules = {**g["rules"], **case.get("rules", {})}
        w, got = case["weights"], {}
        if normalise(w, rules["criteria"]) != case["normalised_weights"]:
            errors.append(f"{case['name']}: normalised weights differ")
        for p in g["products"]:
            got[p["id"]] = overall(p, w, rules)
        ranked = sorted((p["id"] for p in live if got[p["id"]][0] is not None),
                        key=lambda i: (-got[i][0], [ord(ch) for ch in i]))  # code points, no locale
        expect = {
            "overall": {i: v[0] for i, v in got.items()},
            "confidence": {i: v[2] for i, v in got.items()},
            "null_policy": {i: v[3] for i, v in got.items()},
            "ranking": [{"id": i, "overall": got[i][0], "gaps": got[i][1]} for i in ranked],
            "not_fully_rated": sorted((p["id"] for p in live if got[p["id"]][0] is None), key=lambda i: [ord(ch) for ch in i]),
        }
        errors += [f"{case['name']}.{k}: {v} != {case[k]}" for k, v in expect.items() if case[k] != v]
    return errors


files = [f for a in sys.argv[1:] for f in (sorted(pathlib.Path(a).rglob("*.json")) if pathlib.Path(a).is_dir() else [pathlib.Path(a)])]
failed = False
for f in files:
    errs = check(f)
    failed |= bool(errs)
    print(("FAIL " if errs else "ok   ") + str(f), *("  " + e for e in errs), sep="\n" if errs else "")
if not files or failed:
    sys.exit("py-check: " + ("no golden files found" if not files else "MISMATCH against the golden files"))
