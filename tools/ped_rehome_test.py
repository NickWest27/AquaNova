#!/usr/bin/env python3
"""The iPhone PED keeps what was written on the phone when the active logbook changes (ped/rehome.js): the old logbook's notes and tasks are sent to it first, or kept for when it is active again; nothing is dropped.
Runs the helper in Node (no phone needed).   python3 tools/ped_rehome_test.py"""
import os, subprocess, sys, json
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = r"""
import { rehome, sent } from './ped/rehome.js';
const out = {};
let s = { id: 'LB-A', name: 'Ann', journals: [{ id: 'j1' }], tasks: [{ id: 't1' }], status: { x: 1 }, syncedAt: 'x', others: {} };
let r = rehome(s, 'LB-B');
out.pending = r.pending; out.newId = r.store.id; out.newEmpty = r.store.journals.length === 0 && r.store.tasks.length === 0 && r.store.name === '';
out.kept = JSON.parse(JSON.stringify(r.store.others));
const afterSend = sent(r.store, 'LB-A'); out.keptAfterSend = Object.keys(afterSend.others);
let back = rehome({ ...r.store, journals: [{ id: 'j2' }], tasks: [] }, 'LB-A');
out.backJournals = back.store.journals.map((j) => j.id); out.backName = back.store.name; out.pendingB = back.pending && back.pending.id; out.othersAfterBack = Object.keys(back.store.others);
const none = rehome({ id: 'LB-A', name: '', journals: [], tasks: [], others: {} }, 'LB-B'); out.noPending = none.pending === null;
const first = rehome({ id: null, name: '', journals: [], tasks: [], others: {} }, 'LB-A'); out.firstId = first.store.id; out.firstPending = first.pending === null;
console.log(JSON.stringify(out));
"""
fails = []
def check(n, ok, x=""):
    print(("ok   " if ok else "FAIL ") + n + ("" if ok else f"  {x}"))
    if not ok: fails.append(n)
r = subprocess.run(["node", "--input-type=module", "-e", JS], cwd=ROOT, capture_output=True, text=True)
if r.returncode: print(r.stderr); sys.exit(1)
o = json.loads(r.stdout.strip().splitlines()[-1])
check("switching logbook: the old logbook's notes and tasks are queued to be sent to the OLD id first", o["pending"] == {"id": "LB-A", "entries": [{"id": "j1"}], "pedTasks": [{"id": "t1"}]}, o)
check("the new logbook starts with an empty store", o["newId"] == "LB-B" and o["newEmpty"], o)
check("until the send succeeds the old notes are kept (offline: nothing is lost)", "LB-A" in o["kept"] and o["kept"]["LB-A"]["journals"] == [{"id": "j1"}], o)
check("after a successful send the old copy is dropped", o["keptAfterSend"] == [], o)
check("switching back brings the kept notes back (with what was added since goes to the other id)", o["backJournals"] == ["j1"] and o["backName"] == "Ann" and o["pendingB"] == "LB-B", o)
check("an empty store sends nothing", o["noPending"] and o["firstPending"] and o["firstId"] == "LB-A", o)
print("FAILED: " + ", ".join(fails) if fails else "All checks passed."); sys.exit(1 if fails else 0)
