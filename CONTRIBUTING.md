# Contributing to MyBench

Thank you for your interest in contributing to **MyBench**! 

MyBench is a community-driven, open-source SQL practice and validation benchmark suite built under the [Non-Commercial License](LICENSE). Every question definition, test dataset, and engine script is open and transparent. All queries execute client-side via WebAssembly or in-memory locally, with complete data sovereignty for the user.

Whether you are fixing a typo, refining a SQL solution, adding boundary edge test cases, or developing new interface features, every contribution helps build a stronger practice platform for everyone.

> [!TIP]
> If you are setting up or self-hosting the project locally for development or offline practice, see our [Local Setup & Self-Hosting Guide (LOCAL_HOSTING.md)](LOCAL_HOSTING.md).

---

## 🌟 Ways to Contribute

There are many ways you can help improve MyBench:

1. **Report Bugs & Edge Case Discrepancies**: Found a question where a valid MySQL solution fails, or an incorrect reference solution passes? Let us know!
2. **Contribute New Interview Questions**: Add real-world SQL interview problems asked by top tech companies.
3. **Enhance Test Suites**: Add tricky edge cases (e.g. ties, NULLs, empty tables, leap years, timezone boundaries) to existing questions.
4. **Improve the Web Platform**: Enhance the SPA, UI accessibility, keyboard shortcuts, or themes.
5. **Documentation**: Improve guides, explanations, and solution breakdowns for learners.

---

## 🐛 Reporting Issues & Bugs

If you find an issue or have a feature idea, please open a ticket on GitHub:
👉 **[Open a GitHub Issue](https://github.com/vipulSP2108/MyBench/issues/new/choose)**

### How to Write a Great Issue:
* **Clear Title**: Summarize the problem or question slug (e.g., `[Bug] Order sensitivity on '2nd-ride-delay'`).
* **Description**: Explain what happened vs. what was expected.
* **SQL Query**: If reporting an execution or validation issue, include your SQL query and the expected vs. actual output.
* **Environment**: Note whether you experienced it on the web (GitHub Pages) or locally via the Python CLI.

### Issue Labels & Tags Taxonomy:
When creating or triaging issues, the following tags are used so developers can easily find tasks to work on:
* `bug`: Something isn't working as intended.
* `question-request`: Proposal for a new interview question.
* `edge-case`: Missing edge cases or boundary test conditions.
* `enhancement`: Feature request or UI/UX improvement.
* `good first issue`: Ideal tasks for beginners looking to contribute.
* `documentation`: Improvements to README, guides, or question descriptions.
* `sql-engine`: Engine execution, dialect transpilation, or DuckDB/MySQL compatibility.

> 💡 **For Developers**: If you want to solve an open issue, comment on the issue saying *"I would like to work on this!"* to claim it, and we will assign it to you.

---

## 💻 Local Development Setup

### 1. Clone Your Fork
```bash
git clone https://github.com/<your-username>/MyBench.git
cd MyBench
```

### 2. Install Dependencies
```bash
pip install -r requirements.txt
```
*(Dependencies are minimal: `duckdb`, `sqlglot`, `pymysql`)*

### 3. Launch the Local Web Platform
```bash
python3 cli.py serve
```
Open **http://127.0.0.1:8080** in your browser.

---

## 🧪 Testing & Quality Gates

Run the checks before you open a pull request. They are the same ones CI runs:

```bash
# Schema, MySQL types, test-case counts, dialect, duplicates, and your SQL run on every test case
python3 test_quality_gates.py
```

What the checks look at:

| Check | What it needs |
| --- | --- |
| Structure | Required fields, a lowercase hyphenated `slug` that matches the file name, unique `slug` and `question_id` |
| Test cases | Easy 4, Medium 5, Hard 6, including one where the result is empty, and no two with the same input |
| Live SQL | `reference_sql` runs on every test case and matches `expected_output` (respecting `order_sensitive`) |
| Dialect | No non-MySQL syntax such as `TOP`, `GETDATE`, `::`, `DATE_TRUNC` |
| Duplicates | Compares statements, titles and table shapes, never the SQL, because one problem has many valid solutions. A close match fails; a possible match is a warning for a reviewer |

Pull requests also get a scope check. A question PR should only change files in `questions/`. Changes to `scripts/`, `engine/`, `.github/` and the generated files in `web/static/data/` and `docs/` are for maintainers: those files are rebuilt when the site is deployed, so you never need to run the export or build scripts to contribute a question.

## 🏷️ How credit works

Credit is read from git history, not from the question file, so it can't be typed in by hand. Don't add fields such as `added_by` or `version`; the checks reject them.

* **Added by**: the author of the commit that first added the question. Never changes.
* **Co-authors**: people named in `Co-authored-by:` lines on that commit. If someone proposed the question and you wrote the file, add their line to your commit message:

  ```
  Co-authored-by: Their Name <their-id+their-login@users.noreply.github.com>
  ```
* **Version**: starts at 1 and goes up by one for each change to the statement, tables, sample data, test cases, expected output or reference SQL. Notes, tags, title and formatting changes don't count.
* **Improved by**: people who made those changes after the first version, including their co-authors.
* **PRs**: pull request numbers in commit subjects, like `(#12)`. GitHub adds this when it squash-merges.

Contributor names and question history on the site are generated at deploy time. To preview them locally run `python3 scripts/export_community.py`.

> Names come from the git author name, which anyone can set. Treat credit as a record of who did the work, not as proof of identity.

---

## 📥 Submitting a Pull Request (PR)

1. **Create a Topic Branch**:
   ```bash
   git checkout -b fix/issue-description
   # or
   git checkout -b feat/new-question-name
   ```
2. **Commit Your Changes**:
   Write clear, concise commit messages:
   ```bash
   git commit -m "fix(questions): Add missing tie-breaker edge case to yoy-growth-rate"
   ```
3. **Push to Your Fork**:
   ```bash
   git push origin fix/issue-description
   ```
4. **Open a Pull Request**:
   Go to **[https://github.com/vipulSP2108/MyBench/pulls](https://github.com/vipulSP2108/MyBench/pulls)** and click **New pull request**.
   - Fill out the PR template describing the changes made.
   - Reference any linked issues (e.g. `Fixes #12`).
   - Confirm that `python3 test_quality_gates.py` and `python3 cli.py validate-all` pass cleanly.

---

## 🤝 Code of Conduct & Review Process

* We review and test all Pull Requests promptly.
* Be respectful, constructive, and supportive in code reviews and discussions.
* Once approved, your PR will be merged into `main` and automatically published to the live GitHub Pages platform!

**Thank you for helping empower thousands of candidates to learn SQL freely! 💙**
