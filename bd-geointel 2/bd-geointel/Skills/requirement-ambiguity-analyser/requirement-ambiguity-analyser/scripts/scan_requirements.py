#!/usr/bin/env python3
"""
scan_requirements.py - split a requirements document into units and flag
lexical ambiguity *candidates*.

This is a reading aid for the requirement-ambiguity-analyser skill. It finds
words and patterns that often signal ambiguity. It cannot understand context,
so every signal must be confirmed or dismissed by the analyst.

Usage:
    python scan_requirements.py INPUT [--out scan.json]

INPUT may be .txt, .md or .csv (use pandoc / pdftotext first for .docx / .pdf).
Standard library only.

Output JSON:
{
  "source": "...",
  "stats": {...},
  "units": [
    {"id", "section", "line", "type", "text", "quantities": [...],
     "signals": [{"code", "term", "note", "confidence"}]}
  ],
  "skipped_narrative": [{"line", "text"}]   # sentences not treated as requirements
}
"""

import argparse
import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path


# --------------------------------------------------------------------------
# Lexicon
# --------------------------------------------------------------------------

def _lex(words):
    alt = "|".join(re.escape(w) for w in sorted(words, key=len, reverse=True))
    return re.compile(r"(?<![\w-])(?:" + alt + r")(?![\w-])", re.I)


_LEXICON_SRC = [
    ("VAG", "high", "vague or subjective term with no measurable criterion", [
        "fast", "quick", "quickly", "slow", "user-friendly", "user friendly",
        "easy", "easily", "simple", "simply", "intuitive", "robust", "flexible",
        "efficient", "efficiently", "effective", "effectively", "appropriate",
        "appropriately", "adequate", "adequately", "reasonable", "reasonably",
        "sufficient", "suitable", "acceptable", "optimal", "optimally",
        "seamless", "seamlessly", "modern", "state-of-the-art", "best", "good",
        "smooth", "smoothly", "normal", "standard", "typical", "convenient",
        "friendly", "clean", "proper", "properly",
    ]),
    ("MOD", "high", "weak or optional modal - is this mandatory?", [
        "should", "may", "might", "could", "ideally", "preferably",
        "optionally", "if possible", "where possible", "if desired",
        "ought to", "would like",
    ]),
    ("MOD", "low", "'can' is ambiguous between capability, permission and obligation", [
        "can",
    ]),
    ("OPN", "high", "open-ended list or escape clause", [
        "etc", "and so on", "and so forth", "such as", "including but not limited to",
        "among others", "as needed", "as required", "as appropriate",
        "where applicable", "if applicable", "as necessary", "e.g.", "and more",
        "and others",
    ]),
    ("TBD", "high", "placeholder or unresolved item", [
        "tbd", "tbc", "tba", "to be determined", "to be confirmed",
        "to be decided", "to be defined", "to be agreed", "???",
    ]),
    ("QTY", "high", "unquantified quantity", [
        "some", "several", "many", "few", "most", "multiple", "numerous",
        "large", "small", "huge", "significant", "a number of", "a lot of",
        "lots of", "majority", "minority", "various", "sufficient number",
    ]),
    ("TMP", "high", "unbounded time expression", [
        "soon", "immediately", "promptly", "real-time", "real time",
        "near real-time", "near real time", "periodically", "regularly",
        "frequently", "occasionally", "in a timely manner", "timely",
        "eventually", "shortly", "in due course", "from time to time",
    ]),
    ("SCP", "high", "'and/or' - inclusive or exclusive?", [
        "and/or",
    ]),
    ("SCP", "low", "absolute or universal quantifier - confirm scope and exceptions", [
        "all", "always", "never", "every", "any", "none", "at all times", "100%",
    ]),
    ("REF", "low", "back-reference that may be unclear", [
        "the latter", "the former", "the above", "the same",
    ]),
]
LEXICON = [(code, conf, note, _lex(words)) for code, conf, note, words in _LEXICON_SRC]

REL_WORDS = _lex([
    "better", "faster", "slower", "quicker", "more", "less", "improved",
    "improve", "enhanced", "enhance", "increased", "increase", "decreased",
    "decrease", "reduced", "reduce", "higher", "lower", "greater", "fewer",
    "as soon as possible", "asap", "minimize", "minimise", "maximize",
    "maximise", "optimize", "optimise",
])
NFR_WORDS = _lex([
    "performance", "performant", "scalable", "scalability", "available",
    "availability", "reliable", "reliability", "secure", "security", "usable",
    "usability", "maintainable", "maintainability", "portable", "portability",
    "responsive", "responsiveness", "throughput", "latency", "capacity",
    "concurrency", "concurrent", "accessible", "accessibility", "compatible",
    "compatibility", "stable", "stability", "resilient", "resilience",
    "durable", "durability", "extensible", "extensibility",
])

QUANTITY_RE = re.compile(
    r"(?<![\w.])\d+(?:[.,]\d+)?(?:\s*%|\s*(?:ms|milliseconds?|seconds?|secs?|minutes?|mins?|"
    r"hours?|hrs?|days?|weeks?|months?|years?|kb|mb|gb|tb|bytes?|characters?|chars?|"
    r"users?|requests?|attempts?|records?|rows?|items?|files?|tps|rps)\b)",
    re.I,
)
NUMBER_NO_UNIT_RE = re.compile(
    r"\b(?:within|in|under|over|than|at most|at least|up to|maximum of|minimum of)\s+"
    r"(\d+(?:[.,]\d+)?)(?=\s*(?:[.,;:)]|$|and\b|or\b|to\b|for\b))",
    re.I,
)
TIME_LIMIT_RE = re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:ms|milliseconds?|seconds?|secs?|minutes?|mins?)\b", re.I)
PERF_CONTEXT_RE = re.compile(r"\b(?:respon\w*|latenc\w*|load\w*|render\w*|process\w*|complet\w*|takes?|search\w*)\b", re.I)
PERCENTILE_RE = re.compile(r"\b(?:p\d{2}|percentile|average|mean|median|max(?:imum)?|99|95|90)\b|%", re.I)
CONDITION_RE = re.compile(r"\b(?:under load|peak|concurrent|simultaneous|users|dataset|records|network|bandwidth|connection|device|browser)\b", re.I)

MODAL_STRONG_RE = re.compile(r"\b(?:shall|must|will)\b", re.I)
PASSIVE_RE = re.compile(
    r"\b(?:shall|must|should|will|can|may)\s+(?:also\s+|then\s+)?be\s+(?:\w+ly\s+)?"
    r"(\w+(?:ed|en)|sent|shown|made|done|held|kept|set|run|put|given|stored|logged|built|read|written)\b",
    re.I,
)
PRONOUN_START_RE = re.compile(r"(?:^|[.!?]\s+)(It|They|This|That|These|Those|Such)\b")
STORY_RE = re.compile(r"\bas an?\s+.{2,80}?,?\s*i\s+(?:want|need|would like|can|am able)\b", re.I)
SO_THAT_RE = re.compile(r"\bso that\b|\bin order to\b", re.I)
AC_RE = re.compile(r"\bgiven\b.+\bwhen\b.+\bthen\b|acceptance criteria|\bAC\d*[:.)]", re.I | re.S)
REQ_LIKE_RE = re.compile(
    r"\b(?:shall|must|should|will|may|can|needs? to|has to|have to|required to|able to|"
    r"is expected to|are expected to)\b", re.I)

# --------------------------------------------------------------------------
# Parsing
# --------------------------------------------------------------------------

HEADING_RE = re.compile(r"^\s{0,3}#{1,6}\s+(.*\S)\s*$")
ID_RE = re.compile(
    r"""^\s*(?:[-*+]\s+)?(?:\*\*)?\[?
        (?P<id>(?:[A-Za-z]{1,10}[-_.]?\d{1,6}(?:\.\d+)*)|(?:\d+(?:\.\d+){1,5}))
        \]?(?:\*\*)?\s*[:.)\-\u2013\u2014]?\s+(?P<body>\S.*)$""",
    re.X,
)
ID_ONLY_RE = re.compile(r"^\[?(?:[A-Za-z]{1,10}[-_.]?\d{1,6}(?:\.\d+)*|\d+(?:\.\d+){1,5})\]?$")
BULLET_RE = re.compile(r"^(?P<ind>\s*)(?:[-*+\u2022]|\d+[.)])\s+(?P<body>\S.*)$")
AC_HEADER_RE = re.compile(r"^(?:acceptance criteria|criteria|ac)\b[:.)]?\s*$", re.I)
CONT_RE = re.compile(r"^(?:given|when|then|and|but|scenario|acceptance criteria|criteria|ac\d*)\b[:.)]?", re.I)
SENT_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z\"'(])")
UNIT_WORDS = {
    "seconds", "second", "secs", "minutes", "minute", "ms", "hours", "days",
    "weeks", "months", "years", "mb", "gb", "kb", "users", "requests",
    "percent", "times", "attempts", "characters",
}
ID_HEADERS = {"id", "req id", "req_id", "requirement id", "key", "issue key", "ref", "reference", "#"}
TEXT_HEADERS = {
    "requirement", "requirements", "description", "summary", "text", "title",
    "user story", "story", "acceptance criteria", "criteria", "statement",
}
SECTION_HEADERS = {"section", "epic", "component", "module", "feature", "category"}


def _clean(s):
    s = re.sub(r"\*\*|__|`", "", s)
    return re.sub(r"\s+", " ", s).strip()


class Collector:
    def __init__(self):
        self.units = []
        self.narrative = []
        self._auto = 0
        self._ids = Counter()
        self.duplicate_ids = []

    def _next_auto(self):
        while True:
            self._auto += 1
            cand = f"R-{self._auto:03d}"
            if cand not in self._ids:
                return cand

    def add(self, uid, text, line, section):
        if not uid:
            uid = self._next_auto()
        self._ids[uid] += 1
        if self._ids[uid] > 1:
            self.duplicate_ids.append(uid)
            uid = f"{uid}#{self._ids[uid]}"
        unit = {"id": uid, "section": section, "line": line, "text": _clean(text)}
        self.units.append(unit)
        return unit

    @staticmethod
    def extend(unit, more):
        unit["text"] = (unit["text"] + " " + _clean(more)).strip()


def _id_ok(m):
    raw = m.group("id")
    body = m.group("body")
    if re.fullmatch(r"\d+(?:\.\d+)+", raw):          # numeric ids like 3.2.1
        if not body[0].isupper():
            return False
        if body.split()[0].lower().strip(".,;") in UNIT_WORDS:
            return False
        if len(raw.split(".")[0]) == 4:               # looks like a year / date
            return False
    return True


def parse_text(text):
    col = Collector()
    section = ""
    last = None
    last_indent = 0
    extendable = False
    in_ac = False
    para = []
    table_cols = None

    def flush_para():
        nonlocal last, extendable
        if not para:
            return
        start = para[0][0]
        joined = " ".join(t for _, t in para)
        para.clear()
        for sent in SENT_SPLIT_RE.split(joined):
            sent = sent.strip()
            if not sent:
                continue
            if REQ_LIKE_RE.search(sent) or STORY_RE.search(sent):
                last = col.add(None, sent, start, section)
                extendable = False
            else:
                col.narrative.append((start, sent))

    for ln, raw in enumerate(text.splitlines(), 1):
        line = raw.rstrip()
        stripped = line.strip()
        if not stripped:
            flush_para()
            extendable = False
            continue

        m = HEADING_RE.match(line)
        if m:
            flush_para()
            section = _clean(m.group(1))
            last, extendable, table_cols, in_ac = None, False, None, False
            continue

        if stripped.startswith("|"):
            flush_para()
            cells = [c.strip() for c in stripped.strip("|").split("|")]
            if all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                continue
            lowered = [c.lower() for c in cells]
            if any(c in ID_HEADERS for c in lowered) or any(c in TEXT_HEADERS for c in lowered):
                table_cols = {
                    "id": next((i for i, c in enumerate(lowered) if c in ID_HEADERS), None),
                    "text": [i for i, c in enumerate(lowered) if c in TEXT_HEADERS],
                }
                continue
            idx = None
            if table_cols and table_cols["id"] is not None:
                idx = table_cols["id"]
            elif cells and ID_ONLY_RE.match(cells[0]):
                idx = 0
            tcols = table_cols["text"] if table_cols and table_cols["text"] else [
                i for i in range(len(cells)) if i != idx]
            body = " ".join(cells[i] for i in tcols if i < len(cells) and cells[i])
            if body:
                uid = cells[idx] if idx is not None and idx < len(cells) and cells[idx] else None
                last = col.add(uid, body, ln, section)
                extendable = False
            continue

        m = ID_RE.match(line)
        if m and _id_ok(m):
            flush_para()
            last = col.add(m.group("id"), m.group("body"), ln, section)
            last_indent = len(line) - len(line.lstrip())
            extendable = True
            in_ac = False
            continue

        m = BULLET_RE.match(line)
        if m:
            indent = len(m.group("ind"))
            body = m.group("body")
            if last is not None and extendable and indent > last_indent:
                col.extend(last, body)
                continue
            if last is not None and (in_ac or CONT_RE.match(body)):
                col.extend(last, body)
                continue
            flush_para()
            last = col.add(None, body, ln, section)
            last_indent = indent
            extendable = True
            in_ac = False
            continue

        if last is not None and CONT_RE.match(stripped):
            col.extend(last, stripped)
            if AC_HEADER_RE.match(stripped):
                in_ac = True
            extendable = True
            continue

        if last is not None and extendable and not para:
            col.extend(last, stripped)
            continue

        in_ac = False
        para.append((ln, stripped))

    flush_para()
    return col


def parse_csv(path):
    col = Collector()
    with open(path, newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        names = {n.lower().strip(): n for n in (reader.fieldnames or [])}
        id_col = next((names[n] for n in names if n in ID_HEADERS), None)
        text_cols = [names[n] for n in names if n in TEXT_HEADERS]
        sec_col = next((names[n] for n in names if n in SECTION_HEADERS), None)
        if not text_cols:
            others = [n for n in (reader.fieldnames or []) if n != id_col]
            text_cols = others[:1]
        for i, row in enumerate(reader, 2):
            parts = [row.get(c, "") for c in text_cols if row.get(c)]
            body = " ".join(p.strip() for p in parts if p and p.strip())
            if not body:
                continue
            col.add((row.get(id_col) or "").strip() or None, body, i,
                    (row.get(sec_col) or "").strip() if sec_col else "")
    return col


# --------------------------------------------------------------------------
# Signals
# --------------------------------------------------------------------------

def _word_count(s):
    return len(re.findall(r"\w+", s))


def find_signals(unit):
    t = unit["text"]
    sig, seen = [], set()

    def add(code, term, note, conf):
        key = (code, term.lower())
        if key not in seen:
            seen.add(key)
            sig.append({"code": code, "term": term, "note": note, "confidence": conf})

    for code, conf, note, rx in LEXICON:
        for m in rx.finditer(t):
            if (m.group(0).lower() == "can" and unit["type"] == "user_story"
                    and re.search(r"\b(?:i|we) can\b", t[max(0, m.start() - 2):m.end()], re.I)):
                continue
            add(code, m.group(0), note, conf)

    has_digit = bool(re.search(r"\d", t))
    if not has_digit and "than" not in t.lower():
        for m in REL_WORDS.finditer(t):
            add("REL", m.group(0), "comparison or change with no baseline or amount", "high")

    if not has_digit:
        words = _word_count(t)
        for m in NFR_WORDS.finditer(t):
            add("NFR", m.group(0), "quality attribute with no measurable target",
                "high" if words <= 30 else "low")

    for m in NUMBER_NO_UNIT_RE.finditer(t):
        add("QTY", m.group(0), "number with no unit", "high")

    if TIME_LIMIT_RE.search(t) and PERF_CONTEXT_RE.search(t):
        if not PERCENTILE_RE.search(t) and not CONDITION_RE.search(t):
            add("NFR", TIME_LIMIT_RE.search(t).group(0),
                "time limit given without percentile or load/data conditions", "low")

    if re.search(r"\band\b", t, re.I) and re.search(r"\bor\b", t, re.I) and "(" not in t:
        add("SCP", "and ... or", "mixes 'and' with 'or' without grouping", "low")

    m = PRONOUN_START_RE.search(t)
    if m:
        add("REF", m.group(1), "sentence starts with a pronoun - check the referent", "low")

    pm = PASSIVE_RE.search(t)
    if pm and not re.search(r"\bby\b", re.split(r"[.;]\s", t[pm.end():], 1)[0], re.I):
        add("ACT", pm.group(0), "passive voice with no actor", "low")

    statement = re.split(r"\b(?:acceptance criteria|given)\b", t, maxsplit=1, flags=re.I)[0]
    strong = len(MODAL_STRONG_RE.findall(statement))
    if strong >= 3:
        add("CPD", f"{strong} obligations", "several requirements in one statement", "high")
    elif strong == 2 or _word_count(statement) > 60:
        add("CPD", f"{strong} obligations" if strong == 2 else "long statement",
            "possibly more than one requirement in one statement", "low")

    if (not any(x["code"] == "CPD" for x in sig) and strong >= 1
            and len(re.findall(r"\band\b", statement, re.I)) >= 3 and _word_count(statement) >= 15):
        add("CPD", "chain of actions", "several actions joined by 'and' - possibly several requirements", "low")

    if unit["type"] == "user_story":
        if not AC_RE.search(t):
            add("TST", "no acceptance criteria",
                "story has no acceptance criteria in the supplied text", "high")
        if not SO_THAT_RE.search(t):
            add("INC", "no 'so that'", "story states no benefit or purpose", "low")

    return sig


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input", help="requirements file (.txt, .md, .csv) or '-' for stdin")
    ap.add_argument("--out", help="write JSON here (default: stdout)")
    args = ap.parse_args()

    if args.input == "-":
        col = parse_text(sys.stdin.read())
        source = "stdin"
    else:
        p = Path(args.input)
        if not p.exists():
            sys.exit(f"error: {p} not found")
        if p.suffix.lower() == ".csv":
            col = parse_csv(p)
        else:
            col = parse_text(p.read_text(encoding="utf-8", errors="replace"))
        source = str(p)

    for u in col.units:
        u["type"] = "user_story" if STORY_RE.search(u["text"]) else "requirement"
        u["quantities"] = [m.group(0).strip() for m in QUANTITY_RE.finditer(u["text"])]
        u["signals"] = find_signals(u)

    by_code = Counter(s["code"] for u in col.units for s in u["signals"])
    stats = {
        "units": len(col.units),
        "units_with_signals": sum(1 for u in col.units if u["signals"]),
        "user_stories": sum(1 for u in col.units if u["type"] == "user_story"),
        "narrative_sentences_skipped": len(col.narrative),
        "duplicate_ids": sorted(set(col.duplicate_ids)),
        "signals_by_code": dict(sorted(by_code.items())),
    }
    result = {
        "source": source,
        "stats": stats,
        "units": col.units,
        # Sentences with no requirement keyword that were not treated as units.
        # Skim these: a requirement written without shall/must/should may be hiding here.
        "skipped_narrative": [{"line": ln, "text": tx} for ln, tx in col.narrative[:100]],
    }

    payload = json.dumps(result, indent=2, ensure_ascii=False)
    if args.out:
        Path(args.out).write_text(payload, encoding="utf-8")
    else:
        print(payload)

    print(
        f"[scan] {stats['units']} units, {stats['units_with_signals']} with candidate signals, "
        f"{stats['narrative_sentences_skipped']} narrative sentences skipped; "
        f"signals: {stats['signals_by_code'] or 'none'}"
        + (f"; DUPLICATE IDS: {stats['duplicate_ids']}" if stats["duplicate_ids"] else ""),
        file=sys.stderr,
    )
    if stats["units"] == 0:
        print("[scan] no requirement-like text found - check the input format", file=sys.stderr)


if __name__ == "__main__":
    main()
