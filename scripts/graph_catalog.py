"""Translate the checked Phase 2 export into the Phase 3 graph, without a database."""

from collections import Counter
import json
from pathlib import Path

from validate_dataset import require, validate_files

ROOT = Path(__file__).resolve().parents[1]
DB = ROOT / "database"
SCHEMA = ROOT / "backend/config/live-schema.json"
TABLES = {"Category": "categories", "Brand": "brands", "Seller": "sellers",
          "Product": "products", "Feature": "features", "Review": "reviews"}
TARGETS = {"IN_CATEGORY": "Category", "MANUFACTURED_BY": "Brand", "SOLD_BY": "Seller",
           "HAS_FEATURE": "Feature", "HAS_REVIEW": "Review"}
COPIES = {"ram": "ramGB", "storage": "storageGB", "capacity": "capacityL"}
EXPECTED_NODES = {"Category": 15, "Brand": 50, "Seller": 30, "Product": 1000,
                  "Feature": 234, "Review": 10000}
EXPECTED_EDGES = {"IN_CATEGORY": 1000, "MANUFACTURED_BY": 1000, "SOLD_BY": 1000,
                  "HAS_FEATURE": 4338, "HAS_REVIEW": 10000}


def statements(filename):
    """Project files contain one semicolon-terminated statement per block."""
    blocks = (DB / filename).read_text(encoding="utf-8").split(";")
    require(not blocks.pop().strip(), f"Missing final semicolon in {filename}")
    return [block.strip() for block in blocks if block.strip()]


def named_queries(filename):
    queries = {}
    for block in statements(filename):
        header, query = block.split("\n", 1)
        key = header.removeprefix("// ").split()[0]
        require(header.startswith("// ") and key not in queries, f"Bad query header in {filename}")
        queries[key] = query.strip()
    return queries


def search_cases():
    cases = json.loads((DB / "search_cases.json").read_text(encoding="utf-8"))
    queries = named_queries("sample_queries.cypher")
    require(set(queries) == set(cases) == {f"Q{i:02}" for i in range(1, 20)}, "Missing search case")
    return [(key, query, cases[key]["parameters"], cases[key]["expected"])
            for key, query in queries.items()]


def graph():
    data = validate_files()
    require(data["metadata"]["seed"] == 2026, "Phase 3 uses the default Phase 2 seed")
    nodes, edges = {}, {}
    for label, table in TABLES.items():
        nodes[label] = {
            row["id"]: {k: v for k, v in row.items() if not k.endswith("Id") and v is not None}
            for row in data[table]
        }
    # Numeric features can be fractional. Use one database type across all of them.
    for feature in nodes["Feature"].values():
        if "numberValue" in feature:
            feature["numberValue"] = float(feature["numberValue"])
    for p in data["products"]:
        nodes["Product"][p["id"]]["categoryName"] = nodes["Category"][p["categoryId"]]["name"]
    for kind, key in (("IN_CATEGORY", "categoryId"), ("MANUFACTURED_BY", "brandId"),
                      ("SOLD_BY", "sellerId")):
        edges[kind] = [(p["id"], p[key]) for p in data["products"]]
    edges["HAS_REVIEW"] = [(r["productId"], r["id"]) for r in data["reviews"]]
    edges["HAS_FEATURE"] = [(r["productId"], r["featureId"]) for r in data["product_features"]]
    for pid, fid in edges["HAS_FEATURE"]:
        f = nodes["Feature"][fid]
        if f["key"] in COPIES:
            key = COPIES[f["key"]]
            value = f["numberValue"]
            nodes["Product"][pid][key] = value if key == "capacityL" else int(value)
    require({k: len(v) for k, v in nodes.items()} == EXPECTED_NODES, "Wrong node totals")
    require({k: len(v) for k, v in edges.items()} == EXPECTED_EDGES, "Wrong edge totals")
    check_schema(nodes)
    return nodes, edges


def check_schema(nodes):
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    labels = {n["label"]: n["properties"] for n in schema["nodes"]}
    require(set(labels) == set(nodes), "Trusted node labels disagree with import")
    kinds = {str: "string", int: "number", float: "number", bool: "boolean"}
    for label, rows in nodes.items():
        properties = labels[label]
        seen = set()
        for row in rows.values():
            for key, value in row.items():
                require(properties.get(key) == kinds[type(value)], f"Schema mismatch at {label}.{key}")
                seen.add(key)
        require(seen == set(properties), f"Unexpected trusted properties on {label}")
    actual = Counter((r["from"], r["type"], r["to"]) for r in schema["relationships"])
    expected = Counter(("Product", kind, target) for kind, target in TARGETS.items())
    require(actual == expected and not any(r["properties"] for r in schema["relationships"]),
            "Trusted relationship schema disagrees with import")


def offline_check():
    nodes, edges = graph()
    cases = search_cases()
    print(f"Checked {sum(map(len, nodes.values())):,} nodes, {sum(map(len, edges.values())):,} links, "
          f"the trusted schema and {len(cases)} reference definitions.")
    return nodes, edges
