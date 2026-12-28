"""Build reproducible summaries from completed, paired GraphQuery records."""
import json
from collections import Counter
from hashlib import sha256
from math import ceil
from statistics import mean, median
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / "docs/phase6"
KEY = ROOT / "evaluation/questions.json"


def verify(run):
    conditions = run["conditions"]
    assert run.get("finished") and conditions["sources"]["evaluation/questions.json"] == sha256(KEY.read_bytes()).hexdigest()
    assert conditions["sources"]["dataset/dataset.json"] == sha256((ROOT/"dataset/dataset.json").read_bytes()).hexdigest()
    questions = {q["id"]: q for q in json.loads(KEY.read_text(encoding="utf8"))}
    assert [r["id"] for r in run["records"]] == conditions["ids"]
    assert len(conditions["ids"]) == len(set(conditions["ids"]))
    for r in run["records"]:
        q = questions[r["id"]]
        assert q["question"] == r["question"] and q["group"] == r["group"]
        if "candidate" not in r:
            assert r["base"] == r["reviewed"]
        if "answer" in r["reviewed"]:
            assert r["review"]["verdict"] == "approved" and not r["review"]["issues"]
            assert r["base"]["answer"] == r["reviewed"]["answer"]
        for arm in ["base", "reviewed"]:
            result, expected = r[arm], q["expected"]
            if result["score"] != "match":
                continue
            if "rows" in expected:
                assert result["answer"] == [row["id"] for row in expected["rows"]]
            elif "value" in expected:
                assert abs(result["answer"][0] - expected["value"]) < (0.005 if expected["kind"] == "average" else 1e-9)
            else:
                assert result["status"] == expected["kind"] and "answer" not in result


def times(numbers):
    return (dict(median=median(numbers), mean=round(mean(numbers), 1),
                 p95=sorted(numbers)[ceil(0.95*len(numbers))-1]) if numbers else None)


def stats(run):
    verify(run)
    rows = run["records"]
    reviewed = [r for r in rows if r.get("review")]
    stops = [r for r in reviewed if r["review"]["verdict"] != "approved"]
    usage = [u for r in rows for u in r["usage"]]
    def matches(items, arm):
        return sum(r[arm]["score"] == "match" for r in items)
    def totals(items):
        return dict(calls=len(items), input=sum(u["input"] for u in items),
                    output=sum(u["output"] for u in items), cached=sum(u["cached"] for u in items),
                    total=sum(u["input"]+u["output"] for u in items))
    result = dict(n=len(rows), generated=sum(r["generation"]["status"] == "generated" for r in rows if r.get("generation")),
                  candidates=sum("candidate" in r for r in rows), verdicts=len(reviewed),
                  rightReviewed=matches(reviewed,"base"), wrongReviewed=len(reviewed)-matches(reviewed,"base"),
                  caught=len(stops)-matches(stops,"base"), falseStops=matches(stops,"base"),
                  models=sorted(set(u["model"] for u in usage)), reviewMs=times([r["reviewMs"] for r in reviewed]),
                  tokens=totals(usage), reviewTokens=totals([u for u in usage if u["stage"]=="cypher_review"]),
                  interruptions=totals([u for r in run["interruptions"] for u in r["usage"]]))
    for arm in ("base","reviewed"):
        answers = [r for r in rows if "answer" in r[arm]]
        result[arm] = dict(correct=matches(rows,arm), executed=len(answers), wrongAnswers=len(answers)-matches(answers,arm),
                           ms=times([r[arm]["ms"] for r in rows]), status=dict(Counter(r[arm]["status"] for r in rows)))
    result["groups"] = {}
    for name in dict.fromkeys(r["group"] for r in rows):
        group=[r for r in rows if r["group"]==name]
        result["groups"][name]=dict(n=len(group),base=matches(group,"base"),reviewed=matches(group,"reviewed"))
    return result


if __name__ == "__main__":
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument("run", type=Path)
    args=parser.parse_args()
    print(json.dumps(stats(json.loads(args.run.read_text(encoding="utf8"))), indent=2))
