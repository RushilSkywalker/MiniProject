"""Regenerate the frozen Phase 6 charts and per-question table without any network calls."""
import csv
import json
from html import escape
from pathlib import Path
from metrics import KEY, TARGET, stats

NAVY, TEAL, AMBER, GRAY = "#25466b", "#087565", "#b04c21", "#607080"


def figure(name, title, subtitle, rows, scale, note):
    # Every bar uses an origin of zero. Keep labels outside the filled area.
    h = 134 + len(rows)*40
    def label(x, y, text, size=16, color=NAVY, weight=500, align="start"):
        return (f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" '
                f'fill="{color}" text-anchor="{align}">{escape(text)}</text>')
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 {h}" role="img" aria-labelledby="t d">',
             f'<title id="t">{escape(title)}</title><desc id="d">{escape(subtitle+" "+note)}</desc>',
             f'<rect width="720" height="{h}" fill="#f6f9fb" rx="12"/>',
             '<g font-family="Arial, sans-serif">',
             label(24, 34, title, 22, "#112a41", 700), label(24, 59, subtitle, 16, GRAY)]
    for i, (text, value, printed, color) in enumerate(rows):
        y = 84+i*40
        parts.append(label(24,y+15,text))
        parts.append(f'<rect x="226" y="{y}" width="360" height="18" rx="4" fill="#e2eaf1"/>')
        assert 0 <= value <= scale
        parts.append(f'<rect x="226" y="{y}" width="{360*value/scale:.2f}" height="18" rx="4" fill="{color}"/>')
        parts.append(label(694,y+15,printed,17,color,700,"end"))
    parts.extend([label(24,h-19,note,15,GRAY),"</g></svg>"])
    (TARGET / f"{name}.svg").write_text("\n".join(parts)+"\n", encoding="utf8")


def main():
    runs = {name:json.loads((TARGET/f"{name}.json").read_text(encoding="utf8"))
            for name in ("original","retest","followup","drive")}
    summaries = {k:stats(r) for k,r in runs.items()}
    (TARGET/"metrics.json").write_text(json.dumps(summaries,indent=2)+"\n",encoding="utf8")
    s = summaries["original"]
    a, b = s["base"], s["reviewed"]
    assert (s["n"], a["correct"], b["correct"], s["caught"], s["wrongReviewed"], s["falseStops"]) == (100,85,85,1,8,0)
    figure("accuracy", "Correct outcomes", "All 100 questions, including clarification and unsupported requests",
           [(label, data["correct"], str(data["correct"])+" / 100", color)
            for label,data,color in [("Without review",a,NAVY),("With review",b,TEAL)]], 100,
           "Each version returned 78 correct database answers and made 7 correct early stops.")
    figure("latency","Response time", "Median and 95th percentile for the same 100 questions, in seconds",
           [(label, data["ms"][key], f'{data["ms"][key]/1000:.2f} s', color)
            for key,stat in [("median","Median"),("p95","95th")]
            for label,data,color in [(stat+" without review",a,NAVY),(stat+" with review",b,TEAL)]],7000,
           "The reviewer itself took a median of 1.53 seconds across 86 calls. The scale runs from 0 to 7 s.")
    figure("errors","Where the 15 misses occurred", "Count of missed questions in each group with at least one error",
           [(name, n["n"]-n["reviewed"],str(n["n"]-n["reviewed"])+" of "+str(n["n"]),AMBER)
            for key,name in [("Combined","Combined filters"),("Unsupported","Unsupported"),("Basic","Basic searches"),
                             ("Price","Prices and discounts"),("Ambiguous","Ambiguous")] for n in [s["groups"][key]]], 10,
           "Bars show counts on a 0 to 10 scale. Reviews, comparisons, rankings and aggregates had no misses.")
    figure("review","Reviewer decisions","Share of each type of candidate that the reviewer stopped",
           [("Wrong answers caught",s["caught"]/s["wrongReviewed"],"1 of 8",TEAL),
            ("Correct answers blocked",s["falseStops"]/s["rightReviewed"],"0 of 78",AMBER)],1,
           "The reviewer approved the other 85 candidates, including 7 wrong answers.")
    key={q["id"]:q["expected"] for q in json.loads(KEY.read_text(encoding="utf8"))}
    checks={n:{r["id"]:r["reviewed"]["score"] for r in run["records"]} for n,run in runs.items() if n!="original"}
    with (TARGET/"questions.csv").open("w",encoding="utf-8-sig",newline="") as file:
        writer=csv.writer(file)
        writer.writerow(["ID","Group","Question","Expected outcome","Expected count or value","Without review",
                         "With review","Reviewer","Without review (ms)","With review (ms)","Input tokens",
                         "Output tokens","Retest 1","Retest 2","Retest 3"])
        for r in runs["original"]["records"]:
            i=r["id"]
            ex=key[i]
            writer.writerow([i,r["group"],r["question"],ex["kind"],ex.get("value",len(ex.get("rows",[])) if "rows" in ex else ""),
                             r["base"]["score"],r["reviewed"]["score"],r.get("review",{}).get("verdict","Skipped"),
                             r["base"]["ms"],r["reviewed"]["ms"],sum(u["input"] for u in r["usage"]),
                             sum(u["output"] for u in r["usage"]),*[d.get(i,"") for d in checks.values()]])


if __name__=="__main__":
    main()
