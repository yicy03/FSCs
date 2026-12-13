#!/usr/bin/env python3
"""Remove the delegated round's worktrees, keeping the branches.

Each blind round runs in a worktree under `~/codex-work/`, so the
delegate's changes are isolated from the main tree until they are merged.
Once a round is merged, the worktree is just a second copy of the
history - and a second copy that can drift.

This removes the worktrees of the rounds that are already merged and
**keeps the branches**, because the branch is where the round's commits
live and where its report can be diffed against the merge.

A worktree whose branch is NOT an ancestor of main is left alone: it
holds work that has not been merged, and removing it would lose it.

Usage:
    python3.12 tests/clean_worktrees.py            # report only
    python3.12 tests/clean_worktrees.py --remove   # remove the merged ones
"""
import argparse
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.expanduser("~/codex-work")


def git(*args):
    return subprocess.run(["git", "-C", ROOT] + list(args),
                          capture_output=True, text=True).stdout.strip()


def worktrees():
    out = git("worktree", "list", "--porcelain")
    entries = []
    current = {}
    for line in out.splitlines():
        if line.startswith("worktree "):
            if current:
                entries.append(current)
            current = {"path": line.split(" ", 1)[1]}
        elif line.startswith("branch "):
            current["branch"] = line.split(" ", 1)[1].replace("refs/heads/", "")
    if current:
        entries.append(current)
    return entries


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--remove", action="store_true")
    args = ap.parse_args()

    main_head = git("rev-parse", "main")
    entries = worktrees()
    print("worktrees under %s" % ROOT)
    print()
    for e in entries:
        path = e["path"]
        branch = e.get("branch", "")
        if path == ROOT:
            print("  (main) %s" % ROOT)
            continue
        merged = False
        if branch:
            merged = git("merge-base", "--is-ancestor", branch, "main") == ""
            # git returns non-zero when it is NOT an ancestor
            rc = subprocess.run(["git", "-C", ROOT, "merge-base",
                                  "--is-ancestor", branch, "main"],
                                 capture_output=True).returncode
            merged = (rc == 0)
        print("  %-52s branch=%-24s %s"
              % (path, branch, "MERGED" if merged else "NOT MERGED"))
        if args.remove and merged:
            subprocess.run(["git", "-C", ROOT, "worktree", "remove",
                            "--force", path], capture_output=True)
            print("     removed (the branch keeps the commits)")
    print()
    if not args.remove:
        print("run again with --remove to remove the merged ones")
    return 0


if __name__ == "__main__":
    sys.exit(main())
