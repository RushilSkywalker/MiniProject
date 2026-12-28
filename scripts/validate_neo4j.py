"""Verify the default GraphQuery snapshot and run the reference searches."""

import argparse
from contextlib import contextmanager
import csv
import os
from pathlib import Path
from urllib.parse import urlsplit

from graph_catalog import TABLES, named_queries, offline_check, search_cases
from validate_dataset import require

CHECKS = named_queries("validation_queries.cypher")
INDEXES = {
    ("Product", (key,)) for key in ("name", "price", "rating", "reviewCount", "discountPercent")
} | {
    ("Category", ("name",)), ("Brand", ("name",)), ("Feature", ("name",)),
    ("Feature", ("key", "numberValue")), ("Feature", ("key", "textValue")),
}


def connection_settings(env, importing):
    prefix = "NEO4J_IMPORT_" if importing else "NEO4J_"
    keys = ("NEO4J_URI", "NEO4J_DATABASE", prefix + "USERNAME", prefix + "PASSWORD")
    for key in keys:
        require((env.get(key) or "").strip(), f"Missing {key}")
    uri, database, username, password = (env[k] for k in keys)
    parsed = urlsplit(uri)
    local = parsed.hostname in ("127.0.0.1", "localhost", "::1")
    require(parsed.hostname and parsed.username is None and parsed.password is None
            and (parsed.scheme in ("neo4j+s", "bolt+s") or (local and parsed.scheme in ("bolt", "neo4j"))),
            "Use a database URI without credentials and verified TLS outside localhost")
    require(database.lower() != "system", "Select a dedicated catalog database")
    if env.get("NEO4J_IMPORT_USERNAME") and env.get("NEO4J_USERNAME"):
        require(env["NEO4J_IMPORT_USERNAME"] != env["NEO4J_USERNAME"],
                "Choose separate import and search users")
    return uri, database, username, password


@contextmanager
def session_for(path, *, importing=False, audit=False):
    """Select separate import credentials for load or audit. Only a load needs write routing."""
    require(not (importing and audit), "Choose either import or audit")
    try:
        from dotenv import dotenv_values
        from neo4j import GraphDatabase, READ_ACCESS, WRITE_ACCESS
        from neo4j.exceptions import DriverError, Neo4jError
    except ImportError:
        raise ValueError("Install database/requirements.txt in the Python environment first") from None
    # An explicit file selects one complete target. Never combine it with another
    # environment's URI or password. With no file, use exported variables only.
    if path:
        require(path.is_file(), f"Missing settings file {path}")
        env = dotenv_values(path, interpolate=False)
    else:
        env = os.environ
    uri, database, username, password = connection_settings(env, importing or audit)
    try:
        with GraphDatabase.driver(uri, auth=(username, password), connection_timeout=10,
                                  connection_acquisition_timeout=10, max_transaction_retry_time=0,
                                  notifications_min_severity="WARNING") as driver:
            with driver.session(database=database, default_access_mode=(
                    WRITE_ACCESS if importing else READ_ACCESS)) as session:
                yield session
    except (DriverError, Neo4jError, OSError) as error:
        # Never echo connection settings or the failed batch.
        code = getattr(error, "code", None) or type(error).__name__
        raise ValueError(f"Neo4j operation failed ({code}). Check the target, privileges and server log.") from None


def verify_schema(session):
    from neo4j import Query
    for check, required in [("constraints", {(label, ("id",)) for label in TABLES}),
                            ("indexes", INDEXES)]:
        rows = session.run(Query(CHECKS[check], timeout=15))
        found = {(row["labelsOrTypes"][0], tuple(row["properties"])) for row in rows
                 if check == "constraints" or row["state"] == "ONLINE"}
        require(required <= found, f"Missing or offline {check}: {sorted(required - found)}")
    print(f"Verified {len(TABLES)} ID constraints and {len(INDEXES)} online search indexes.")


def check_reader(session):
    """Check the effective database access mode or a narrowly assigned built-in reader role."""
    from neo4j import Query
    name = session.run(Query("CALL db.info() YIELD name RETURN name", timeout=10)).single(strict=True)["name"]
    result = session.run(Query("SHOW DATABASES YIELD name, access WHERE name = $db RETURN access",
                               timeout=10), db=name).single(strict=True)
    if result["access"] == "read-only":
        print("The selected database reports read-only access.")
        return
    roles = session.run(Query("SHOW CURRENT USER YIELD roles RETURN roles", timeout=10)).single(strict=True)
    assigned = set(roles["roles"] or [])
    require("reader" in assigned and assigned <= {"reader", "PUBLIC"},
            "Could not confirm a read-only database or a reader-only role assignment. "
            "Have the database administrator check effective privileges before enabling live search.")
    privileges = session.run(Query(
        "SHOW USER PRIVILEGES YIELD action, access WHERE access = 'GRANTED' RETURN DISTINCT action",
        timeout=10))
    actions = {row["action"] for row in privileges}
    require(result["access"] == "read-write" and {"access", "match"} <= actions <=
            {"access", "match", "traverse", "read", "show_index", "show_constraint", "execute", "load"},
            "Unexpected reader privileges. Verify database access before enabling live search.")
    print("Reader role and permitted actions confirmed.")


def verify_graph(tx, nodes, edges):
    """Match every stored value and directed endpoint, including duplicates."""
    remaining = {(label, key) for label, items in nodes.items() for key in items}
    for row in tx.run(CHECKS["nodes"]):
        labels, props = row["labels"], row["props"]
        require(len(labels) == 1, "Unexpected unlabeled or multi-label node")
        key = (labels[0], props.get("id"))
        require(key in remaining, "Unexpected, duplicate or unidentified node")
        remaining.remove(key)
        expected = nodes[key[0]][key[1]]
        require(props == expected and all(type(props[k]) is type(v) for k, v in expected.items()),
                f"Property mismatch on {key[0]} {key[1]}")
    require(not remaining, f"Missing {len(remaining)} nodes")
    # The six tables use disjoint ID prefixes, which were checked before connecting.
    remaining = {(source, kind, target) for kind, pairs in edges.items() for source, target in pairs}
    for row in tx.run(CHECKS["edges"]):
        key = (row["source"], row["kind"], row["target"])
        require(not row["props"] and key in remaining, "Unexpected, duplicate or reversed relationship")
        remaining.remove(key)
    require(not remaining, f"Missing {len(remaining)} relationships")
    require(tx.run(CHECKS["aggregates"]).single() is None, "Review count or rating mismatch")
    print("Verified every node, property type, directed link and review aggregate.")


def verify_searches(tx, nodes):
    for key, query, parameters, expected in search_cases():
        plan = tx.run("EXPLAIN " + query, parameters).consume()
        require(plan.query_type == "r", f"{key}: expected a read-only plan")
        rows = tx.run(query, parameters).data()
        require(len(rows) <= parameters["limit"] <= 100, f"{key}: row limit exceeded")
        if isinstance(expected, list):
            require([row["id"] for row in rows] == expected, f"{key}: wrong IDs or ordering")
            for row in rows:
                if key == "Q08":
                    r = nodes["Review"][row["id"]]
                    values = dict(id=r["id"], title=r["title"], feedback=r["text"],
                                  stars=r["rating"], verified=r["verifiedPurchase"])
                else:
                    p = nodes["Product"][row["id"]]
                    values = dict(id=p["id"], product=p["name"], priceINR=p["price"])
                    if key == "Q18":
                        values.update(ramGB=p["ramGB"], storageGB=p["storageGB"])
                    else:
                        values["stars"] = p.get("rating")
                        if key != "Q10":
                            values["inStock"] = p["inStock"]
                require(row == values, f"{key}: incorrect result columns or values")
        elif key == "Q15":
            require(len(rows) == 1 and round(rows[0]["averageINR"], 2) == expected, "Q15: wrong average")
        else:
            require(rows == [{"total": expected}], f"{key}: incorrect count")
    print("Verified 19 reference queries including all 18 Phase 2 cases and the inclusive price variant.")


def validate_database(session, nodes, edges):
    verify_schema(session)
    with session.begin_transaction(timeout=120) as tx:
        verify_graph(tx, nodes, edges)
        verify_searches(tx, nodes)
        tx.commit()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env-file", type=Path, help="Reader settings, e.g. .env. Otherwise use exported variables.")
    parser.add_argument("--offline", action="store_true", help="Check local inputs only")
    parser.add_argument("--audit-import", action="store_true",
                        help="Verify the snapshot with import credentials using read transactions only")
    parser.add_argument("--check-reader", action="store_true", help="Also inspect database access or user roles")
    args = parser.parse_args()
    if args.offline and args.check_reader:
        parser.error("--check-reader needs a database connection")
    if args.audit_import and (args.offline or args.check_reader):
        parser.error("--audit-import checks data only. Verify web access separately.")
    try:
        nodes, edges = offline_check()
        if not args.offline:
            with session_for(args.env_file, audit=args.audit_import) as session:
                if args.check_reader:
                    check_reader(session)
                validate_database(session, nodes, edges)
    except (ValueError, OSError, csv.Error) as error:
        parser.exit(1, f"Validation failed: {error}\n")


if __name__ == "__main__":
    main()
