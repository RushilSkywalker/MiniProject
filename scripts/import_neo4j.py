"""Load one checked Phase 2 snapshot into a dedicated Neo4j database."""

import argparse
import csv
from pathlib import Path

from graph_catalog import TABLES, TARGETS, offline_check, statements
from validate_dataset import require
from validate_neo4j import CHECKS, session_for, verify_graph, verify_schema, verify_searches


def create_schema(session):
    from neo4j import Query
    for filename in ("constraints.cypher", "indexes.cypher"):
        for ddl in statements(filename):
            session.run(Query(ddl, timeout=60)).consume()
    session.run(Query("CALL db.awaitIndexes(90)", timeout=100)).consume()
    verify_schema(session)


def write_batches(tx, statement, rows, batch_size):
    created = 0
    for start in range(0, len(rows), batch_size):
        batch = rows[start:start + batch_size]
        result = tx.run(statement, rows=batch)
        require(result.single(strict=True)["processed"] == len(batch), "Missing or ambiguous endpoints")
        counters = result.consume().counters
        created += counters.nodes_created + counters.relationships_created
    return created


def load_snapshot(tx, nodes, edges, batch_size):
    # Labels, types and property names come only from fixed module constants.
    # The complete values and endpoints travel as parameters.
    created_nodes = created_edges = 0
    for label in TABLES:
        query = (f"UNWIND $rows AS row MERGE (n:{label} {{id: row.id}}) "
                 "ON CREATE SET n += row RETURN count(n) AS processed")
        created_nodes += write_batches(tx, query, list(nodes[label].values()), batch_size)
    for kind, label in TARGETS.items():
        query = (f"UNWIND $rows AS row MATCH (p:Product {{id: row.source}}) "
                 f"MATCH (n:{label} {{id: row.target}}) MERGE (p)-[r:{kind}]->(n) "
                 "RETURN count(r) AS processed")
        rows = [{"source": source, "target": target} for source, target in edges[kind]]
        created_edges += write_batches(tx, query, rows, batch_size)
    return created_nodes, created_edges


def import_graph(session, nodes, edges, batch_size):
    # Never change a nonempty database unless it is exactly this catalog.
    with session.begin_transaction(timeout=60) as tx:
        existing = tx.run(CHECKS["inventory"]).single(strict=True)["nodes"]
        if existing:
            require(existing == sum(map(len, nodes.values())),
                    "Unexpected database size. Use an empty, dedicated database.")
            verify_graph(tx, nodes, edges)
        tx.commit()
    create_schema(session)
    # Schema operations commit separately. All data batches and assertions
    # share one transaction so an interrupted load leaves no partial catalog.
    with session.begin_transaction(timeout=180) as tx:
        if existing:
            created = (0, 0)
        else:
            require(tx.run(CHECKS["inventory"]).single(strict=True)["nodes"] == 0,
                    "The target changed during setup")
            created = load_snapshot(tx, nodes, edges, batch_size)
        verify_graph(tx, nodes, edges)
        verify_searches(tx, nodes)
        tx.commit()
    print(f"Committed. Created {created[0]:,} nodes and {created[1]:,} relationships.")
    return created


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env-file", type=Path, help="Importer settings, e.g. .env.import. Otherwise use exported variables.")
    parser.add_argument("--batch-size", type=int, default=500)
    parser.add_argument("--apply", action="store_true", help="Connect and load. Default is offline verification.")
    args = parser.parse_args()
    if not 1 <= args.batch_size <= 2000:
        parser.error("Use a batch size between 1 and 2000")
    try:
        nodes, edges = offline_check()
        if not args.apply:
            print("Dry run only. Use --apply with the dedicated import account to load the snapshot.")
            return
        with session_for(args.env_file, importing=True) as session:
            import_graph(session, nodes, edges, args.batch_size)
    except (ValueError, OSError, csv.Error) as error:
        parser.exit(1, f"Import stopped: {error}\n")


if __name__ == "__main__":
    main()
