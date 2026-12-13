#!/usr/bin/env python3
"""Audit what the context compressor has actually done to this session.

WHY
---
The compression settings were changed so that the session would compress
on its own instead of waiting for a manual /compress.  The claim that
they work is a claim about the DATABASE, and it should be checked there
rather than assumed from the configuration file.

WHAT IT CHECKS
--------------
1. Which messages the compressor replaced.  It must be the TOOL OUTPUT -
   the long results that fill the context - and never the user's own
   messages or the assistant's replies.
2. How much was reclaimed: the characters of the replaced output against
   the size of the summary that replaced it.
3. That the protected tail is still intact: the most recent exchanges
   are present and active.
4. The configured thresholds, so the settings and the behaviour can be
   read together.

Usage:
    python3.12 tests/audit_compression.py [--session ID]
"""
import argparse
import os
import sqlite3
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DB = os.path.expanduser("~/.hermes/state.db")
CONFIG = os.path.expanduser("~/.hermes/config.yaml")


def current_session():
    """The most recently touched session."""
    con = sqlite3.connect(DB)
    cur = con.cursor()
    cur.execute("""SELECT session_id FROM session_model_usage
                   ORDER BY last_seen DESC LIMIT 1""")
    row = cur.fetchone()
    con.close()
    return row[0] if row else None


def config_block():
    """The compression settings, as they are on disk."""
    out = {}
    if not os.path.exists(CONFIG):
        return out
    inside = False
    with open(CONFIG, encoding="utf-8") as fh:
        for line in fh:
            if line.startswith("compression:"):
                inside = True
                continue
            if inside:
                if line and not line[0].isspace():
                    break
                if ":" in line:
                    key, _, value = line.partition(":")
                    out[key.strip()] = value.strip()
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--session", default=None)
    args = ap.parse_args()
    sid = args.session or current_session()
    if not sid:
        print("no session found")
        return 2

    print("COMPRESSION AUDIT")
    print("session: %s" % sid)
    print()
    print("1. THE SETTINGS ON DISK")
    print("-" * 70)
    cfg = config_block()
    for key in ("enabled", "threshold", "threshold_tokens", "target_ratio",
                "protect_last_n", "proactive_prune_tokens",
                "min_tail_user_messages"):
        print("   %-24s %s" % (key, cfg.get(key, "(not set)")))

    con = sqlite3.connect(DB)
    cur = con.cursor()
    cur.execute("""SELECT role, COUNT(*), SUM(LENGTH(content))
                   FROM messages WHERE session_id=? AND compacted=1
                   GROUP BY role""", (sid,))
    compacted = cur.fetchall()
    cur.execute("""SELECT role, COUNT(*), SUM(LENGTH(content))
                   FROM messages WHERE session_id=? AND active=1
                   GROUP BY role""", (sid,))
    live = cur.fetchall()
    cur.execute("""SELECT COUNT(*), SUM(LENGTH(_compressed_summary))
                   FROM messages WHERE session_id=? AND compacted=1""", (sid,))
    n_comp, summary_chars = cur.fetchone()
    cur.execute("""SELECT LENGTH(content) FROM messages
                   WHERE session_id=? AND compacted=1""", (sid,))
    original_chars = sum(r[0] or 0 for r in cur.fetchall())
    con.close()

    print()
    print("2. WHAT THE COMPRESSOR REPLACED")
    print("-" * 70)
    print("   by role: %s" % (compacted or "(nothing replaced yet)"))
    print("   live by role: %s" % (live or "(none)"))
    print()
    if compacted:
        roles = {r[0] for r in compacted}
        ok = roles <= {"tool"}
        print("   only TOOL OUTPUT was replaced: %s" % ("YES" if ok else "NO - %s" % roles))
        user_rows = [r for r in live if r[0] == "user"]
        print("   the user's own messages still live: %d" % (user_rows[0][1] if user_rows else 0))
        reclaimed = original_chars - (summary_chars or 0)
        print("   %d messages, %d characters replaced by %d characters of summary"
              % (n_comp or 0, original_chars, summary_chars or 0))
        print("   reclaimed: %d characters (%.1f%%)"
              % (reclaimed, 100.0 * reclaimed / original_chars if original_chars else 0))
    else:
        print("   nothing has been compressed yet in this session")

    print()
    print("3. THE RECENT TAIL IS INTACT")
    print("-" * 70)
    con = sqlite3.connect(DB)
    cur = con.cursor()
    cur.execute("""SELECT role, COUNT(*) FROM messages
                   WHERE session_id=? AND active=1 AND display_order > (
                     SELECT MAX(display_order) - 40 FROM messages
                     WHERE session_id=? AND active=1)
                   GROUP BY role""", (sid, sid))
    tail = cur.fetchall()
    con.close()
    print("   the last 40 active messages: %s" % (tail or "(none)"))
    print()
    print("=" * 70)
    return 0


if __name__ == "__main__":
    sys.exit(main())
