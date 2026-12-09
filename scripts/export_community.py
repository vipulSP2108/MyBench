#!/usr/bin/env python3
"""
Write data/community.json for the Contribute page and question attribution.

Everything comes from this repository's git history: author names, commit
subjects, `Co-authored-by:` lines and the dates question files changed. Email
addresses are never written out and nothing is requested from GitHub.

Per question it records:
  added_by / added   who created it and when (the first commit; never changes)
  co_authors         people credited on that first commit with Co-authored-by
  version            1 on creation, +1 for each *substantive* change: the statement,
                     tables, sample data, test cases, expected output or reference SQL.
                     Typos in notes, tags, titles and formatting don't count.
  modified           date of the last substantive change
  modifiers          people (in order) who made substantive changes after creation
  prs                pull request numbers found in commit subjects, like "(#12)"
  updated_by / updated / revisions   any change at all, kept for older pages

The Pages workflow runs this before each deploy. Run it from a full clone: a
shallow clone would credit every question to the last commit, so the script
leaves the existing files alone in that case.
"""

import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUTPUTS = [ROOT / "web/static/data/community.json", ROOT / "docs/data/community.json"]
RECENT_LIMIT = 8
RECORD, FIELD = "\x1e", "\x1f"
PREFIX = re.compile(r"^\w+(\([^)]*\))?!?:\s*")
QUESTION = re.compile(r"^questions/([^/]+)\.json$")
PR_NUMBER = re.compile(r"\(#(\d+)\)|[Mm]erge pull request #(\d+)")
SUBSTANTIVE = ("question", "tables", "sample_data", "test_cases", "expected_output",
               "reference_sql", "order_sensitive")


def git(*args):
    return subprocess.run(
        ["git", "-C", str(ROOT), *args],
        check=True, capture_output=True, encoding="utf-8", errors="replace",
    ).stdout


def display_name(author):
    # Some people commit with an address as their name; never publish the domain
    return author.split("@")[0].strip() or "Unknown"


def co_author_names(trailer_text):
    """'Ada <ada@x.org>' lines -> ['Ada']; addresses are dropped."""
    names = []
    for line in trailer_text.split("\x1d"):
        name = display_name(re.sub(r"<[^>]*>", "", line).strip())
        if name and name != "Unknown" and name not in names and not name.endswith("[bot]"):
            names.append(name)
    return names


def question_at(sha, path):
    """The question file as it was in a commit, or None if unreadable."""
    try:
        return json.loads(git("show", f"{sha}:{path}"))
    except (subprocess.CalledProcessError, ValueError):
        return None


def is_substantive(before, after):
    if before is None or after is None:
        return True
    return any(before.get(key) != after.get(key) for key in SUBSTANTIVE)


def tidy(subject):
    """'fix(ui): tidy header' -> 'Tidy header'"""
    text = PREFIX.sub("", subject).strip() or subject.strip()
    return text[:1].upper() + text[1:]


def read_commits():
    """Commits oldest first, each with (status, old_path, path) for the files it touched."""
    log = git("log", "--reverse", "--no-merges", "-M", "--name-status", "--date=short",
              f"--format={RECORD}%h{FIELD}%aN{FIELD}%ad{FIELD}%s{FIELD}"
              "%(trailers:key=Co-authored-by,valueonly,separator=%x1d)")
    for block in log.split(RECORD)[1:]:
        header, *lines = block.split("\n")
        sha, author, date, subject, trailers = header.split(FIELD, 4)
        parts = (line.split("\t") for line in lines if line)
        yield sha, author, date, subject, trailers, [(p[0][0], p[1], p[-1]) for p in parts]


def build():
    people, questions, recent, contents = {}, {}, [], {}

    def person_for(name, date):
        person = people.setdefault(
            name, {"name": name, "commits": 0, "first": date, "last": date, "touched": set()})
        person["first"] = min(person["first"], date)
        person["last"] = max(person["last"], date)
        return person

    for sha, author, date, subject, trailers, files in read_commits():
        if author.endswith("[bot]"):
            continue
        name = display_name(author)
        person = person_for(name, date)
        person["commits"] += 1
        recent.append({"hash": sha, "author": name, "date": date, "summary": tidy(subject)})
        helpers = [n for n in co_author_names(trailers) if n != name]
        pr_numbers = sorted({int(n) for m in PR_NUMBER.findall(subject) for n in m if n})

        for status, old_path, path in files:
            match = QUESTION.match(path)
            if not match:
                continue
            slug = match.group(1)
            if status == "D":
                questions.pop(slug, None)
                contents.pop(slug, None)
                continue
            previous = QUESTION.match(old_path)
            if status == "R" and previous and previous.group(1) in questions:
                # A renamed question keeps its original author and history
                questions[slug] = questions.pop(previous.group(1))
                contents[slug] = contents.pop(previous.group(1), None)
            after = question_at(sha, path)
            info = questions.get(slug)
            if info:
                info.update(updated_by=name, updated=date, revisions=info["revisions"] + 1)
                if is_substantive(contents.get(slug), after):
                    info.update(version=info["version"] + 1, modified=date)
                    if name != info["added_by"] and name not in info["modifiers"]:
                        info["modifiers"].append(name)
                    for helper in helpers:
                        if helper != info["added_by"] and helper not in info["modifiers"]:
                            info["modifiers"].append(helper)
                            person_for(helper, date)["touched"].add(slug)
            else:
                info = questions[slug] = {
                    "added_by": name, "added": date, "co_authors": helpers,
                    "version": 1, "modified": date, "modifiers": [],
                    "updated_by": name, "updated": date, "revisions": 1, "prs": []}
                for helper in helpers:
                    person_for(helper, date)
            info["prs"] = sorted(set(info["prs"]) | set(pr_numbers))
            contents[slug] = after
            person["touched"].add(slug)

    live = {path.stem for path in (ROOT / "questions").glob("*.json")}
    questions = {slug: info for slug, info in sorted(questions.items()) if slug in live}

    contributors = []
    for person in people.values():
        touched = person.pop("touched")
        person["added"] = sum(
            1 for q in questions.values()
            if person["name"] == q["added_by"] or person["name"] in q["co_authors"])
        person["improved"] = sum(
            1 for slug in touched
            if slug in questions and person["name"] in questions[slug]["modifiers"])
        contributors.append(person)
    # Most recently active first, so a first contribution is visible straight away
    contributors.sort(key=lambda p: (p["last"], p["commits"]), reverse=True)

    recent.reverse()
    return {
        "updated": recent[0]["date"] if recent else None,
        "contributors": contributors,
        "recent": recent[:RECENT_LIMIT],
        "questions": questions,
    }


def main():
    try:
        if git("rev-parse", "--is-shallow-repository").strip() == "true":
            print("Shallow clone: community.json left unchanged (fetch the full history first).")
            return
        data = build()
    except (OSError, subprocess.CalledProcessError) as error:
        print(f"Git history unavailable, community.json left unchanged: {error}")
        return

    text = json.dumps(data, indent=1, ensure_ascii=False) + "\n"
    for path in OUTPUTS:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        print(f"Wrote {path.relative_to(ROOT)}")
    print(f"{len(data['contributors'])} contributor(s), {len(data['questions'])} question(s)")


if __name__ == "__main__":
    main()
