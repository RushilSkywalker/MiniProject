"""Check the Phase 7 answer key and saved evidence without a model or server."""
import hashlib
import json
import sys
import unittest
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.phase7.references import build, KEY, ROOT


class TestPhase7(unittest.TestCase):
    def test_independent_answers(self):
        self.assertEqual(build(), json.loads(KEY.read_text(encoding="utf8")))

    def test_first_run(self):
        evidence = json.loads((ROOT / "docs/phase7-results.json").read_text(encoding="utf8"))
        self.assertEqual(hashlib.sha256(KEY.read_bytes()).hexdigest(), evidence["key"])
        records = evidence["records"]
        self.assertEqual(len(records), 20)
        self.assertEqual(Counter(r["status"] for r in records), {
            "success": 17, "empty": 1, "clarification_required": 1, "unsupported": 1})
        for row, case in zip(records, json.loads(KEY.read_text(encoding="utf8"))):
            with self.subTest(question=case["id"]):
                self.assertEqual(row["id"], case["id"])
                self.assertEqual(row["question"], case["question"])
                self.assertEqual(row["http"], 200)
                self.assertEqual(row["score"], "match")
                expected = case["expected"]
                if "rows" in expected:
                    self.assertEqual(row["answer"], [r["id"] for r in expected["rows"]])
                elif "value" in expected:
                    self.assertAlmostEqual(row["answer"][0], expected["value"], delta=0.005)
                else:
                    self.assertEqual(row["status"], expected["kind"])
                    self.assertNotIn("candidate", row)
                    self.assertNotIn("review", row)
                    self.assertEqual(len(row["usage"]), 1)
                    continue
                self.assertEqual(row["review"]["verdict"], "approved")
                self.assertEqual(row["review"]["issues"], [])
                self.assertEqual([x["stage"] for x in row["usage"]],
                                 ["cypher_generation", "cypher_review"])


if __name__ == "__main__":
    unittest.main()
