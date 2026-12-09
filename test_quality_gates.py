"""Quality gates for the question bank.

    python3 test_quality_gates.py                  # every question in ./questions
    python3 test_quality_gates.py --root PR_DIR    # questions from another checkout
    python3 test_quality_gates.py --only a.json    # duplicate check for these files only

The engine and the rules always come from the checkout this script lives in. CI runs
it from the base branch against a pull request's questions, so a PR can't weaken the
rules that judge it.

Errors fail the run; warnings are printed (and shown on the PR) for a human to weigh.
"""

import argparse
import collections
import difflib
import itertools
import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

MIN_QUESTIONS = 100  # a floor: catches accidental deletions, never blocks new questions
REQUIRED = ["question_id", "slug", "title", "difficulty", "question", "tables",
            "sample_data", "reference_sql", "test_cases", "expected_output"]
DIFFICULTIES = {"Easy": 4, "Medium": 5, "Hard": 6}  # minimum test cases
BASE_TYPES = {"INT", "BIGINT", "TINYINT", "SMALLINT", "VARCHAR", "TEXT", "DECIMAL", "NUMERIC",
              "FLOAT", "DOUBLE", "BOOLEAN", "DATETIME", "DATE", "TIME", "TIMESTAMP"}
FORBIDDEN = ["TOP ", "GETDATE", "::", "DATE_TRUNC", "PERCENTILE_CONT", "STRING_AGG", "GENERATE_SERIES"]

# Similarity limits for the duplicate check (0 to 1)
STATEMENT_WARN, STATEMENT_FAIL = 0.40, 0.80
TITLE_WARN, TITLE_FAIL = 0.85, 0.95
SHAPE_STATEMENT_WARN = 0.25


def load_baseline():
    """Known issues in older questions. They are tolerated until fixed; new ones fail."""
    path = os.path.join(HERE, "scripts", "quality_baseline.json")
    try:
        with open(path, encoding="utf-8") as fp:
            return json.load(fp)
    except OSError:
        return {}


def has_empty_case(case):
    out = case.get("expected_output", [])
    return len(out) == 0 or (len(out) == 1 and all(v is None or v == 0 for v in out[0].values()))


# ---------------------------------------------------------------- duplicate detection

def normalize_title(title):
    """(base title, part number or None): 'Pharmacy Analytics (Part 3)' is a series entry, not a copy."""
    part = re.search(r"\(?\bpart\s*(\d+)\)?", title.lower())
    text = re.sub(r"\(?\bpart\s*\d+\)?", "", title.lower())
    return re.sub(r"[^a-z0-9]+", " ", text).strip(), part.group(1) if part else None


def bigrams(text):
    words = re.findall(r"[a-z0-9]+", text.lower())
    return collections.Counter(zip(words, words[1:]))


def shape_of(q):
    columns = tuple(sorted(tuple(c["data_type"].upper() for c in t["columns"]) for t in q["tables"]))
    out = q.get("expected_output") or []
    return columns, len(out[0]) if out else 0


def similarities(questions):
    """Yield (score info) for every pair: statement TF-IDF cosine, title ratio, same shape."""
    docs = [bigrams(q["question"]) for q in questions]
    df = collections.Counter(g for d in docs for g in d)
    n = len(questions)
    vectors = [{g: c * math.log((n + 1) / (df[g] + 0.5)) for g, c in d.items()} for d in docs]
    norms = [math.sqrt(sum(v * v for v in vec.values())) or 1 for vec in vectors]
    shapes = [shape_of(q) for q in questions]
    titles = [normalize_title(q["title"]) for q in questions]
    for i, j in itertools.combinations(range(n), 2):
        small, big = (vectors[i], vectors[j]) if len(vectors[i]) < len(vectors[j]) else (vectors[j], vectors[i])
        cosine = sum(v * big.get(k, 0) for k, v in small.items()) / (norms[i] * norms[j])
        (base_i, part_i), (base_j, part_j) = titles[i], titles[j]
        series = part_i and part_j and base_i == base_j
        ratio = 0 if series else difflib.SequenceMatcher(None, base_i, base_j).ratio()
        yield i, j, cosine, ratio, shapes[i] == shapes[j]


def check_duplicates(questions, focus, errors, warnings):
    """Solutions can be written many ways, so compare statements, titles and data shape, never SQL."""
    for i, j, statement, title, same_shape in similarities(questions):
        a, b = questions[i]["slug"], questions[j]["slug"]
        if focus and a not in focus and b not in focus:
            continue
        pair = f"'{a}' and '{b}'"
        if statement >= STATEMENT_FAIL:
            errors.append(f"Near-copy: {pair} have {statement:.0%} similar statements")
        elif title >= TITLE_FAIL:
            errors.append(f"Near-copy: {pair} have almost the same title")
        elif statement >= STATEMENT_WARN:
            warnings.append(f"Possible duplicate: {pair}, statements {statement:.0%} similar")
        elif title >= TITLE_WARN:
            warnings.append(f"Possible duplicate: {pair}, very similar titles")
        elif same_shape and statement >= SHAPE_STATEMENT_WARN:
            warnings.append(f"Possible duplicate: {pair} share tables, output shape and wording ({statement:.0%})")


# ---------------------------------------------------------------- the gates

def load_questions(root, errors):
    folder = os.path.join(root, "questions")
    files = sorted(f for f in os.listdir(folder) if f.endswith(".json"))
    questions = []
    for name in files:
        try:
            with open(os.path.join(folder, name), encoding="utf-8") as fp:
                q = json.load(fp)
        except ValueError as err:
            errors.append(f"[{name}] is not valid JSON: {err}")
            continue
        q["_file"] = name
        questions.append(q)
    return files, questions


def check_structure(questions, errors):
    seen_slugs, seen_ids = {}, {}
    for q in questions:
        name = q["_file"]
        missing = [f for f in REQUIRED if f not in q]
        if missing:
            errors.append(f"[{name}] missing fields: {', '.join(missing)}")
            continue
        slug = q["slug"]
        if slug != name[:-5]:
            errors.append(f"[{name}] slug '{slug}' must match the file name")
        if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug):
            errors.append(f"[{name}] slug '{slug}' must be lowercase words joined by hyphens")
        if q["difficulty"] not in DIFFICULTIES:
            errors.append(f"[{slug}] difficulty must be Easy, Medium or Hard, not '{q['difficulty']}'")
        for key, seen in (("slug", seen_slugs), ("question_id", seen_ids)):
            if q[key] in seen:
                errors.append(f"[{slug}] {key} '{q[key]}' is already used by {seen[q[key]]}")
            seen[q[key]] = slug
        ids = [tc.get("test_case_id") for tc in q["test_cases"]]
        if len(ids) != len(set(ids)):
            errors.append(f"[{slug}] test_case_id values must be unique")
        if not q["reference_sql"].strip():
            errors.append(f"[{slug}] reference_sql is empty")


def check_types(questions, errors):
    for q in questions:
        for table in q.get("tables", []):
            for col in table.get("columns", []):
                base = re.sub(r"\(.*\)", "", col["data_type"].upper()).strip()
                if base not in BASE_TYPES:
                    errors.append(f"[{q['slug']}] invalid MySQL type {col['data_type']} in column {col['column_name']}")


def check_test_cases(questions, baseline, errors, warnings):
    legacy = set(baseline.get("repeated_test_inputs", []))
    for q in questions:
        slug, cases = q["slug"], q.get("test_cases", [])
        minimum = DIFFICULTIES.get(q.get("difficulty"), 4)
        if len(cases) < minimum:
            errors.append(f"[{slug}] needs at least {minimum} test cases for {q.get('difficulty')}, has {len(cases)}")
        if not any(has_empty_case(tc) for tc in cases):
            errors.append(f"[{slug}] needs an empty-result test case")
        inputs = [json.dumps(tc.get("input_data"), sort_keys=True) for tc in cases]
        if len(inputs) != len(set(inputs)):
            (warnings if slug in legacy else errors).append(f"[{slug}] has test cases with identical input data")


def check_forbidden(questions, errors):
    for q in questions:
        sql = q.get("reference_sql", "").upper()
        for pattern in FORBIDDEN:
            if pattern in sql:
                errors.append(f"[{q['slug']}] reference_sql uses '{pattern.strip()}', which is not MySQL 8.0")


def check_live_sql(questions, errors):
    """Run reference_sql on every test case and compare with expected_output."""
    from engine.runner import SQLRunner
    from engine.comparator import compare
    runner = SQLRunner()
    for q in questions:
        for tc in q.get("test_cases", []):
            label = f"[{q['slug']}] {tc.get('test_case_id', 'test case')}"
            result = runner.execute(q.get("tables", []), tc.get("input_data", {}), q["reference_sql"])
            if not result.success:
                errors.append(f"{label}: reference_sql failed: {(result.error or '').splitlines()[0]}")
                break
            matched, _ = compare(tc.get("expected_output", []), result.rows,
                                 order_sensitive=q.get("order_sensitive", False))
            if not matched:
                errors.append(f"{label}: reference_sql output differs from expected_output")


def run(root, only):
    errors, warnings = [], []
    files, questions = load_questions(root, errors)
    if len(files) < MIN_QUESTIONS:
        errors.append(f"Expected at least {MIN_QUESTIONS} question files, found {len(files)}")
    print(f"Gate 1 (Coverage): {len(files)} question files (minimum {MIN_QUESTIONS}).")

    questions = [q for q in questions if all(f in q for f in REQUIRED)] or questions
    check_structure(questions, errors)
    print("Gate 2 (Structure): required fields, unique slug and question_id.")
    check_types(questions, errors)
    print("Gate 3 (Schema): MySQL 8.0 column types.")
    check_test_cases(questions, load_baseline(), errors, warnings)
    print("Gate 4 (Test cases): counts by difficulty, empty case, no repeated inputs.")
    check_forbidden(questions, errors)
    print("Gate 5 (Dialect): no non-MySQL syntax in reference_sql.")
    usable = [q for q in questions if all(f in q for f in REQUIRED)]
    check_live_sql(usable, errors)
    print("Gate 6 (Live SQL): reference_sql run on every test case.")
    focus = {q["slug"] for q in usable if q["_file"] in only} if only else None
    check_duplicates(usable, focus, errors, warnings)
    print("Gate 7 (Duplicates): statement, title and data-shape similarity.")
    return errors, warnings


def write_summary(errors, warnings):
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if not path:
        return
    lines = ["## Question checks", "", "Passed." if not errors else f"**{len(errors)} problem(s) to fix.**", ""]
    lines += [f"- ❌ {e}" for e in errors] + [f"- ⚠️ {w}" for w in warnings]
    with open(path, "a", encoding="utf-8") as fp:
        fp.write("\n".join(lines) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--root", default=HERE, help="checkout that contains the questions/ folder")
    parser.add_argument("--only", nargs="*", default=None, help="question file names for the duplicate check")
    args = parser.parse_args()

    errors, warnings = run(args.root, set(args.only) if args.only else None)
    github = bool(os.environ.get("GITHUB_ACTIONS"))
    for w in warnings:
        print(f"::warning::{w}" if github else f"WARNING: {w}")
    for e in errors:
        print(f"::error::{e}" if github else f"ERROR: {e}")
    write_summary(errors, warnings)
    if errors:
        print(f"\n{len(errors)} problem(s) found.")
        sys.exit(1)
    print("\nALL QUALITY GATES PASSED" + (f" ({len(warnings)} warning(s))" if warnings else "") + "!")


if __name__ == "__main__":
    main()
