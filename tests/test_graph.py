"""Offline tests for Phase 3. No database, drivers, credentials or account needed."""

import sys
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from graph_catalog import graph, named_queries, statements, TARGETS
from import_neo4j import import_graph
from validate_neo4j import CHECKS, connection_settings, verify_graph


class GraphTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.nodes, cls.edges = graph()

    def test_mapping(self):
        self.assertEqual(sum(map(len, self.nodes.values())), 11329)
        self.assertEqual(sum(map(len, self.edges.values())), 17338)
        for kind, pairs in self.edges.items():
            self.assertEqual(len(pairs), len(set(pairs)))
            for pid, target in pairs:
                self.assertIn(pid, self.nodes["Product"])
                self.assertIn(target, self.nodes[TARGETS[kind]])
        self.assertNotIn("rating", self.nodes["Product"]["P0006"])
        self.assertNotIn("productId", self.nodes["Review"]["R00001"])
        self.assertEqual(self.nodes["Product"]["P0001"]["ramGB"], 8)
        self.assertEqual(self.nodes["Product"]["P0001"]["storageGB"], 256)
        self.assertNotIn("capacityL", self.nodes["Product"]["P0001"])

    def test_schema_and_query_files(self):
        self.assertEqual(len(statements("constraints.cypher")), 6)
        self.assertEqual(len(statements("indexes.cypher")), 10)
        self.assertEqual(len(named_queries("sample_queries.cypher")), 19)
        self.assertIn("'UNIQUENESS'", CHECKS["constraints"])
        self.assertIn("'NODE_PROPERTY_UNIQUENESS'", CHECKS["constraints"])
        for filename in ("constraints.cypher", "indexes.cypher"):
            for statement in statements(filename):
                self.assertIn("IF NOT EXISTS", statement)

    def test_reader_and_writer_are_separate(self):
        settings = dict(NEO4J_URI="bolt://127.0.0.1:7687", NEO4J_DATABASE="test",
                        NEO4J_USERNAME="reader", NEO4J_PASSWORD="test-only")
        self.assertEqual(connection_settings(settings, False)[2], "reader")
        with self.assertRaisesRegex(ValueError, "NEO4J_IMPORT_USERNAME"):
            connection_settings(settings, True)
        settings.update(NEO4J_IMPORT_USERNAME="reader", NEO4J_IMPORT_PASSWORD="test-only")
        with self.assertRaisesRegex(ValueError, "separate"):
            connection_settings(settings, True)
        settings.update(NEO4J_IMPORT_USERNAME="writer")
        self.assertEqual(connection_settings(settings, True)[2], "writer")
        for uri in ["neo4j://db.example.org", "neo4j+s://user:secret@db.example.org"]:
            with self.assertRaises(ValueError):
                connection_settings(dict(settings, NEO4J_URI=uri), False)

    def test_import_refuses_unrelated_records_before_ddl(self):
        session = Mock()
        tx = session.begin_transaction.return_value = unittest.mock.MagicMock()
        tx.__enter__.return_value.run.return_value.single.return_value = {"nodes": 1}
        with self.assertRaisesRegex(ValueError, "Unexpected database size"):
            import_graph(session, self.nodes, self.edges, 500)
        session.run.assert_not_called()

    def test_corruption(self):
        nodes = {"Product": {"P1": {"id": "P1", "price": 10}}, "Category": {"C1": {"id": "C1"}}}
        edges = {"IN_CATEGORY": [("P1", "C1")]}
        actual = [{"labels": [label], "props": dict(row)}
                  for label, rows in nodes.items() for row in rows.values()]
        edge = {"source": "P1", "kind": "IN_CATEGORY", "target": "C1", "props": {}}
        for variant, links in [
            (actual, []), (actual, [edge, edge]), (actual, [dict(edge, target="P2")]),
            (actual, [dict(edge, source="C1", target="P1")]), (actual + actual, [edge]),
            ([dict(actual[0], props={"id": "P1", "price": 10.0}), actual[1]], [edge]),
        ]:
            tx = Mock()
            tx.run.side_effect = {CHECKS["nodes"]: variant, CHECKS["edges"]: links}.__getitem__
            with self.assertRaises(ValueError):
                verify_graph(tx, nodes, edges)


if __name__ == "__main__":
    unittest.main()
