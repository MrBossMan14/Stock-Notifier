"""Write feed/history/index.json: the ids of all weekly updates, newest first (read by the phone app)."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / "feed" / "history"
ids = []
for f in root.glob("*.json"):
    if f.name == "index.json":
        continue
    try:
        d = json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        continue
    if isinstance(d, dict) and d.get("id") and f.stem == d["id"]:
        ids.append(d["id"])
ids.sort(reverse=True)
(root / "index.json").write_text(json.dumps({"ids": ids}, indent=1) + "\n", encoding="utf-8")
print(len(ids), "updates")
