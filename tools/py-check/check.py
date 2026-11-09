#!/usr/bin/env python3
"""Independent re-implementation of @whatthechain/scoring (standard library only).

Reads golden JSON files, recomputes normalised weights, overall, overall confidence, frontier and
ranking from their inputs with integer math only, and fails loudly on any mismatch. Given a release
bundle.json, it recomputes each category's frontier, overall and overall confidence under the
default weights, checks that the scores are those of the bundled assessments (library), and the
sha256 of every input file below --root (default: the current directory).
Usage: check.py [--root DIR] <golden file or directory | bundle.json>...
"""
import hashlib, json, pathlib, sys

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
    na = set(p.get("not_applicable", []))  # does not apply (rule 8): left out, not a gap
    gaps = [c for c in rules["criteria"] if w.get(c, 0) > 0 and p["scores"].get(c) is None and c not in na]
    pub = rules.get("publication")  # method 1.5.0: ranked only at min_rated_share % of the applicable weight
    if pub:
        app = sum(w[c] for c in rules["criteria"] if w.get(c, 0) > 0 and c not in na)
        held = sum(w[c] for c in rated) * 100 >= pub["min_rated_share"] * app
        held = held and all(p["scores"].get(c) is not None for c in pub.get("required_criteria", []))
    if not rated or (gaps and rules["null_policy"] == "not_fully_rated") or (pub and not held):
        return None, gaps, None, "not_fully_rated"
    d = sum(w[c] for c in rated)
    q, r = divmod(sum(w[c] * p["scores"][c] for c in rated), d)
    q += 1 if 2 * r > d or (2 * r == d and q % 2 == 1) else 0  # round half even
    conf = max((p["confidence"][c] for c in rated), key=LEVELS.index)  # lowest weighted label
    return q, gaps, conf, rules["null_policy"] if gaps else "complete"


def check(path):
    g = json.loads(path.read_text(encoding="utf-8"))  # a golden file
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


CONTENT = ["categories", "changes", "committee", "method", "products", "registers", "sources", "wording"]


def check_bundle(b, root):
    errors = []
    for cid, cat in b["categories"].items():
        w = cat["default_weights"]
        pub = b["library"]["method"]["catalogues"].get(cid, {}).get("publication")
        rules = {**b["rules"], "criteria": list(w), **({"publication": pub} if pub else {})}
        live = [p for p in cat["products"].values() if not p.get("retired")]
        front = {c: max((p["scores"][c] for p in live if p["scores"].get(c) is not None), default=None) for c in w}
        errors += [] if front == cat["frontier"] else [f"{cid}.frontier: {front} != {cat['frontier']}"]
        for pid, p in cat["products"].items():
            o, _, conf, _ = overall(p, w, rules)
            if (o, conf) != (p["overall_default"], p.get("overall_confidence")):
                errors.append(f"{pid}: overall {o} ({conf}) != {p['overall_default']} ({p.get('overall_confidence')})")
    assessed = {a["product_id"]: a["criteria"] for a in b["library"]["assessments"]}
    for cat in b["categories"].values():
        for pid, p in cat["products"].items():
            crit = assessed.get(pid, {})
            lib = {c: crit.get(c, {}).get("score") for c in sorted(set(p["scores"]) | set(crit))}
            errors += [] if lib == {c: p["scores"].get(c) for c in lib} else [f"{pid}: scores {p['scores']} != library {lib}"]
            na = sorted(c for c, v in crit.items() if v.get("applicable") is False)
            errors += [] if na == sorted(p.get("not_applicable", [])) else [f"{pid}: not_applicable {p.get('not_applicable', [])} != library {na}"]
    files = sorted(f.relative_to(root).as_posix() for d in CONTENT for f in (root / d).rglob("*")
                   if f.is_file() and f.name != "README.md" and not any(x.startswith(".") for x in f.relative_to(root).parts))
    errors += [] if files == sorted(b["checksums"]) else [f"checksums list {sorted(b['checksums'])}, inputs are {files}"]
    for f, digest in b["checksums"].items():
        actual = "sha256:" + hashlib.sha256((root / f).read_bytes()).hexdigest() if (root / f).is_file() else "missing"
        errors += [] if actual == digest else [f"{f}: {actual} != {digest}"]
    return errors


args = sys.argv[1:]
root = pathlib.Path(args.pop(args.index("--root") + 1) if "--root" in args else ".")
args = [a for a in args if a != "--root"]
files = [f for a in args for f in (sorted(pathlib.Path(a).rglob("*.json")) if pathlib.Path(a).is_dir() else [pathlib.Path(a)])]
failed = False
for f in files:
    doc = json.loads(f.read_text(encoding="utf-8"))
    errs = check_bundle(doc, root) if "checksums" in doc else check(f)
    failed |= bool(errs)
    print(("FAIL " if errs else "ok   ") + str(f), *("  " + e for e in errs), sep="\n" if errs else "")
if not files or failed:
    sys.exit("py-check: " + ("no files to check" if not files else "MISMATCH against the golden files or bundle"))
