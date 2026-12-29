"""Rebuild the Phase 10 tables without model calls. Keep the two runs separate."""
import csv
import json
from hashlib import sha256
from math import ceil
from pathlib import Path
from statistics import mean, median

ROOT = Path(__file__).resolve().parents[2]
FOLDER = ROOT / "docs/phase10"
KEY = ROOT / "evaluation/questions.json"
RATES = dict(input=0.10, cached=0.01, output=0.50, cache_write=0.125)
SOURCE = "https://developers.openai.com/api/docs/models/gpt-6-luna"


def read(file):
    return json.loads(file.read_text(encoding="utf-8"))


def cost(rows):
    uses = [u for r in rows for u in r["usage"]]
    assert len(uses) == len(rows)
    assert all(u["model"] == "gpt-6-luna" and u["stage"] == "cypher_generation"
               and 0 <= u["cached"] <= u["input"] < 272000 for u in uses)
    t = {k: sum(u[k] for u in uses) for k in ("input", "cached", "output")}
    fixed = RATES["cached"]*t["cached"] + RATES["output"]*t["output"]
    rest = t["input"] - t["cached"]
    prices = [round((fixed + RATES[k]*rest)/1e6, 9) for k in ("input", "cache_write")]
    return dict(calls=len(uses), total=t["input"]+t["output"], **t,
                estimatedUSD=prices, perSearchUSD=[round(n/len(uses), 9) for n in prices])


def summarize():
    primary = read(FOLDER/"first-pass.json")
    retest = read(FOLDER/"retest.json")
    questions = read(KEY)
    rows, follow = primary["records"], retest["records"]
    assert len(questions) == len(rows) == 100
    missed = [r["id"] for r in rows if r["score"] != "match"]
    assert [r["id"] for r in follow] == missed == retest["conditions"]["retest"]
    for run in (primary, retest):
        assert run["conditions"]["hashes"]["evaluation/questions.json"] == sha256(KEY.read_bytes()).hexdigest()
        assert run["conditions"]["hashes"]["dataset/dataset.json"] == sha256((ROOT/"dataset/dataset.json").read_bytes()).hexdigest()
        assert all(len(r["usage"]) == 1 and "review" not in r for r in run["records"])
    answerable, early = [], []
    for case, row in zip(questions, rows):
        assert all(row[k] == case[k] for k in ("id", "question", "group"))
        if case["expected"]["kind"] in ("unsupported", "clarification_required"):
            early.append(row)
        else:
            answerable.append(row)
    def hits(rs):
        return sum(r["score"] == "match" for r in rs)
    def summary(rs):
        return dict(n=len(rs), matched=hits(rs), medianMs=median(r["ms"] for r in rs))
    groups = {g:summary([r for r in rows if r["group"] == g]) for g in dict.fromkeys(r["group"] for r in rows)}
    completed = [r for r in rows if r["status"] in ("success","empty")]
    times = sorted(r["ms"] for r in rows)
    stats = dict(model=primary["conditions"]["model"], started=primary["started"], finished=primary["finished"],
                 first=summary(rows), answerable=summary(answerable), early=summary(early),
                 generated=sum(r["generation"]["status"]=="generated" for r in rows),
                 planned=sum(r["planned"] for r in rows), executed=sum(r["executed"] for r in rows),
                 completed=summary(completed), groups=groups, missed=missed,
                 workflowMs=dict(median=median(times), mean=round(mean(times),2),p95=times[ceil(.95*len(times))-1],maximum=max(times)),
                 targeted=summary(follow), usage=dict(first=cost(rows), targeted=cost(follow), combined=cost(rows+follow)),
                 standardPerMillionUSD=RATES, pricingSource=SOURCE)
    return stats, questions, rows, follow


def main():
    stats, cases, rows, follow = summarize()
    (FOLDER/"metrics.json").write_text(json.dumps(stats, indent=2)+"\n",encoding="utf8")
    fixes = {r["id"]:r for r in follow}
    with (FOLDER/"questions.csv").open("w",encoding="utf-8-sig",newline="") as out:
        w=csv.writer(out,lineterminator="\n")
        w.writerow(["id","group","question","expected_kind","expected_rows_or_value","first_status",
                    "first_score","returned_rows_or_value","planned","executed","workflow_ms","input_tokens",
                    "cached_input_tokens","output_tokens","retest_status","retest_score","retest_ms"])
        for case,r in zip(cases,rows):
            e=case["expected"]
            if "value" in e:
                answer=r.get("answer",[None])[0]
            else:
                answer=len(r["answer"]) if "answer" in r else ""
            u=r["usage"][0]
            fix=fixes.get(r["id"],{})
            w.writerow([r["id"],r["group"],r["question"],e["kind"],e.get("value",len(e["rows"]) if "rows" in e else ""),
                        r["status"],r["score"],answer,r["planned"],r["executed"],r["ms"],u["input"],
                        u["cached"],u["output"],fix.get("status"),fix.get("score"),fix.get("ms")])
    print("First pass",stats["first"],"Targeted",stats["targeted"],"Total",stats["usage"]["combined"])


if __name__ == "__main__":
    main()
