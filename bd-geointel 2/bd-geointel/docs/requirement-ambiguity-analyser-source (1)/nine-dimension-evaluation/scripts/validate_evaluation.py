#!/usr/bin/env python3
"""Validate a nine-dimension evaluation result (JSON). Read-only: never writes files.
Usage: validate_evaluation.py RESULT.json [--recompute] [--schema PATH]
Exit: 0 valid, 1 errors, 2 usage/IO."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from validate_schema import validate, load

DIMS = ["correctness", "completeness", "relevance", "consistency", "hallucination",
        "bias", "security", "maintainability", "traceability"]
CAP = {"Critical": 1, "High": 2, "Medium": 3}
BLOCK_ALL = {"Approved", "Approved with Conditions"}
TOL = 0.01

def is_num(s):
    return isinstance(s, int) and not isinstance(s, bool)

def compute(res):
    """Deterministic scoring. Returns dict with weighted, normalized, coverage, na, ne."""
    w, dims = res.get("weights", {}), res["dimensions"]
    num = [d for d in DIMS if d in dims and is_num(dims[d].get("score"))]
    na = [d for d in DIMS if d in dims and dims[d].get("score") == "N/A"]
    ne = [d for d in DIMS if d in dims and dims[d].get("score") == "NE"]
    den = sum(w.get(d, 1.0) for d in num)
    weighted = sum(dims[d]["score"] * w.get(d, 1.0) for d in num) / den if den else None
    norm = weighted / 5 * 100 if weighted is not None else None
    applicable = 9 - len(na)
    cov = len(num) / applicable * 100 if applicable else 0.0
    return {"weighted": weighted, "normalized": norm, "coverage": cov, "na": na, "ne": ne}

def check(res, schema_path=None):
    schema_path = schema_path or os.path.join(HERE, "..", "schemas", "evaluation-result.schema.json")
    schema_path = os.path.abspath(schema_path)
    errors = validate(res, load(schema_path), os.path.dirname(schema_path))
    warnings = []
    if errors:                       # structure broken; semantic checks would be unreliable
        return errors, warnings
    dims, findings, reqs, s = res["dimensions"], res["findings"], res["requirements"], res["summary"]

    for kind, items in (("requirement", reqs), ("finding", findings)):
        seen = set()
        for it in items:
            if it["id"] in seen: errors.append(f"duplicate {kind} id {it['id']}")
            seen.add(it["id"])
    req_ids = {r["id"] for r in reqs}
    fmap = {f["id"]: f for f in findings}

    for f in findings:
        for r in f.get("requirement_ids", []):
            if r not in req_ids: errors.append(f"{f['id']}: unknown requirement {r}")
        for r in f.get("related_findings", []):
            if r not in fmap: errors.append(f"{f['id']}: unknown related finding {r}")
    for d in DIMS:
        a = dims[d]
        for fid in a.get("finding_ids", []):
            if fid not in fmap: errors.append(f"{d}: unknown finding {fid}")
            elif fmap[fid]["dimension"] != d: errors.append(f"{d}: finding {fid} belongs to {fmap[fid]['dimension']}")
        if a["score"] == 5 and not a["evidence"]:
            errors.append(f"{d}: score 5 without evidence")
        if a["score"] in ("N/A", "NE") and len(a["justification"].strip()) < 10:
            errors.append(f"{d}: {a['score']} needs a justification")
        if is_num(a["score"]) and a["confidence"] == "low" and a["score"] == 5:
            warnings.append(f"{d}: score 5 with low confidence")
        if is_num(a["score"]) and not a["evidence"] and a["score"] != 5:
            warnings.append(f"{d}: numeric score without evidence references")
    for f in findings:
        if not f["evidence"]:
            errors.append(f"{f['id']}: no evidence (use 'evidence unavailable: <why>')")
        if f.get("status", "open") == "accepted_risk" and f["severity"] == "Critical":
            errors.append(f"{f['id']}: Critical findings cannot be accepted as risk")
        sc = dims[f["dimension"]]["score"]
        cap = CAP.get(f["severity"])
        if f.get("status", "open") == "open" and cap and is_num(sc) and sc > cap:
            errors.append(f"{f['dimension']}: score {sc} exceeds cap {cap} for open {f['severity']} finding {f['id']}")
        if f.get("status", "open") == "open" and dims[f["dimension"]]["score"] in ("N/A",):
            errors.append(f"{f['dimension']}: marked N/A but has open finding {f['id']}")
    for d, w in res.get("weights", {}).items():
        if is_num(dims[d]["score"]) and w == 0:
            errors.append(f"weight 0 on scored dimension {d}; use N/A instead")

    c = compute(res)
    if c["weighted"] is None:
        errors.append("no numerically scored dimension; decision must be Inconclusive")
        if s["decision"] != "Inconclusive": errors.append("decision must be Inconclusive")
    else:
        for key, name in (("weighted", "weighted_score"), ("normalized", "normalized_score")):
            if s.get(name) is None or abs(s[name] - c[key]) > TOL:
                errors.append(f"summary.{name}={s.get(name)} but computed {c[key]:.2f}")
    if abs(s["coverage_percent"] - c["coverage"]) > TOL:
        errors.append(f"summary.coverage_percent={s['coverage_percent']} but computed {c['coverage']:.2f}")

    open_f = [f for f in findings if f.get("status", "open") == "open"]
    dec = s["decision"]
    if any(f["severity"] == "Critical" for f in open_f) and dec in BLOCK_ALL | {"Inconclusive"} - {"Inconclusive"}:
        errors.append(f"decision '{dec}' not allowed with an open Critical finding")
    if any(f["severity"] == "High" for f in open_f) and dec == "Approved":
        errors.append("decision 'Approved' not allowed with an open High finding")
    if any(is_num(dims[d]["score"]) and dims[d]["score"] == 1 for d in DIMS) and dec in BLOCK_ALL:
        errors.append(f"decision '{dec}' not allowed when a dimension scores 1")
    if c["coverage"] < 60 and dec != "Inconclusive":
        errors.append("coverage below 60% requires decision 'Inconclusive'")
    return errors, warnings

def main(argv):
    args = [a for a in argv[1:] if not a.startswith("--")]
    if len(args) < 1 or (len(argv) > 1 and "--schema" in argv and len(args) < 2):
        print(__doc__); return 2
    schema = None
    if "--schema" in argv:
        schema = argv[argv.index("--schema") + 1]; args = [a for a in args if a != schema]
    try:
        res = load(args[0])
    except (OSError, ValueError) as e:
        print(f"cannot read {args[0]}: {e}"); return 2
    errors, warnings = check(res, schema)
    if "--recompute" in argv and not errors:
        c = compute(res)
        print(f"computed: weighted={c['weighted']:.2f} normalized={c['normalized']:.2f} "
              f"coverage={c['coverage']:.2f}% N/A={c['na']} NE={c['ne']}")
    for e in errors: print("ERROR  ", e)
    for w in warnings: print("WARNING", w)
    print("RESULT:", "INVALID" if errors else "VALID", f"({len(errors)} error(s), {len(warnings)} warning(s))")
    return 1 if errors else 0

if __name__ == "__main__":
    sys.exit(main(sys.argv))
