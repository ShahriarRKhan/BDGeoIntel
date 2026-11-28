#!/usr/bin/env python3
"""Minimal JSON Schema validator (stdlib only). Supports: type, enum, required,
properties, additionalProperties(false), items, minItems, minLength, minimum,
maximum, pattern, oneOf, $ref (local '#/...' and relative files).
Usage: validate_schema.py INSTANCE.json SCHEMA.json   (read-only)"""
import json, os, re, sys

def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)

def _is(v, t):
    return {"object": isinstance(v, dict), "array": isinstance(v, list), "string": isinstance(v, str),
            "integer": isinstance(v, int) and not isinstance(v, bool),
            "number": isinstance(v, (int, float)) and not isinstance(v, bool),
            "boolean": isinstance(v, bool), "null": v is None}[t]

def validate(inst, schema, base_dir, root=None, path="$"):
    root = schema if root is None else root
    if "$ref" in schema:
        ref = schema["$ref"]
        if ref.startswith("#/"):
            node = root
            for part in ref[2:].split("/"):
                node = node[part]
            return validate(inst, node, base_dir, root, path)
        sub = load(os.path.join(base_dir, ref))
        return validate(inst, sub, base_dir, sub, path)
    if "oneOf" in schema:
        n = sum(1 for s in schema["oneOf"] if not validate(inst, s, base_dir, root, path))
        return [] if n == 1 else [f"{path}: value {inst!r} is not an allowed form"]
    errs = []
    t = schema.get("type")
    if t:
        ts = t if isinstance(t, list) else [t]
        if not any(_is(inst, x) for x in ts):
            return [f"{path}: expected {t}, got {type(inst).__name__}"]
    if "enum" in schema and inst not in schema["enum"]:
        errs.append(f"{path}: {inst!r} not in {schema['enum']}")
    if isinstance(inst, str):
        if len(inst.strip()) < schema.get("minLength", 0) or len(inst) < schema.get("minLength", 0):
            errs.append(f"{path}: string shorter than {schema['minLength']} characters")
        if "pattern" in schema and not re.search(schema["pattern"], inst):
            errs.append(f"{path}: {inst!r} does not match {schema['pattern']}")
    if isinstance(inst, (int, float)) and not isinstance(inst, bool):
        if "minimum" in schema and inst < schema["minimum"]:
            errs.append(f"{path}: {inst} below minimum {schema['minimum']}")
        if "maximum" in schema and inst > schema["maximum"]:
            errs.append(f"{path}: {inst} above maximum {schema['maximum']}")
    if isinstance(inst, dict):
        props = schema.get("properties", {})
        for r in schema.get("required", []):
            if r not in inst:
                errs.append(f"{path}: missing required field '{r}'")
        for k, v in inst.items():
            if k in props:
                errs += validate(v, props[k], base_dir, root, f"{path}.{k}")
            elif schema.get("additionalProperties") is False:
                errs.append(f"{path}: unexpected field '{k}'")
    if isinstance(inst, list):
        if len(inst) < schema.get("minItems", 0):
            errs.append(f"{path}: needs at least {schema['minItems']} item(s)")
        if "items" in schema:
            for i, it in enumerate(inst):
                errs += validate(it, schema["items"], base_dir, root, f"{path}[{i}]")
    return errs

def main(argv):
    if len(argv) != 3:
        print(__doc__); return 2
    schema_path = os.path.abspath(argv[2])
    errs = validate(load(argv[1]), load(schema_path), os.path.dirname(schema_path))
    for e in errs: print("ERROR", e)
    print("schema: OK" if not errs else f"schema: {len(errs)} error(s)")
    return 1 if errs else 0

if __name__ == "__main__":
    sys.exit(main(sys.argv))
