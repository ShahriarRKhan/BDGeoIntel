#!/usr/bin/env python3
"""
build_report.py - turn findings.json into an Excel ambiguity log and a
Markdown summary.

Usage:
    python build_report.py findings.json [--scan scan.json] [--out-dir DIR]
                           [--name ambiguity-report]

Outputs (in --out-dir, default current directory):
    <name>.xlsx   Summary sheet + Ambiguity Log (with Owner / Status / Resolution
                  columns for use in the review meeting)
    <name>.md     Readable summary grouped by severity, plus open questions

Summary figures are written as values, not formulas: the workbook is a snapshot
report, and formula cells show blank in previewers that do not recalculate.

Requires openpyxl.
"""

import argparse
import datetime
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

# Keep in sync with references/ambiguity-taxonomy.md
CATEGORIES = {
    "VAG": "Vague term", "NFR": "Unquantified quality attribute", "MOD": "Weak or optional modal",
    "OPN": "Open-ended list / escape clause", "TBD": "Placeholder", "QTY": "Unquantified quantity",
    "REL": "Comparison without baseline", "TMP": "Unbounded time", "SCP": "Scope / absolutes / and-or",
    "REF": "Unclear reference", "ACT": "Missing actor", "CPD": "Compound requirement",
    "INC": "Incomplete", "TRM": "Undefined term", "CON": "Conflict / inconsistency",
    "ASM": "Implicit assumption", "TST": "Untestable / no acceptance criteria",
}
SEVERITIES = ["Critical", "High", "Medium", "Low"]
WEIGHT = {"Critical": 8, "High": 4, "Medium": 2, "Low": 1}
REQUIRED = ["req_id", "category", "severity", "excerpt", "why", "question"]

FONT = "Arial"
HEADER_FILL = PatternFill("solid", fgColor="1F4E78")
SEV_FILL = {
    "Critical": PatternFill("solid", fgColor="F4B6B6"),
    "High": PatternFill("solid", fgColor="FAD7A0"),
    "Medium": PatternFill("solid", fgColor="FFF2CC"),
    "Low": PatternFill("solid", fgColor="E2EFDA"),
}
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def load_findings(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, list):
        data = {"findings": data}
    findings = data.get("findings")
    if not isinstance(findings, list):
        sys.exit("error: findings.json needs a 'findings' list")

    errors, warnings = [], []
    for i, f in enumerate(findings, 1):
        label = f.get("id") or f"finding #{i}"
        missing = [k for k in REQUIRED if not str(f.get(k, "")).strip()]
        if missing:
            errors.append(f"{label}: missing {', '.join(missing)}")
            continue
        f["category"] = str(f["category"]).strip().upper()
        f["severity"] = str(f["severity"]).strip().capitalize()
        if f["category"] not in CATEGORIES:
            warnings.append(f"{label}: unknown category '{f['category']}'")
        if f["severity"] not in SEVERITIES:
            errors.append(f"{label}: severity must be one of {SEVERITIES}, got '{f['severity']}'")
    if errors:
        print("Validation errors:", *errors, sep="\n  - ", file=sys.stderr)
        sys.exit(1)
    for w in warnings:
        print(f"warning: {w}", file=sys.stderr)

    for i, f in enumerate(findings, 1):
        if not f.get("id"):
            f["id"] = f"AMB-{i:03d}"
    return data, findings


def split_req_ids(req_id):
    return [r.strip() for r in str(req_id).replace(";", ",").split(",") if r.strip()]


def order_findings(findings, scan_units):
    pos = {u["id"]: i for i, u in enumerate(scan_units or [])}
    first_seen = {}
    for i, f in enumerate(findings):
        first_seen.setdefault(split_req_ids(f["req_id"])[0], i)

    def key(f):
        rid = split_req_ids(f["req_id"])[0]
        return (SEVERITIES.index(f["severity"]), pos.get(rid, 10**6), first_seen.get(rid, 0), f["id"])

    return sorted(findings, key=key)


def compute_summary(data, findings, scan):
    affected = set()
    score = defaultdict(int)
    worst = {}
    for f in findings:
        for rid in split_req_ids(f["req_id"]):
            affected.add(rid)
            score[rid] += WEIGHT[f["severity"]]
            cur = worst.get(rid)
            if cur is None or SEVERITIES.index(f["severity"]) < SEVERITIES.index(cur):
                worst[rid] = f["severity"]

    analysed = data.get("requirements_analysed")
    if scan:
        analysed = scan.get("stats", {}).get("units", analysed)
    clean = (analysed - len(affected)) if isinstance(analysed, int) and analysed >= len(affected) else None

    top = sorted(score, key=lambda r: (-score[r], r))[:5]
    return {
        "document": data.get("document") or "Requirements document",
        "analysed": analysed,
        "affected": len(affected),
        "clean": clean,
        "total": len(findings),
        "density": round(len(findings) / analysed, 2) if isinstance(analysed, int) and analysed else None,
        "by_sev": Counter(f["severity"] for f in findings),
        "by_cat": Counter(f["category"] for f in findings),
        "top": [(r, sum(1 for f in findings if r in split_req_ids(f["req_id"])), score[r], worst[r]) for r in top],
        "notes": data.get("notes", ""),
    }


# ----------------------------------------------------------------- xlsx ---

def _cell(ws, ref, value, bold=False, size=10, fill=None, color=None, wrap=True, border=False, align="top"):
    c = ws[ref]
    c.value = value
    if isinstance(value, str) and value.startswith(("=", "+", "-", "@")):
        c.data_type = "s"                      # never let user text become a formula
    c.font = Font(name=FONT, size=size, bold=bold, color=color)
    c.alignment = Alignment(wrap_text=wrap, vertical=align)
    if fill:
        c.fill = fill
    if border:
        c.border = BORDER
    return c


def write_xlsx(path, summary, findings):
    wb = Workbook()

    # ---- Summary
    ws = wb.active
    ws.title = "Summary"
    ws.sheet_view.showGridLines = False
    ws.column_dimensions["A"].width = 38
    ws.column_dimensions["B"].width = 34
    ws.column_dimensions["C"].width = 14
    ws.column_dimensions["D"].width = 14

    _cell(ws, "A1", "Requirement Ambiguity Report", bold=True, size=14, wrap=False)
    rows = [
        ("Document", summary["document"]),
        ("Generated", datetime.date.today().isoformat()),
        ("Requirements analysed", summary["analysed"] if summary["analysed"] is not None else "not recorded"),
        ("Requirements with at least one finding", summary["affected"]),
        ("Requirements with no findings", summary["clean"] if summary["clean"] is not None else "n/a"),
        ("Total findings", summary["total"]),
        ("Findings per requirement analysed", summary["density"] if summary["density"] is not None else "n/a"),
    ]
    r = 3
    for label, val in rows:
        _cell(ws, f"A{r}", label, bold=True, wrap=False)
        _cell(ws, f"B{r}", val, wrap=False, align="top")
        ws[f"B{r}"].alignment = Alignment(horizontal="left", vertical="top")
        r += 1

    r += 1
    _cell(ws, f"A{r}", "Findings by severity", bold=True, size=11, wrap=False)
    r += 1
    for sev in SEVERITIES:
        _cell(ws, f"A{r}", sev, fill=SEV_FILL[sev], border=True, wrap=False)
        _cell(ws, f"B{r}", summary["by_sev"].get(sev, 0), border=True, wrap=False)
        ws[f"B{r}"].alignment = Alignment(horizontal="left")
        r += 1

    r += 1
    _cell(ws, f"A{r}", "Findings by category", bold=True, size=11, wrap=False)
    r += 1
    for code, n in sorted(summary["by_cat"].items(), key=lambda kv: (-kv[1], kv[0])):
        _cell(ws, f"A{r}", f"{code}  {CATEGORIES.get(code, 'Other')}", border=True, wrap=False)
        _cell(ws, f"B{r}", n, border=True, wrap=False)
        ws[f"B{r}"].alignment = Alignment(horizontal="left")
        r += 1

    if summary["top"]:
        r += 1
        _cell(ws, f"A{r}", "Riskiest requirements", bold=True, size=11, wrap=False)
        r += 1
        for col, head in zip("ABCD", ["Requirement", "Worst severity", "Findings", "Risk score"]):
            _cell(ws, f"{col}{r}", head, bold=True, color="FFFFFF", fill=HEADER_FILL, border=True, wrap=False)
        r += 1
        for rid, n, sc, worst in summary["top"]:
            _cell(ws, f"A{r}", rid, border=True, wrap=False)
            _cell(ws, f"B{r}", worst, fill=SEV_FILL[worst], border=True, wrap=False)
            _cell(ws, f"C{r}", n, border=True, wrap=False)
            _cell(ws, f"D{r}", sc, border=True, wrap=False)
            r += 1
        _cell(ws, f"A{r}", "Risk score = Critical 8, High 4, Medium 2, Low 1, summed per requirement.",
              size=9, color="595959", wrap=False)
        r += 1

    if summary["notes"]:
        r += 1
        _cell(ws, f"A{r}", "Notes", bold=True, size=11, wrap=False)
        r += 1
        ws.merge_cells(f"A{r}:D{r}")
        _cell(ws, f"A{r}", summary["notes"])
        ws.row_dimensions[r].height = 15 * max(2, len(summary["notes"]) // 80 + 1)

    # ---- Ambiguity Log
    lg = wb.create_sheet("Ambiguity Log")
    headers = ["ID", "Requirement", "Severity", "Category", "Excerpt", "Why it is ambiguous",
               "Impact on testing", "Clarifying question", "Suggested rewrite (proposal)",
               "Owner", "Status", "Resolution"]
    widths = [10, 14, 11, 24, 34, 48, 40, 48, 48, 14, 13, 30]
    for i, (h, w) in enumerate(zip(headers, widths), 1):
        c = lg.cell(row=1, column=i, value=h)
        c.font = Font(name=FONT, size=10, bold=True, color="FFFFFF")
        c.fill = HEADER_FILL
        c.alignment = Alignment(wrap_text=True, vertical="center")
        c.border = BORDER
        lg.column_dimensions[get_column_letter(i)].width = w
    lg.row_dimensions[1].height = 24

    for row_i, f in enumerate(findings, 2):
        why = f["why"]
        if f.get("interpretations"):
            why += "\nReadings: " + " | ".join(str(x) for x in f["interpretations"])
        values = [
            f["id"], str(f["req_id"]), f["severity"],
            f"{f['category']} - {CATEGORIES.get(f['category'], 'Other')}",
            f["excerpt"], why, f.get("test_impact", ""), f["question"],
            f.get("suggested_rewrite", ""), "", "Open", "",
        ]
        for col_i, v in enumerate(values, 1):
            c = lg.cell(row=row_i, column=col_i)
            c.value = v
            if isinstance(v, str) and v.startswith(("=", "+", "-", "@")):
                c.data_type = "s"
            c.font = Font(name=FONT, size=10)
            c.alignment = Alignment(wrap_text=True, vertical="top")
            c.border = BORDER
        lg.cell(row=row_i, column=3).fill = SEV_FILL[f["severity"]]

    last = len(findings) + 1
    lg.freeze_panes = "C2"
    lg.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{max(last, 2)}"
    if findings:
        dv = DataValidation(type="list", formula1='"Open,Answered,Accepted risk,Closed"', allow_blank=True)
        lg.add_data_validation(dv)
        dv.add(f"K2:K{last}")

    wb.save(path)


# ------------------------------------------------------------------- md ---

def write_md(path, summary, findings):
    L = [f"# Requirement ambiguity report: {summary['document']}", ""]
    L.append(f"Generated {datetime.date.today().isoformat()}.")
    if summary["analysed"] is not None:
        L.append(f"{summary['analysed']} requirements analysed; {summary['affected']} have at least one finding"
                 + (f", {summary['clean']} {'has' if summary['clean'] == 1 else 'have'} none." if summary["clean"] is not None else "."))
    L += ["", "| Severity | Findings |", "|---|---|"]
    L += [f"| {s} | {summary['by_sev'].get(s, 0)} |" for s in SEVERITIES]
    L.append("")
    if summary["notes"]:
        L += [f"**Notes:** {summary['notes']}", ""]

    for sev in SEVERITIES:
        group = [f for f in findings if f["severity"] == sev]
        if not group:
            continue
        L += [f"## {sev} ({len(group)})", ""]
        for f in group:
            L.append(f"### {f['id']} - {f['req_id']} - {f['category']} {CATEGORIES.get(f['category'], '')}".rstrip())
            L.append(f"- **Excerpt:** {f['excerpt']}")
            L.append(f"- **Why:** {f['why']}")
            if f.get("interpretations"):
                L.append("- **Readings:** " + " | ".join(str(x) for x in f["interpretations"]))
            if f.get("test_impact"):
                L.append(f"- **Test impact:** {f['test_impact']}")
            L.append(f"- **Question:** {f['question']}")
            if f.get("suggested_rewrite"):
                L.append(f"- **Suggested rewrite (proposal):** {f['suggested_rewrite']}")
            L.append("")

    L += ["## Open questions, most severe first", ""]
    for i, f in enumerate(findings, 1):
        L.append(f"{i}. [{f['req_id']}] {f['question']}")
    L.append("")
    Path(path).write_text("\n".join(L), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("findings")
    ap.add_argument("--scan", help="scan.json from scan_requirements.py (adds counts and ordering)")
    ap.add_argument("--out-dir", default=".")
    ap.add_argument("--name", default="ambiguity-report")
    args = ap.parse_args()

    data, findings = load_findings(args.findings)
    scan = json.loads(Path(args.scan).read_text(encoding="utf-8")) if args.scan else None
    findings = order_findings(findings, scan["units"] if scan else None)
    summary = compute_summary(data, findings, scan)

    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    xlsx, md = out / f"{args.name}.xlsx", out / f"{args.name}.md"
    write_xlsx(xlsx, summary, findings)
    write_md(md, summary, findings)

    sev = ", ".join(f"{s} {summary['by_sev'].get(s, 0)}" for s in SEVERITIES)
    print(f"wrote {xlsx}\nwrote {md}\n{summary['total']} findings ({sev})")


if __name__ == "__main__":
    main()
