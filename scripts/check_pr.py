#!/usr/bin/env python3
"""
Scope and tamper checks for a pull request.

    python3 scripts/check_pr.py --repo PR_CHECKOUT --base BASE_SHA [--head REF] [--maintainer]

Credit and version history are worked out from git by export_community.py, so a
pull request must not write them into a question file, rename a question, or
hand-edit files that are generated. Changes to the build and the checks themselves
are for maintainers.

CI runs this copy from the base branch, never from the pull request, so a PR can't
edit the rules that judge it.
"""

import argparse
import json
import os
import subprocess
import sys

# Fields that only the export script may produce
PROTECTED_FIELDS = {
    "added_by", "added", "modified", "modifiers", "version", "modified_count", "revisions",
    "updated", "updated_by", "pr", "prs", "verified", "verification", "contributors",
    "credit", "attribution", "proposed_by", "co_authors",
}
IMMUTABLE_FIELDS = ("slug", "question_id")

GENERATED = (
    "web/static/data/", "docs/data/",   # built from questions/ and git history at deploy
)
MAINTAINER_ONLY = (".github/", "scripts/", "engine/", "test_quality_gates.py", "cli.py", "web/server.py")


def git(repo, *args, check=True):
    result = subprocess.run(["git", "-C", repo, *args], capture_output=True, encoding="utf-8", errors="replace")
    if check and result.returncode:
        raise RuntimeError(result.stderr.strip() or f"git {' '.join(args)} failed")
    return result.stdout


def show_json(repo, ref, path):
    out = git(repo, "show", f"{ref}:{path}", check=False)
    try:
        return json.loads(out) if out else None
    except ValueError:
        return None


def changed_files(repo, base, head):
    """(status, old_path, path) for each file the PR changes."""
    rows = []
    for line in git(repo, "diff", "--name-status", "-M", f"{base}", head).splitlines():
        parts = line.split("\t")
        rows.append((parts[0][0], parts[1], parts[-1]))
    return rows


def check(repo, base, head, maintainer):
    errors, notices = [], []
    files = changed_files(repo, base, head)

    for status, old, path in files:
        is_question = path.startswith("questions/") and path.endswith(".json")
        was_question = old.startswith("questions/") and old.endswith(".json")

        if is_question or was_question:
            if status == "R":
                errors.append(f"{old} is renamed to {path}. A question's slug and file name never change.")
                continue
            if status == "D":
                (notices if maintainer else errors).append(
                    f"{path} is deleted. Removing a question is a maintainer decision, so open an issue first.")
                continue
            new = show_json(repo, head, path)
            if new is None:
                errors.append(f"{path} is not valid JSON.")
                continue
            old_q = show_json(repo, base, path) if status == "M" else None

            injected = sorted(f for f in PROTECTED_FIELDS if f in new and (old_q is None or old_q.get(f) != new[f]))
            if injected:
                errors.append(
                    f"{path} sets {', '.join(injected)}. Credit, version and PR numbers are generated from "
                    "git history and can't be written by hand. Remove them.")
            if old_q:
                for field in IMMUTABLE_FIELDS:
                    if old_q.get(field) != new.get(field):
                        errors.append(f"{path} changes {field} ('{old_q.get(field)}' to '{new.get(field)}'). "
                                      "That identifies the question and never changes.")
            continue

        if path.startswith(GENERATED):
            (notices if maintainer else errors).append(
                f"{path} is generated at deploy time from questions/ and git history. "
                "Don't edit or commit it; remove it from this PR.")
        elif path.startswith(MAINTAINER_ONLY) or path == "requirements.txt":
            (notices if maintainer else errors).append(
                f"{path} is part of the build or the checks, which maintainers manage. "
                "Open an issue to discuss a change to it.")

    questions = [f for f in files if f[2].startswith("questions/")]
    other = [f for f in files if not f[2].startswith("questions/")]
    if questions and other and not maintainer:
        names = ", ".join(sorted({f[2] for f in other})[:4])
        errors.append(f"A question PR should only touch questions/, but it also changes: {names}.")
    return errors, notices


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--repo", default=".")
    parser.add_argument("--base", required=True)
    parser.add_argument("--head", default="HEAD")
    parser.add_argument("--maintainer", action="store_true", help="the author may change build files and delete questions")
    args = parser.parse_args()

    errors, notices = check(args.repo, args.base, args.head, args.maintainer)
    github = bool(os.environ.get("GITHUB_ACTIONS"))
    for n in notices:
        print(f"::notice::{n}" if github else f"NOTE: {n}")
    for e in errors:
        print(f"::error::{e}" if github else f"ERROR: {e}")

    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary and (errors or notices):
        with open(summary, "a", encoding="utf-8") as fp:
            fp.write("## Scope and tamper checks\n\n")
            fp.write("\n".join([f"- ❌ {e}" for e in errors] + [f"- ℹ️ {n}" for n in notices]) + "\n")
    if errors:
        print(f"\n{len(errors)} problem(s) found.")
        sys.exit(1)
    print("Scope and tamper checks passed.")


if __name__ == "__main__":
    main()
