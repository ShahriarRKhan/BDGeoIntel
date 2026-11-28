#!/usr/bin/env python3
"""Regression tests for the validators (stdlib only). Run: python scripts/self_test.py"""
import copy, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from validate_evaluation import check, compute, DIMS
BASE = json.load(open(os.path.join(HERE, "..", "examples", "sample-result.json")))
fails = 0

def case(name, mutate, expect=None):
    """expect=None -> must be valid; else substring that must appear in errors."""
    global fails
    r = copy.deepcopy(BASE); mutate(r)
    errs, _ = check(r)
    ok = (not errs) if expect is None else any(expect in e for e in errs)
    print(("PASS" if ok else "FAIL"), name, "" if ok else errs)
    fails += 0 if ok else 1

def clear_findings(r):
    r["findings"] = [f for f in r["findings"] if f["severity"] in ("Low", "Informational")]
    for d in r["dimensions"].values(): d["finding_ids"] = []

case("baseline sample is valid", lambda r: None)
case("wrong normalized score", lambda r: r["summary"].update(normalized_score=70.0), "normalized_score")
case("wrong coverage", lambda r: r["summary"].update(coverage_percent=50.0), "coverage")
case("score 5 without evidence", lambda r: r["dimensions"]["relevance"].update(score=5, evidence=[]), "without evidence")
case("N/A without justification", lambda r: r["dimensions"]["bias"].update(justification="n/a"), "")  # schema minLength
case("duplicate finding id", lambda r: r["findings"].append(copy.deepcopy(r["findings"][2])), "duplicate finding")
case("invalid requirement ref", lambda r: r["findings"][2].update(requirement_ids=["REQ-099"]), "unknown requirement")
case("invalid finding ref", lambda r: r["dimensions"]["bias"].update(finding_ids=["FIND-050"]), "unknown finding")
case("invalid severity", lambda r: r["findings"][0].update(severity="Severe"), "not in")
case("invalid dimension score", lambda r: r["dimensions"]["bias"].update(score=6), "not an allowed form")
case("invalid confidence", lambda r: r["dimensions"]["bias"].update(confidence="certain"), "not in")
case("negative weight", lambda r: r.update(weights={"security": -1}), "below minimum")
case("missing dimension", lambda r: r["dimensions"].pop("security"), "missing required")
case("critical finding + Approved", lambda r: r["summary"].update(decision="Approved"), "open Critical")
case("severity cap violated", lambda r: r["dimensions"]["hallucination"].update(score=3), "exceeds cap")

def hide_critical(r):  # every other dimension perfect, critical still open
    for d in DIMS:
        if d != "hallucination":
            r["dimensions"][d].update(score=5, evidence=["artifact:x"])
            r["dimensions"][d]["finding_ids"] = []
    r["findings"] = [f for f in r["findings"] if f["id"] == "FIND-001"]
    r["findings"][0]["related_findings"] = []
    r["dimensions"]["hallucination"]["finding_ids"] = ["FIND-001"]
    c = compute(r)
    r["summary"].update(weighted_score=round(c["weighted"], 2), normalized_score=round(c["normalized"], 2),
                        coverage_percent=round(c["coverage"], 2), decision="Approved")
case("high aggregate cannot hide critical risk", hide_critical, "open Critical")

def ne_bias(r):
    r["dimensions"]["bias"]["score"] = "NE"
    c = compute(r); r["summary"].update(coverage_percent=round(c["coverage"], 2))
case("NE keeps denominator, lowers coverage (8/9)", ne_bias)
case("N/A with open finding rejected", lambda r: r["dimensions"]["bias"].update(score="N/A") or r["findings"].append(
    {"id": "FIND-005", "dimension": "bias", "severity": "Low", "status": "open", "description": "Skew in sample data",
     "evidence": ["artifact:x"], "impact": "Minor skew", "remediation": "Broaden sample"}) , "N/A but has open")

# arithmetic checks
r = copy.deepcopy(BASE); c = compute(r)
assert abs(c["weighted"] - 2.75) < 1e-9 and abs(c["normalized"] - 55.0) < 1e-9 and c["coverage"] == 100.0
r["dimensions"]["bias"]["score"] = "NE"; c = compute(r)
assert abs(c["weighted"] - 2.75) < 1e-9 and abs(c["coverage"] - 800 / 9) < 1e-9
r = copy.deepcopy(BASE); r["weights"] = {"security": 2}; c = compute(r)
assert abs(c["weighted"] - 25 / 9) < 1e-9
print("PASS arithmetic (equal, NE, weighted)")
print("FAILED:", fails) if fails else print("ALL TESTS PASSED")
sys.exit(1 if fails else 0)
