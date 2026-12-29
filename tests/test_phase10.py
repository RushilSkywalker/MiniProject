import csv
import unittest
from scripts.phase10.metrics import FOLDER, summarize, read, KEY


class Phase10Evidence(unittest.TestCase):
    def test_first_run_separate_from_targeted_run(self):
        metrics, questions, rows, targeted = summarize()
        self.assertEqual(metrics, read(FOLDER/"metrics.json"))
        self.assertEqual(metrics["missed"], ["E010", "E047"])
        self.assertEqual(metrics["first"]["matched"], 98)
        self.assertEqual(metrics["targeted"]["matched"], 2)
        self.assertEqual(metrics["usage"]["combined"]["calls"], 102)
        for row in rows + targeted:
            self.assertEqual(row["planned"], row["executed"])
            self.assertEqual(row["executed"], row["status"] in ("success", "empty"))
            self.assertEqual(row["usage"][0]["stage"], "cypher_generation")
        self.assertEqual(sum(r["executed"] for r in rows), 89)
        self.assertEqual(sum(x["n"] for x in metrics["groups"].values()),100)

    def test_independent_check_of_ids_scalar_values_and_decisions(self):
        _, cases, rows, targeted = summarize()
        for case, row in zip(cases, rows):
            if row["score"] == "match":
                self.check_result(case["expected"], row)
        for row in targeted:
            case = next(q for q in cases if q["id"]==row["id"])
            self.assertEqual(case["question"],row["question"])
            self.check_result(case["expected"],row)

    def check_result(self, ref, row):
        if "rows" in ref:
            self.assertEqual([item["id"] for item in ref["rows"]], row["answer"])
        elif "value" in ref:
            self.assertEqual(len(row["answer"]),1)
            self.assertAlmostEqual(ref["value"],row["answer"][0],delta=.005 if ref["kind"]=="average" else 0)
        else:
            self.assertEqual(ref["kind"], row["status"])
            self.assertFalse(row["executed"])

    def test_csv_counts_and_cached_input(self):
        with (FOLDER/"questions.csv").open(encoding="utf-8-sig") as f:
            rows=list(csv.DictReader(f))
        self.assertEqual([x["id"] for x in rows],[x["id"] for x in read(KEY)])
        self.assertEqual([x["id"] for x in rows if x["retest_score"]],["E010","E047"])
        t=read(FOLDER/"metrics.json")["usage"]["first"]
        self.assertEqual(t["total"],sum(int(r["input_tokens"])+int(r["output_tokens"]) for r in rows))
        self.assertEqual(t["cached"],sum(int(r["cached_input_tokens"]) for r in rows))
        self.assertLess(t["estimatedUSD"][0],t["estimatedUSD"][1])
