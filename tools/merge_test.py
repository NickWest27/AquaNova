#!/usr/bin/env python3
"""Logbook merge between devices (owner, 2026-11-30: after a restart the old entries came back). A restarted copy wins a tie in revision;
the other copy then adds only journal notes made after the restart.   python3 tools/merge_test.py"""
import os, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__))
out = subprocess.run(['node', os.path.join(here, 'js', 'merge_check.mjs')], capture_output=True, text=True).stdout.splitlines()
want = ['tie, restarted copy vs old: M.LOG-0001 | M.LOG-0001', 'a note made after the restart is kept: M.LOG-0001,J2', 'same game, both sides kept: M.LOG-0001,LOG-0001,LOG-0002,LOG-0003,J1']
fails = [w for w in want if w not in out]
for w in want: print(('FAIL ' if w in fails else 'ok   ') + w)
print("\nAll checks passed." if not fails else f"\n{len(fails)} failure(s)"); sys.exit(1 if fails else 0)
