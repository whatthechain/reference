#!/usr/bin/env python3
"""Independent re-implementation of @whatthechain/scoring (standard library only).

Reads golden JSON files, recomputes normalised weights, overall, overall confidence, frontier and
ranking from their inputs with integer math only, and fails loudly on any mismatch. Given a release
bundle.json, it recomputes each category's frontier, overall and overall confidence under the
default weights, checks that the scores are those of the bundled assessments (library), and the
sha256 of every input file below --root (default: the current directory).
Usage: check.py [--root DIR] <golden file or directory | bundle.json>...
"""
import calendar, datetime, hashlib, json, pathlib, re, sys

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


CONTENT = ["categories", "changes", "committee", "countries", "licences", "measurements", "method", "products", "registers", "sources", "translations", "wording"]
DESK_ONLY = {"tier", "reach", "desk_ceiling", "gaps"}  # ADR-155: never in a release, nor natural persons
PERSON_KEYS = {"person", "persons", "individual", "individuals"}


def leaks(v, at, desk=frozenset(), persons=frozenset()):  # desk-only keys, person keys and `type: person` anywhere below v
    if isinstance(v, list):
        return [e for i, x in enumerate(v) for e in leaks(x, f"{at}[{i}]", desk, persons)]
    if not isinstance(v, dict):
        return []
    is_desk = lambda k: k in DESK_ONLY or k in desk or k.startswith("reach_")
    return [f"{at}.{k}: " + ("desk-only field" if is_desk(k) else "natural person")
            for k, x in v.items() if is_desk(k) or k in PERSON_KEYS or k in persons or (k == "type" and x == "person")] + \
        [e for k, x in v.items() for e in leaks(x, f"{at}.{k}", desk, persons)]


# PF-M1: an offer also refuses the desk's search log and notes, and more keys that would name a person
OFFER_DESK = {"searched", "note"}
OFFER_PERSONS = {"founder", "founders", "ceo", "director", "directors", "executive", "executives", "team_members",
                 "people", "employee", "employees", "contact", "contacts"}
PROTOCOL_METRICS = {"reported-volume": ["volume_24h"], "reserves": ["reserves_value", "liabilities_value", "reserve_ratio"],
                    "asset-list": ["listed_assets"], "web-security": []}  # a reported metric only in its protocol
SNAPSHOT_PAYLOAD = {"web-security": ("domain", "checks"), "asset-list": ("source", "assets")}


def dicts(v, at):  # every object below v with its path
    if isinstance(v, list):
        return [d for i, x in enumerate(v) for d in dicts(x, f"{at}[{i}]")]
    if not isinstance(v, dict):
        return []
    return [(at, v)] + [d for k, x in v.items() for d in dicts(x, f"{at}.{k}")]


def due(day, lag):  # the first day a period ending (or a snapshot taken) on `day` may be published
    y, m, d = map(int, day.split("-"))
    return (datetime.date(y, m, d) + datetime.timedelta(days=lag)).isoformat()


def check_offers(lib, ev, ids):  # PF-M1: offers of scored products, facts only (never a score input)
    errors, offers = [], lib.get("offers", [])
    rated = {a["product_id"]: a.get("rated_for") for a in lib["assessments"]}
    pids = [f["product_id"] for f in offers]
    errors += [] if pids == sorted(set(pids)) else ["offers: not sorted by product_id or duplicated"]
    for f in offers:
        pid, at = f["product_id"], f"offers.{f['product_id']}"
        errors += leaks(f, at, OFFER_DESK, OFFER_PERSONS)
        if pid not in ids:
            errors.append(f"{at}: unknown product")
            continue
        errors += [f"{at}.market: {f['market']} is not the assessment's rated_for {rated.get(pid)}"] if f["market"] != rated.get(pid) else []
        errors += [f"{at}.by_market.{f['market']}: the file's own market"] if f["market"] in f.get("by_market", {}) else []
        for where, d in dicts(f, at):
            errors += [f"{where}: unknown evidence id {r}" for r in d.get("evidence", []) if r not in ev.get(pid, set())]
            errors += [f"{where}: amount without currency"] if "amount" in d and "currency" not in d else []
            errors += [f"{where}.method: third-party count (never in the reference)"] if d.get("method") == "third-party" else []
    return errors


def check_snapshots(lib, ids, proto, generated_at):  # PF-M1: dated observations under a snapshot protocol
    errors, files = [], lib.get("measurement_snapshots", [])
    keys = [(f["protocol"], f["product_id"]) for f in files]
    errors += [] if keys == sorted(set(keys)) else ["measurement_snapshots: not sorted by protocol and product_id or duplicated"]
    for f in files:
        at, pr = f"measurement_snapshots.{f['protocol']}.{f['product_id']}", proto.get(f["protocol"])
        errors += leaks(f, at) + ([f"{at}: unknown product"] if f["product_id"] not in ids else [])
        if pr is None or pr["version"] != f["protocol_version"]:
            errors.append(f"{at}: protocol {f['protocol']} {f['protocol_version']} not in measurement_protocols")
            continue
        errors += [f"{at}: protocol {f['protocol']} is not a snapshot protocol"] if pr.get("kind", "series") != "snapshot" else []
        own = SNAPSHOT_PAYLOAD.get(f["protocol"])
        errors += [f"{at}: no snapshot payload for protocol {f['protocol']}"] if own is None else []
        snaps = f["snapshots"]
        errors += [f"{at}: {len(snaps)} snapshots, at most 12"] if len(snaps) > 12 else []
        days = [x["observed_on"] for x in snaps]
        errors += [] if days == sorted(set(days)) else [f"{at}: snapshots not sorted by observed_on or a date twice"]
        for i, x in enumerate(snaps):
            errors += [f"{at}.snapshots[{i}]: taken {x['observed_on']}, not closed for publication on {generated_at[:10]}"] \
                if due(x["observed_on"], pr["published_after_days"]) > generated_at[:10] else []
            other = {k for p in SNAPSHOT_PAYLOAD.values() for k in p} - set(own or ())
            errors += [f"{at}.snapshots[{i}]: {k} missing" for k in own or () if k not in x]
            errors += [f"{at}.snapshots[{i}].{k}: not under {f['protocol']}" for k in sorted(other) if k in x]
            sym = [a["symbol"] for a in x.get("assets", [])]
            errors += [] if sym == sorted(set(sym)) else [f"{at}.snapshots[{i}].assets: not sorted by symbol or a symbol twice"]
    return errors


KIND_ONLY = {"compensation": "theft", "action": "enforcement", "authority": "enforcement", "reported": "vulnerability",
             "disclosed": "vulnerability", "fixed": "vulnerability", "unfixed": "vulnerability", "severity": "vulnerability"}


PARTIAL = re.compile(r"\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?")  # start, end: YYYY, YYYY-MM or YYYY-MM-DD


def is_day(d):
    try:
        return isinstance(d, str) and len(d) == 10 and datetime.date.fromisoformat(d).isoformat() == d
    except ValueError:
        return False


def is_partial(d):
    return isinstance(d, str) and PARTIAL.fullmatch(d) is not None and (len(d) < 10 or is_day(d))


def first_day(d):  # of the period a partial date names
    return d + "-01-01" if len(d) == 4 else d + "-01" if len(d) == 7 else d


def last_day(d):
    if len(d) == 4:
        return d + "-12-31"
    return f"{d}-{calendar.monthrange(int(d[:4]), int(d[5:7]))[1]:02d}" if len(d) == 7 else d


def check_events(f, srcs, lic, at):  # the events amendment: coverage per kind and the cross-field rules
    errors, cov, ev = [], {}, f["events"]
    errors += [f"{at}.coverage.{k}: {c[k]} not YYYY-MM-DD" for c in f.get("coverage", []) for k in ("from", "to") if not is_day(c[k])]
    if errors:
        return errors
    quoted = "must be a quoted date ('2021', '2021-05' or '2021-05-14')"  # a bundle is JSON: a string
    dates = {i: [f"{at}.events[{i}].{k}: {e[k]} " + ("not YYYY, YYYY-MM or YYYY-MM-DD" if isinstance(e[k], str) else quoted)
                 for k in ("start", "end") if k in e and not is_partial(e[k])] +
             [f"{at}.events[{i}].{k}: {e[k]} not YYYY-MM-DD" for k in ("reported", "disclosed", "fixed") if k in e and not is_day(e[k])]
             for i, e in enumerate(ev)}
    errors += [x for i in dates for x in dates[i]]
    ok = [i for i in dates if not dates[i]]  # the date rules below need well-formed dates
    for i in ok:  # plain string order, which also orders the precisions: '2021' < '2021-05' < '2021-05-14'
        if i > 0 and i - 1 in ok and (ev[i - 1]["start"], ev[i - 1]["id"]) > (ev[i]["start"], ev[i]["id"]):
            errors.append(f"{at}.events[{i}]: not sorted by start, then id")
    for c in f.get("coverage", []):
        errors += [f"{at}.coverage: {c['from']} after {c['to']}"] if c["from"] > c["to"] else []
        errors += [f"{at}.coverage: kind {k} covered twice" for k in c["kinds"] if k in cov]
        cov.update({k: c for k in c["kinds"] if k not in cov})
    for i, e in enumerate(ev):
        a = f"{at}.events[{i}]"
        if i not in ok:
            continue
        c = cov.get(e["kind"])
        # the first day of the start's period: coverage ends on the search date, so '2026-11' searched on 2026-11-09 is inside
        if "coverage" in f and (c is None or not c["from"] <= first_day(e["start"]) <= c["to"]):
            errors.append(f"{a}: start {e['start']} outside the coverage of {e['kind']}")
        errors += [f"{a}: ongoing with an end"] if "end" in e and e.get("ongoing") else []
        errors += [f"{a}: end before start"] if last_day(e.get("end", e["start"])) < first_day(e["start"]) else []
        errors += [f"{a}: fixed with unfixed"] if "fixed" in e and e.get("unfixed") else []
        errors += [f"{a}: fixed before reported"] if "fixed" in e and e.get("reported", e["fixed"]) > e["fixed"] else []
        errors += [f"{a}: amount without currency or currency without amount"] if ("amount" in e) != ("currency" in e) else []
        errors += [f"{a}: amount_basis must go with an amount"] if ("amount" in e or "amount_usd" in e) != ("amount_basis" in e) else []
        errors += [f"{a}.{k}: only for kind {kind}" for k, kind in KIND_ONLY.items() if k in e and e["kind"] != kind]
        errors += [f"{a}.authority: must be a non-empty list"] if "authority" in e and (not isinstance(e["authority"], list) or not e["authority"]) else []
        if e.get("amount_basis") == "tracker" and not any(
                not lic.get(s, "TODO(").strip().startswith("TODO(") for r in e["evidence"] for s in srcs.get(r, [])):
            errors.append(f"{a}: tracker amount without a cited source with a stated licence")
    return errors


def check_reasons(a, lib):  # criteria.*.reasons and rated_for, the error-level rules only (warnings stay in validate)
    errors, pid = [], a["product_id"]
    p = next((x for x in lib["products"] if x["id"] == pid), None)
    if a.get("rated_for") is not None and (p is None or a["rated_for"] not in p["availability"]):
        errors.append(f"{pid}.rated_for: {a['rated_for']} not in availability")
    defs = {c["id"]: c for c in lib["method"]["catalogues"].get(p["category"] if p else "", {}).get("criteria", [])}
    for cid, v in a["criteria"].items():
        rs, d = v.get("reasons"), defs.get(cid)
        if rs is None or d is None:
            continue
        sub, at = d.get("sub_criteria"), f"{pid}.criteria.{cid}.reasons"
        keys, top = ([i["id"] for i in sub["items"]], sub["scale"]) if sub else ([cid], 100)
        errors += [] if sorted(rs) == sorted(keys) else [f"{at}: keys {sorted(rs)} != {sorted(keys)}"]
        for k, r in rs.items():
            val = (v.get("sub_scores") or {}).get(k) if sub else v.get("score")
            below = isinstance(val, int) and val < top
            errors += [f"{at}.{k}.not_higher: only below {top} (is {val})"] if "not_higher" in r and not below else []
            errors += [f"{at}.{k}.evidence: {e} not in the criterion's evidence" for e in r.get("evidence", []) if e not in v.get("evidence", [])]
    return errors


def licence_errors(y, at, regimes, services):  # PP-M4: licences.ts licenceCatalogueIssues, the errors only
    r = regimes.get(y["regime"])
    errors = [] if r else [f"{at}.regime: {y['regime']} not in the catalogue"]
    family = "mica" if y["regime"] == "mica" or y["regime"].startswith("mica-") else "other"
    for k in y.get("services", []):
        errors += [f"{at}.services: {k} not in the catalogue"] if k not in services else []
        errors += [f"{at}.services: {k} is not a {family} service"] if k in services and services[k]["regime"] != family else []
    sub = y.get("subdivision")
    if r and sub is not None:
        country = r["jurisdiction"] != "EU" and len(r["jurisdiction"]) == 2
        errors += [] if country and sub.startswith(r["jurisdiction"] + "-") else [f"{at}.subdivision: {sub} not in {r['jurisdiction']}"]
    return errors


def check_licence_catalogue(lib):  # PP-M4: the catalogue's ids unique, its sources bundled, from <= until
    cat, src = lib.get("licences", {"regimes": [], "services": []}), {x["id"] for x in lib["sources"]}
    errors = []
    for key in ("regimes", "services"):
        ids = [x["id"] for x in cat[key]]
        errors += [f"licences.{key}: duplicate ids"] if len(ids) != len(set(ids)) else []
        for x in cat[key]:
            refs = ([x["source"]] if "source" in x else []) + list(x.get("label_sources", {}).values())
            errors += [f"licences.{key}.{x['id']}: unknown source {r}" for r in refs if r not in src]
            if "from" in x and "until" in x and first_day(x["from"]) > last_day(x["until"]):
                errors.append(f"licences.{key}.{x['id']}: from is after until")
    return errors


def check_research(lib, generated_at):  # RD-M1: research data beyond the ranking
    errors, ev = [], {f["product_id"]: {i["id"] for i in f["items"]} for f in lib["evidence"]}
    ids = {p["id"] for p in lib["products"]}
    cat = lib.get("licences", {"regimes": [], "services": []})
    regimes, services = {x["id"]: x for x in cat["regimes"]}, {x["id"]: x for x in cat["services"]}
    source_ids, released = {x["id"] for x in lib["sources"]}, generated_at[:10]
    errors += check_licence_catalogue(lib)
    cite = lambda pid, refs, at: [f"{at}: unknown evidence id {r}" for r in refs if r not in ev.get(pid, set())]
    for p in lib["products"]:
        at = p["id"]
        errors += leaks({k: p[k] for k in ("access", "entities") if k in p}, at)
        acc = p.get("access")
        if acc is not None and sorted(c for c, x in acc.items() if x["status"] == "available") != sorted(p["availability"]):
            errors.append(f"{at}: availability {p['availability']} != available access codes")
        for c, x in (acc or {}).items():
            errors += cite(at, x.get("evidence", []), f"{at}.access.{c}")
        ent = p.get("entities", {})
        for i, x in enumerate(ent.get("contracting", [])):
            errors += cite(at, x["evidence"], f"{at}.entities.contracting[{i}]")
            for l, y in enumerate(x.get("licences", [])):  # PP-M3: licences per entity
                errors += cite(at, y["evidence"], f"{at}.entities.contracting[{i}].licences[{l}]")
                errors += licence_errors(y, f"{at}.entities.contracting[{i}].licences[{l}]", regimes, services)
            held = {r["source"] for r in [x.get("register")] + [y.get("register") for y in x.get("licences", [])] if r}
            for c, y in enumerate(x.get("register_checks", [])):  # PP-M4: register searches
                where = f"{at}.entities.contracting[{i}].register_checks[{c}]"
                errors += cite(at, y["evidence"], where)
                errors += [f"{where}: the entity has an entry in {y['register']}"] if y["register"] in held else []
                errors += [f"{where}: searched on {y['checked_on']}, after the release"] if y["checked_on"] > released else []
            for r in [x.get("register")] + [y.get("register") for y in x.get("licences", [])]:
                errors += [f"{at}.entities.contracting[{i}]: unknown register source {r['source']}"] if r and r["source"] not in source_ids else []
            for y in x.get("register_checks", []):
                errors += [f"{at}.entities.contracting[{i}]: unknown register source {y['register']}"] if y["register"] not in source_ids else []
            if (x.get("role") == "service-provider") != ("services" in x):
                errors.append(f"{at}.entities.contracting[{i}]: services go with role service-provider, and only with it")
        for k in ("infrastructure_provider", "custodian"):
            parties = ent.get(k, [])
            # One party, or a list of them.
            for j, x in (enumerate(parties) if isinstance(parties, list) else [(None, parties)]):
                where = f"{at}.entities.{k}" + ("" if j is None else f"[{j}]")
                errors += cite(at, x["evidence"], where)
                errors += [f"{where}: product {x['product']} not in the release"] if x.get("product", at) not in ids else []
    for a in lib["assessments"]:
        errors += leaks({c: v.get("basis") for c, v in a["criteria"].items() if "basis" in v}, a["product_id"] + ".basis")
        errors += check_reasons(a, lib)
    lic = {x["id"]: x["licence"] for x in lib["sources"]}
    srcs = {f["product_id"]: {i["id"]: i["sources"] for i in f["items"]} for f in lib["evidence"]}
    for f in lib.get("events", []):
        errors += check_events(f, srcs.get(f["product_id"], {}), lic, f"events.{f['product_id']}")
    for key, items in (("events", "events"), ("traffic", "phases")):
        for f in lib.get(key, []):
            errors += leaks(f, f"{key}.{f['product_id']}")
            errors += [f"{key}: unknown product {f['product_id']}"] if f["product_id"] not in ids else []
            for i, x in enumerate(f[items]):
                errors += cite(f["product_id"], x["evidence"], f"{key}.{f['product_id']}.{items}[{i}]")
    proto = {x["id"]: x for x in lib.get("measurement_protocols", [])}
    snapped = {(f["protocol"], f["product_id"]) for f in lib.get("measurement_snapshots", [])}
    owner = {m: p for p, ms in PROTOCOL_METRICS.items() for m in ms}
    for f in lib.get("measurements", []):
        at, pr = f"measurements.{f['protocol']}.{f['product_id']}", proto.get(f["protocol"])
        errors += leaks(f, at) + ([f"{at}: unknown product"] if f["product_id"] not in ids else [])
        if pr is None or pr["version"] != f["protocol_version"]:
            errors.append(f"{at}: protocol {f['protocol']} {f['protocol_version']} not in measurement_protocols")
            continue
        errors += [f"{at}: snapshots belong in measurement_snapshots"] if "snapshots" in f else []
        if pr.get("kind", "series") == "snapshot" and (f["protocol"], f["product_id"]) not in snapped:
            errors.append(f"{at}: protocol {f['protocol']} takes snapshots, the file has none")
        sizes = [(o["amount"], o["currency"]) for o in pr.get("order_sizes", [])]
        for s in f["series"]:
            m = s["metric"]
            errors += [f"{at}: {m} belongs to protocol {owner[m]}"] if m in owner and owner[m] != f["protocol"] else []
            errors += [f"{at}: {m} is not a metric of protocol {f['protocol']}"] if f["protocol"] in PROTOCOL_METRICS and m not in PROTOCOL_METRICS[f["protocol"]] else []
            o = s.get("order")
            errors += [f"{at}: order {o['amount']} {o['currency']} not an order size of {f['protocol']}"] if sizes and o and (o["amount"], o["currency"]) not in sizes else []
            for q in s["periods"]:
                errors += [f"{at}: period ending {q['end']} not closed for publication on {generated_at[:10]}"] if due(q["end"], pr["published_after_days"]) > generated_at[:10] else []
    errors += check_snapshots(lib, ids, proto, generated_at)
    errors += check_offers(lib, ev, ids)
    return errors


COUNTRY_DESK_ONLY = {"searched", "LEGAL_REVIEW"}  # ADR-193 of the platform: search logs and desk markers stay on the desk
COUNTRY_KINDS = {"rule-change", "restriction", "capital-control", "freeze", "currency", "bank-failure", "expropriation",
                 "default", "listing", "state-control", "state-rescue"}


def country_cites(f):  # every evidence id a country fact cites: the fact, its pending items and sub-national notes
    ids = list(f.get("evidence", [])) + [e for p in f.get("pending", []) for e in p["evidence"]]
    sn = f.get("subnational") or {}
    for n in ([sn] if "units" in sn else list(sn.values())):
        for x in [n.get("low"), n.get("high")] + n.get("values", []):
            if x:
                ids += x.get("evidence", []) + [e for t in (x.get("tooltip") or {}).values() for e in t.get("evidence", [])]
        ids += n.get("evidence", [])
    return ids


def unit_tooltip_issues(f, sub, w):  # countries.ts checkFact: a unit's tooltip keys are the chart's tooltip fields
    sn, tips, errs = f.get("subnational") or {}, (sub.get("chart") or {}).get("tooltip", []), []
    for key, n in ([("", sn)] if "units" in sn else [(f".{k}", v) for k, v in sn.items()]):
        ends = [("low", n.get("low")), ("high", n.get("high"))] + [(f"values[{i}]", x) for i, x in enumerate(n.get("values", []))]
        errs += [f"{w}.subnational{key}.{at}.tooltip.{name}: not a tooltip field of the chart" for at, x in ends if x for name in (x.get("tooltip") or {}) if name not in tips]
    return errs


MISSING = object()


def field_issues(kind, v):  # catalogue-declared fields (countries.ts fieldValueIssues)
    if v is MISSING:
        return [f"required {kind} field missing"]
    if kind == "boolean":
        return [] if isinstance(v, bool) else ["not true or false"]
    if not isinstance(v, list) or not v:
        return ["not a non-empty list of languages"]
    errs = [f"[{i}]: not {{code, regional?}}" for i, x in enumerate(v) if not isinstance(x, dict) or set(x) - {"code", "regional"} or x.get("regional", True) is not True]
    codes = [x.get("code") for x in v if isinstance(x, dict)]
    errs += [f"[{i}]: code {c!r}" for i, c in enumerate(codes) if not (isinstance(c, str) and re.fullmatch(r"[a-z]{2,3}", c))]
    return errs + ([] if len(set(map(str, codes))) == len(codes) else ["each code once"])


CHART_FORM_TYPES = {"strip": {"number"}, "count": {"category", "boolean"}, "history": {"series"}, "recorded": {"amount"},
                    "rule": {"steps"}, "stage": {"category"}, "tally": {"number"}}
FILTER_TYPES = {"boolean", "languages"}
SHARED_TYPES = {"table", "list"}  # shared records only (data model of 2026-12-09, section 4)
ABSENCE_REASONS = ("not-covered-by-source", "not-in-dataset")  # countries.ts ABSENCE_REASONS (2026-12-16)
VALUE_REFS = {"definition", "register"}  # R4, R6: optional on every typed value that is a map
DATED_PART = re.compile(r"acquired-(before|from)-\d{4}-\d{2}-\d{2}")  # D15 part names; chart.part current (R2)


def end_issues(field, v):  # R3: {end: <code>} instead of a value, the code declared in the field's ends
    codes = [e["code"] for e in field.get("ends", [])]
    if not codes:
        return ["the field declares no ends"]
    if v["end"] not in codes:
        return [f"end {v['end']!r} is not a declared end"]
    return [] if not ({"value", "low", "high", "amount", "currency", "per"} & set(v)) and v.get("coverage") != "range" else ["an end has no value"]


def chart_value_issues(field, v, proposed=False):  # countries.ts fieldValueIssues for chart fields
    t, num = field["type"], (lambda x: isinstance(x, (int, float)) and not isinstance(x, bool))
    if t == "number":
        if proposed and num(v):
            return []
        if not isinstance(v, dict) or set(v) - {"value", "end", "period", "coverage", "low", "high", "scope_key", "note"} - VALUE_REFS:
            return ["not a number value"]
        if v.get("coverage") not in ("national", "federal-only", "range") or "period" not in v:
            return ["coverage or period"]
        if "end" in v:
            return end_issues(field, v)
        if v["coverage"] == "range":
            return [] if num(v.get("low")) and num(v.get("high")) and "value" not in v and v["low"] <= v["high"] else ["range needs low <= high and no value"]
        return [] if num(v.get("value")) and "low" not in v and "high" not in v else ["value must be a number"]
    if t == "category":
        return [] if v in [a["code"] for a in field["answers"]] else [f"{v!r} is not an answer"]
    if t == "amount":
        if isinstance(v, dict) and "end" in v:
            return end_issues(field, v)
        return [] if isinstance(v, dict) and num(v.get("amount")) and re.fullmatch(r"[A-Z]{3}", str(v.get("currency"))) else ["not an amount"]
    if t == "series":
        s = v.get("series") if isinstance(v, dict) else None
        return [] if isinstance(s, dict) and 1 <= len(s) <= 10 and all(re.fullmatch(r"\d{4}", k) and (x is None or num(x)) for k, x in s.items()) else ["not a series"]
    if t == "steps":
        st = v.get("steps") if isinstance(v, dict) else None
        if not isinstance(st, list) or not st or not all(isinstance(x, dict) and "from" in x for x in st):
            return ["not steps"]
        fr = [x["from"] for x in st]
        if field["unit"] != "date" and not all(num(x) for x in fr):
            return ["steps from must be numbers"]
        if any(type(a) is type(b) and b < a for a, b in zip(fr, fr[1:])):
            return ["steps must rise"]
        return ["currency steps need a currency"] if field["unit"] == "currency" and "currency" not in v else []
    if t in SHARED_TYPES:
        key, names = ("rows", field["columns"]) if t == "table" else ("items", field["items"])
        entries = v.get(key) if isinstance(v, dict) else None
        if not isinstance(entries, list) or "period" not in v or (t == "table" and not entries):
            return [f"not a {t}"]
        return [f"{key}[{i}]: keys {sorted(e) if isinstance(e, dict) else e} != {sorted(names)}" for i, e in enumerate(entries) if not isinstance(e, dict) or set(e) != set(names)]
    return [f"type {t}"]


def chart_issues(sub, at):  # countries.ts countrySubCriterionSchema chart rules
    ch, fields, errs = sub.get("chart"), sub.get("fields") or {}, []
    if ch is None:
        return errs
    errs += [f"{at}.fields.{k}: a {f['type']} field belongs in a shared record" for k, f in fields.items() if f["type"] in SHARED_TYPES]
    if ch["form"] == "none":
        return errs + [f"{at}.chart: {k} only with a form other than none" for k in ("field", "question", "basis", "more", "tooltip", "part", "order", "per", "universe") if k in ch]
    if "basis" not in ch and ({"order", "per", "universe"} & set(ch) or ch.get("part") == "current"):
        errs.append(f"{at}.chart: basis required (R1)")
    if "per" in ch and ch["form"] not in ("strip", "tally"):
        errs.append(f"{at}.chart: per population only on a strip or a tally")
    drawn = fields.get(ch.get("field"), {})
    errs += [f"{at}.fields.{k}: placement aside needs a definition (R4)" for k, f in fields.items() if f.get("placement") and not f.get("definition")]
    if drawn.get("placement") == "aside":
        errs.append(f"{at}.chart: {ch['field']} is placed aside: the chart draws another field")
    if ch.get("order") == "scale" and drawn.get("type") == "category":
        ends = [a.get("end") for a in drawn["answers"]]
        if ends.count("low") > 1 or ends.count("high") > 1 or ("low" in ends and ends[0] != "low") or ("high" in ends and ends[-1] != "high"):
            errs.append(f"{at}.chart: a scale has one low end first and one high end last at most")
    for name in [ch.get("field"), *ch.get("more", [])]:
        if name not in fields:
            errs.append(f"{at}.chart: field {name} is not declared")
    for name in ch.get("tooltip", []):  # countries.ts: a number or amount field, neither drawn nor under more
        if name not in fields:
            errs.append(f"{at}.chart: tooltip field {name} is not declared")
        elif fields[name]["type"] not in ("number", "amount"):
            errs.append(f"{at}.chart: a tooltip shows a number or an amount, not {fields[name]['type']}")
        if name == ch.get("field") or name in ch.get("more", []):
            errs.append(f"{at}.chart: {name} is drawn or listed under more, not a tooltip")
    t = fields.get(ch.get("field"), {}).get("type")
    if t is not None and t not in CHART_FORM_TYPES[ch["form"]]:
        errs.append(f"{at}.chart: form {ch['form']} does not draw {t}")
    if ch.get("part") == "current":
        if sub.get("parts") and not all(DATED_PART.fullmatch(p) for p in sub["parts"]):
            errs.append(f"{at}.chart: part current needs parts split by date")
    elif sub.get("parts") and ch.get("part") not in sub["parts"]:
        errs.append(f"{at}.chart: names no part of the sub-criterion")
    return errs


def shared_issues(c, ev_ok):  # countries.ts sharedRecordIssues and sharedRefIssues: the shared records (eu)
    errors, decl = [], c["catalogue"].get("shared_records", {})
    records = {r["record"]: r for r in c.get("shared", [])}
    ids = [r["record"] for r in c.get("shared", [])]
    errors += [] if ids == sorted(set(ids)) else ["countries.shared: not sorted or duplicated"]
    for rid, r in records.items():
        known = {i["id"]: i["sources"] for i in r["evidence"]}
        errors += [f"countries.shared.{rid}.evidence.{i['id']}: unknown source {s}" for i in r["evidence"] for s in i["sources"] if not ev_ok(s)]
        for fid, x in r["facts"].items():
            at, d = f"countries.shared.{rid}.{fid}", decl.get(rid, {}).get(fid)
            if d is None:
                errors.append(f"{at}: not declared in shared_records")
                continue
            cited = country_cites(x)
            errors += [f"{at}: unknown evidence id {e}" for e in cited if e not in known]
            for k, v in (x.get("fields") or {}).items():
                f = (d.get("fields") or {}).get(k)
                errors += [f"{at}.fields.{k}: not declared"] if f is None else [f"{at}.fields.{k}: {e}" for e in chart_value_issues(f, v)]
    for f in c["facts"]:
        for cid, entries in f["criteria"].items():
            for sid, entry in entries.items():
                for name, x in (entry["parts"] if "parts" in entry else {None: entry}).items():
                    for ref in x.get("shared_from", []):
                        rid, fid = ref.split("/", 1)
                        if rid in records and fid not in records[rid]["facts"]:
                            errors.append(f"{f['product_id']}.criteria.{cid}.{sid}: {ref} is not a fact of the shared record")
    return errors


def check_countries(lib):  # ADR-193 of the platform: the country comparison's facts (no scores)
    c = lib.get("countries")
    if c is None:
        return []
    errors, srcs = [], {x["id"] for x in lib["sources"]}
    def desk(v, at):
        if isinstance(v, list):
            return [e for i, x in enumerate(v) for e in desk(x, f"{at}[{i}]")]
        if not isinstance(v, dict):
            return []
        return [f"{at}.{k}: desk-only field" for k in v if k in COUNTRY_DESK_ONLY] + [e for k, x in v.items() for e in desk(x, f"{at}.{k}")]
    errors += desk(c, "countries")
    errors += leaks(c, "countries")
    rows = [r["id"] for r in c["rows"]]
    for key in ("rows", "facts", "evidence", "events"):
        ids = [x["id"] if key == "rows" else x["product_id"] for x in c.get(key, [])]
        errors += [] if ids == sorted(set(ids)) else [f"countries.{key}: not sorted or duplicated"]
        errors += [f"countries.{key}.{i}: no such row" for i in ids if key != "rows" and i not in rows]
    ev = {f["product_id"]: {i["id"]: i["sources"] for i in f["items"]} for f in c["evidence"]}
    for f in c["evidence"]:
        errors += [f"countries.evidence.{f['product_id']}.{i['id']}: unknown source {s}" for i in f["items"] for s in i["sources"] if s not in srcs]
    subs = {(cr["id"], s["id"]): s for cr in c["catalogue"]["criteria"] for s in cr["sub_criteria"] if cr.get("values") != "platform"}
    reasons = {r["code"] for r in c["catalogue"].get("absence_reasons", []) if r["code"] in ABSENCE_REASONS}
    platform = {cr["id"] for cr in c["catalogue"]["criteria"] if cr.get("values") == "platform"}
    for cr in c["catalogue"]["criteria"]:
        for sub in cr["sub_criteria"]:
            errors += chart_issues(sub, f"countries.catalogue.{cr['id']}.{sub['id']}")
    errors += shared_issues(c, lambda s: s in srcs)
    depth = {r["id"]: r.get("depth", "researched") for r in c["rows"]}
    errors += [f"countries.events.{f['product_id']}: a bulk-depth row has no events" for f in c.get("events", []) if depth.get(f["product_id"]) == "bulk"]
    for f in c["facts"]:
        pid, known = f["product_id"], ev.get(f["product_id"], {})
        bulk = depth.get(pid) == "bulk"
        errors += [f"{pid}.profile: unknown evidence id {e}" for e in f["profile"]["evidence"] if e not in known]
        seen = set()
        for cid, entries in f["criteria"].items():
            if cid in platform:
                errors.append(f"{pid}.criteria.{cid}: the platform fetches this criterion")
                continue
            for sid, entry in entries.items():
                at, sub = f"{pid}.criteria.{cid}.{sid}", subs.get((cid, sid))
                if sub is None:
                    errors.append(f"{at}: not in the catalogue")
                    continue
                seen.add((cid, sid))
                if "researched_rows" in sub and pid not in sub["researched_rows"]:
                    errors.append(f"{at}: not yet researched for this row (researched_rows)")
                if bulk and sub["speed"] != "bulk":
                    errors.append(f"{at}: a bulk-depth row records the bulk sub-criteria only")
                if (sub.get("chart") or {}).get("part") == "current" and "parts" in entry:
                    errors += [f"{at}.parts.{k}: not a part named by date" for k in entry["parts"] if not DATED_PART.fullmatch(k)]
                facts = entry["parts"] if "parts" in entry else {None: entry}
                if sub.get("parts") and set(facts) != set(sub["parts"]):
                    errors.append(f"{at}: parts {sorted(k for k in facts if k)} != {sub['parts']}")
                cited_all = set()
                if "parts" in entry:
                    errors += [f"{at}: unknown evidence id {e}" for e in entry.get("evidence", []) if e not in known]
                    cited_all |= {s for e in entry.get("evidence", []) for s in known.get(e, [])}
                for name, x in facts.items():
                    w = at + (f".parts.{name}" if name else "")
                    cited = country_cites(x)
                    errors += [f"{w}: unknown evidence id {e}" for e in cited if e not in known]
                    distinct = {s for e in cited for s in known.get(e, [])}
                    if x["status"] != "not_found":
                        cited_all |= distinct
                    if x["status"] == "not_found" and (x.get("value") is not None or x["independent_sources"] != 0):
                        errors.append(f"{w}: not_found with a value or a source count")
                    if x["status"] in ("found", "none_in_law") and not x.get("evidence"):
                        errors.append(f"{w}: {x['status']} without evidence")
                    if x["status"] == "found" and sub.get("dated") and not (x.get("in_force_from") or x.get("in_force_not_later_than")):
                        errors.append(f"{w}: law or tax fact without an in-force date")
                    if x["status"] == "found" and sub["speed"] == "bulk" and "data_year" not in x:
                        errors.append(f"{w}: bulk value without data_year")
                    errors += unit_tooltip_issues(x, sub, w)
                    declared = sub.get("fields") or {}
                    if x["status"] in ("not_applicable", "not_read") and not x.get("reason"):
                        errors.append(f"{w}: {x['status']} without a reason")
                    if x.get("reason") is not None and x["status"] not in ("not_applicable", "not_read"):
                        errors.append(f"{w}: a reason only with not_applicable or not_read")
                    if x.get("fields") and x["status"] in ("not_found", "not_applicable", "not_read"):
                        errors.append(f"{w}: a {x['status']} fact has no typed value")
                    typed = [(f"{w}.fields.{k}", k, v, False) for k, v in (x.get("fields") or {}).items()]
                    typed += [(f"{w}.pending[{i}].fields.{k}", k, v, True) for i, p in enumerate(x.get("pending") or []) for k, v in (p.get("fields") or {}).items()]
                    for loc, k, v, proposed in typed:
                        if k not in declared or declared[k]["type"] in FILTER_TYPES:
                            errors.append(f"{loc}: not a declared chart field")
                        else:
                            errors += [f"{loc}: {e}" for e in chart_value_issues(declared[k], v, proposed)]
                    if x["status"] in ("found", "none_in_law"):
                        for fname, field in declared.items():
                            if field["type"] not in FILTER_TYPES:
                                continue
                            if field.get("optional") and fname not in (x.get("details") or {}):
                                continue  # an optional filter field: not yet researched for this row
                            errors += [f"{w}.details.{fname}: {e}" for e in field_issues(field["type"], (x.get("details") or {}).get(fname, MISSING))]
                    for fname, reason in (x.get("absent") or {}).items():  # countries.ts: absence reasons (2026-12-16)
                        loc, field = f"{w}.absent.{fname}", declared.get(fname)
                        if x["status"] not in ("found", "none_in_law"):
                            errors.append(f"{loc}: only on a found or none_in_law fact")
                        if field is None or field["type"] in FILTER_TYPES:
                            errors.append(f"{loc}: not a declared chart field")
                            continue
                        if fname in (x.get("fields") or {}):
                            errors.append(f"{loc}: typed and absent")
                        if reason not in reasons:
                            errors.append(f"{loc}: {reason} is not a declared absence reason")
                        if reason == "not-covered-by-source" and not field.get("absence_source"):
                            errors.append(f"{loc}: not-covered-by-source needs the field's absence_source")
                    if x["independent_sources"] > len(distinct):
                        errors.append(f"{w}: independent_sources {x['independent_sources']} > {len(distinct)} source entries cited")
                    scope = x.get("scope", [])
                    if scope and scope != sub.get("scope", [])[:len(scope)]:
                        errors.append(f"{w}: scope {scope} not a leading part of {sub.get('scope', [])}")
                if "parts" in entry and entry.get("independent_sources", 0) > len(cited_all):
                    errors.append(f"{at}: independent_sources {entry['independent_sources']} > {len(cited_all)} across the parts")
        errors += [f"{pid}.criteria.{cid}.{sid}: missing" for (cid, sid), s in subs.items()
                   if (cid, sid) not in seen and (not bulk or s["speed"] == "bulk") and pid in s.get("researched_rows", [pid])]
    for f in c.get("events", []):
        known = ev.get(f["product_id"], {})
        kinds = {k for x in f["coverage"] for k in x["kinds"]}
        for i, e in enumerate(f["events"]):
            at = f"countries.events.{f['product_id']}.events[{i}]"
            errors += [f"{at}: kind {e['kind']}"] if e["kind"] not in COUNTRY_KINDS else []
            errors += [f"{at}: kind {e['kind']} not in coverage"] if e["kind"] not in kinds else []
            errors += [f"{at}: unknown evidence id {x}" for x in e["evidence"] if x not in known]
    return errors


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
    errors += check_research(b["library"], b["generated_at"])
    errors += check_countries(b["library"])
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
