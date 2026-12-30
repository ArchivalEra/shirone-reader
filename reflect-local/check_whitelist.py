#!/usr/bin/env python3
"""Strict exact-file .gitignore whitelist gate."""
from __future__ import annotations

import os
import posixpath
import subprocess
import sys
from pathlib import PurePosixPath

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(REPO, "zreflect"))

import i18n  # noqa: E402

_WILDCARD_CHARS = "*?[]\\"


def whitelist_rules(gitignore_text: str) -> list[str]:
    """Return non-empty, non-comment lines from `.gitignore`."""
    return [
        line.strip()
        for line in gitignore_text.splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    ]


def validate_whitelist(gitignore_text: str | None, tracked_files: list[str]) -> list[str]:
    """Validate strict exact-file whitelist rules and verify all tracked files are listed."""
    if gitignore_text is None:
        return ["missing .gitignore (strict exact-file whitelist required)"]
    rules = whitelist_rules(gitignore_text)
    if rules[:2] != ["*", "!*/"]:
        return ["first two rules in .gitignore must be '*' and '!*/'"]
    problems: list[str] = []
    allowed: set[str] = set()
    for rule in rules[2:]:
        path = rule[2:] if rule.startswith("!/") else ""
        if (
            not rule.startswith("!/")
            or not path
            or any(c in path for c in _WILDCARD_CHARS)
            or path.endswith("/")
            or posixpath.normpath(path) != path
            or path.startswith("/")
            or ".." in PurePosixPath(path).parts
        ):
            problems.append(f"invalid exact whitelist rule: {rule}")
            continue
        allowed.add(path)
    missing = sorted(set(tracked_files) - allowed)
    for rel in missing:
        problems.append(f"tracked file not in .gitignore whitelist: {rel}")
    return problems


def _git_tracked(repo: str) -> list[str]:
    proc = subprocess.run(
        ["git", "-c", "core.quotepath=false", "ls-files", "--cached", "-z"],
        cwd=repo,
        capture_output=True,
        check=True,
    )
    return [entry.decode("utf-8", errors="surrogateescape") for entry in proc.stdout.split(b"\0") if entry]


def _read_gitignore(repo: str) -> str | None:
    path = os.path.join(repo, ".gitignore")
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def run(_argv: list[str]) -> int:
    """Validate repository `.gitignore` whitelist against all tracked/staged files."""
    problems = validate_whitelist(_read_gitignore(REPO), _git_tracked(REPO))
    if problems:
        for item in problems:
            print(f"FAIL: {item}", file=sys.stderr)
        return 1
    print("OK (strict exact-file .gitignore whitelist)")
    return 0


def _cases():
    return [
        ("missing_gitignore_rejected", lambda: bool(validate_whitelist(None, ["a.md"]))),
        ("missing_header_rejected", lambda: bool(validate_whitelist("!/a.md\n", ["a.md"]))),
        ("wildcard_rule_rejected", lambda: bool(validate_whitelist("*\n!*/\n!/*.md\n", []))),
        ("dir_rule_rejected", lambda: bool(validate_whitelist("*\n!*/\n!/docs/\n", []))),
        ("dotdot_rule_rejected", lambda: bool(validate_whitelist("*\n!*/\n!/a/../b.md\n", []))),
        ("unlisted_tracked_rejected", lambda: bool(validate_whitelist("*\n!*/\n!/a.md\n", ["a.md", "b.md"]))),
        ("valid_exact_whitelist_passes", lambda: validate_whitelist("*\n!*/\n# note\n!/a.md\n!/sub/b.py\n", ["a.md", "sub/b.py"]) == []),
    ]


if __name__ == "__main__":
    raise SystemExit(i18n.main_selftest_or(sys.argv[1:], "Whitelist .gitignore gate", _cases, run))
