#!/usr/bin/env python3
"""
Write data/community.json for the Contribute page and question attribution.

Everything comes from this repository's git history: author names, commit
subjects and the dates question files changed. Email addresses are never written
out and nothing is requested from GitHub or any other service.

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


def git(*args):
    return subprocess.run(
        ["git", "-C", str(ROOT), *args],
        check=True, capture_output=True, encoding="utf-8", errors="replace",
    ).stdout


def display_name(author):
    # Some people commit with an address as their name; never publish the domain
    return author.split("@")[0].strip() or "Unknown"


def tidy(subject):
    """'fix(ui): tidy header' -> 'Tidy header'"""
    text = PREFIX.sub("", subject).strip() or subject.strip()
    return text[:1].upper() + text[1:]


def read_commits():
    """Commits oldest first, each with (status, old_path, path) for the files it touched."""
    log = git("log", "--reverse", "--no-merges", "-M", "--name-status", "--date=short",
              f"--format={RECORD}%h{FIELD}%aN{FIELD}%ad{FIELD}%s")
    for block in log.split(RECORD)[1:]:
        header, *lines = block.split("\n")
        sha, author, date, subject = header.split(FIELD, 3)
        parts = (line.split("\t") for line in lines if line)
        yield sha, author, date, subject, [(p[0][0], p[1], p[-1]) for p in parts]


def build():
    people, questions, recent = {}, {}, []

    for sha, author, date, subject, files in read_commits():
        if author.endswith("[bot]"):
            continue
        name = display_name(author)
        person = people.setdefault(
            name, {"name": name, "commits": 0, "first": date, "last": date, "touched": set()})
        person["commits"] += 1
        person["first"] = min(person["first"], date)
        person["last"] = max(person["last"], date)
        recent.append({"hash": sha, "author": name, "date": date, "summary": tidy(subject)})

        for status, old_path, path in files:
            match = QUESTION.match(path)
            if not match:
                continue
            slug = match.group(1)
            if status == "D":
                questions.pop(slug, None)
                continue
            previous = QUESTION.match(old_path)
            if status == "R" and previous and previous.group(1) in questions:
                # A renamed question keeps its original author
                questions[slug] = questions.pop(previous.group(1))
            info = questions.get(slug)
            if info:
                info.update(updated_by=name, updated=date, revisions=info["revisions"] + 1)
            else:
                questions[slug] = {"added_by": name, "added": date,
                                   "updated_by": name, "updated": date, "revisions": 1}
            person["touched"].add(slug)

    live = {path.stem for path in (ROOT / "questions").glob("*.json")}
    questions = {slug: info for slug, info in sorted(questions.items()) if slug in live}

    contributors = []
    for person in people.values():
        touched = person.pop("touched")
        person["added"] = sum(1 for q in questions.values() if q["added_by"] == person["name"])
        person["improved"] = sum(
            1 for slug in touched
            if slug in questions and questions[slug]["added_by"] != person["name"])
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
