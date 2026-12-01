"""Summarize the raw startup and route samples emitted by measure-preview.cjs."""
import argparse
import json
from pathlib import Path
from statistics import median


def summarize(folder):
    marks = json.loads((folder / "marks.json").read_text(encoding="utf-8"))
    samples = [json.loads(line) for line in (folder / "samples.jsonl").read_text(encoding="utf-8").splitlines()]
    appeared = next(sample["ms"] for sample in samples if sample["visible"])
    peak = max((sample for sample in samples if sample["ms"] <= appeared + 5000), key=lambda sample: sample["rss"])

    def window(end, start):
        group = [sample for sample in samples if start <= sample["ms"] <= end]
        if not group:
            raise ValueError(f"No samples from {start} to {end}")
        roles = set().union(*(sample["roles"] for sample in group))
        return {"total": round(median(sample["rss"] for sample in group), 2),
                **{role: round(median(sample["roles"].get(role, 0) for sample in group), 2) for role in sorted(roles)}}

    return {
        "visible_s": round((appeared - marks["started"]) / 1000, 3),
        "usable_s": round((marks["usable"] - marks["started"]) / 1000, 3),
        "peak_5s_mib": peak["rss"],
        "stable": window(appeared + 5000, appeared + 3000),
        **{name: window(marks[name], marks[name] - 2000)
           for name in ("overview", "data", "analysis", "returnOverview", "idle5", "idle10") if name in marks},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folders", nargs="+", type=Path)
    args = parser.parse_args()
    print(json.dumps({folder.name: summarize(folder) for folder in args.folders}, indent=2))
