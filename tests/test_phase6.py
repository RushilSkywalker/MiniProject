"""No network, API key or running database required."""
import json
import re
import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from collections import Counter
from scripts.phase6.metrics import stats, TARGET
from scripts.phase6.references import ROOT, KEY, GROUPS, build


def load(name):
    return json.loads((TARGET / f"{name}.json").read_text(encoding="utf8"))


class TestPhase6(unittest.TestCase):
    def test_key(self):
        cases = build()
        self.assertEqual(cases, json.loads(KEY.read_text(encoding="utf8")))
        self.assertEqual(Counter(c["group"] for c in cases), GROUPS)
        old = (ROOT / "database/sample_queries.cypher").read_text(encoding="utf8")
        old_questions = re.findall(r"^// Q\d+ (.+)$", old, re.M)
        old_questions += [c["question"] for c in json.loads(
            (ROOT/"docs/phase5-results.json").read_text(encoding="utf8"))["run"]]
        self.assertTrue(set(c["question"] for c in cases).isdisjoint(old_questions))

    def test_price_boundary(self):
        data = json.loads(KEY.read_text(encoding="utf8"))
        cheaper, inclusive = [{r["id"] for r in c["expected"]["rows"]} for c in data[10:12]]
        self.assertEqual(inclusive - cheaper, {"P0215"})
        self.assertFalse(cheaper - inclusive)

    def test_original_results(self):
        run = load("original")
        summary = stats(run)
        self.assertEqual(summary["n"], 100)
        self.assertEqual(summary["base"]["correct"], 85)
        self.assertEqual(summary["reviewed"]["correct"], 85)
        self.assertEqual(summary["caught"], 1)
        self.assertEqual(summary["falseStops"], 0)
        self.assertEqual(summary["tokens"]["calls"], 186)
        self.assertEqual(summary["tokens"]["total"], 426779)
        self.assertEqual(summary["wrongReviewed"], 8)
        self.assertEqual(summary["reviewed"]["wrongAnswers"], 7)
        self.assertEqual(summary["reviewed"]["ms"]["median"], 4703.5)

    def test_retests_are_separate(self):
        original = load("original")
        misses = {r["id"] for r in original["records"] if r["reviewed"]["score"] != "match"}
        for name in ["retest", "followup", "drive"]:
            run = load(name)
            stats(run)
            self.assertTrue(misses.issubset(run["conditions"]["ids"]))
            misses = {r["id"] for r in run["records"] if r["reviewed"]["score"] != "match"}
        self.assertFalse(misses)
