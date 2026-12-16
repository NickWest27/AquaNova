#!/usr/bin/env python3
"""Copy the story missions listed in data/missions/index.json, word for word and in that order, into a logbook's `missions` (default: data/logbooks/SeaTrials.json),
and set its campaignId.  python3 tools/embed_missions.py [logbook.json] [campaign-id]   (docs/LOGBOOK_CAMPAIGNS.md, step 4)"""
import json, os, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(R, "data", "logbooks", "SeaTrials.json")
cid = sys.argv[2] if len(sys.argv) > 2 else "sea-trials"
idx = json.load(open(os.path.join(R, "data", "missions", "index.json")))["missions"]
lb = json.load(open(path))
lb["campaignId"] = cid
lb["missions"] = [json.load(open(os.path.join(R, "data", "missions", f))) for f in idx]
json.dump(lb, open(path, "w"), indent=2, ensure_ascii=False); open(path, "a").write("\n")
print(f"{len(lb['missions'])} missions embedded in {os.path.relpath(path, R)} (campaignId {cid})")
