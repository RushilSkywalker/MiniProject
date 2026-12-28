"""Validate saved catalog data independently of the generation algorithm."""

import argparse
from collections import Counter, defaultdict
import csv
import json
from math import isfinite
from pathlib import Path

from catalog import CATEGORIES, DATA_DIR, FIELDS, UNITS, feature_name


def require(ok, message):
    if not ok:
        raise ValueError(message)


def number(value):
    return type(value) in (int, float) and isfinite(value)


def check_fields(table, rows):
    require(isinstance(rows, list) and rows, f"{table}: expected a nonempty list")
    nullable = {"products": {"rating"}, "features": {"numberValue", "textValue", "unit"}}
    integers = {"originalPrice", "price", "reviewCount", "warrantyMonths"}
    for line, row in enumerate(rows, 1):
        where = f"{table} row {line}"
        require(isinstance(row, dict) and set(row) == set(FIELDS[table]), f"{where}: wrong columns")
        for key, value in row.items():
            if value is None and key in nullable.get(table, ()):
                continue
            if key in ("inStock", "verifiedPurchase"):
                valid = isinstance(value, bool)
            elif key in integers or (table == "reviews" and key == "rating"):
                valid = type(value) is int
            elif key in ("rating", "numberValue", "discountPercent"):
                valid = number(value)
            else:
                valid = isinstance(value, str) and value.strip() and value.strip() == value
            require(valid, f"{where}: missing or invalid {key}")


def unique_index(table, rows, prefix, digits):
    index, names = {}, set()
    for i, row in enumerate(rows, 1):
        key = row["id"]
        require(key not in index, f"{table}: duplicate ID {key}")
        require(key == f"{prefix}{i:0{digits}}", f"{table}: unexpected ID {key} at row {i}")
        if "name" in row:
            name = row["name"].casefold()
            require(name not in names, f"{table}: duplicate name {name}")
            names.add(name)
        index[key] = row
    return index


def check_features(features, edges, products):
    available = {(k, v) for c in CATEGORIES for p in c.profiles
                 for k, options in p.options.items() for v in options}
    values = {}
    used = set()
    for fid, f in features.items():
        key = f["key"]
        if key in UNITS:
            value = f["numberValue"]
            require(f["textValue"] is None and f["unit"] == UNITS[key][1], f"{fid}: wrong unit or type")
        else:
            value = f["textValue"]
            require(f["numberValue"] is None and f["unit"] is None, f"{fid}: unexpected numeric data")
        require((key, value) in available, f"{fid}: unknown feature {key}={value}")
        require(f["name"] == feature_name(key, value), f"{fid}: feature label disagrees with value")
        values[fid] = value

    specs = defaultdict(dict)
    for edge in edges:
        pid, fid = edge["productId"], edge["featureId"]
        require(pid in products and fid in features, f"Broken HAS_FEATURE link {pid} -> {fid}")
        key = features[fid]["key"]
        require(key not in specs[pid], f"{pid}: duplicate feature key {key}")
        specs[pid][key] = values[fid]
        used.add(fid)
    require(used == set(features), "Unused features")
    return specs


def check_reviews(reviews, products):
    counts, sums, texts = Counter(), Counter(), set()
    for review in reviews:
        rid, pid = review["id"], review["productId"]
        require(pid in products, f"{rid}: missing product {pid}")
        require(1 <= review["rating"] <= 5, f"{rid}: invalid stars")
        require(review["text"] not in texts, f"{rid}: duplicate review text")
        require(products[pid]["name"] in review["text"], f"{rid}: review names a different product")
        texts.add(review["text"])
        counts[pid] += 1
        sums[pid] += review["rating"]
    require({r["rating"] for r in reviews} == set(range(1, 6)), "Missing star levels")
    require(len({r["verifiedPurchase"] for r in reviews}) == 2, "Missing verification states")
    for pid, product in products.items():
        n = counts[pid]
        # Round to tenths, with ties up, using only integer arithmetic.
        mean = ((20 * sums[pid] + n) // (2 * n)) / 10 if n else None
        require(n == product["reviewCount"], f"{pid}: incorrect review count")
        require(mean == product["rating"], f"{pid}: incorrect average, expected {mean}")


def validate(data, scale=1):
    require(isinstance(data, dict) and set(data) == set(FIELDS) | {"metadata"}, "Wrong dataset tables")
    meta = data["metadata"]
    require(isinstance(meta, dict) and meta.get("synthetic") is True and meta.get("currency") == "INR"
            and type(meta.get("seed")) is int and type(meta.get("scale")) is int
            and meta["scale"] == scale and scale > 0, "Wrong metadata or scale")
    expected = {"products": 1000 * scale, "reviews": 10000 * scale,
                "brands": 50, "categories": 15, "sellers": 30}
    for table in FIELDS:
        check_fields(table, data[table])
        if table in expected:
            require(len(data[table]) == expected[table], f"{table}: expected {expected[table]} rows")
    require(len(data["features"]) >= 200, "Expected at least 200 distinct features")
    categories = unique_index("categories", data["categories"], "C", 2)
    brands = unique_index("brands", data["brands"], "B", 2)
    sellers = unique_index("sellers", data["sellers"], "S", 2)
    products = unique_index("products", data["products"], "P", 4)
    features = unique_index("features", data["features"], "F", 3)
    unique_index("reviews", data["reviews"], "R", 5)
    rules = {f"C{i:02}": c for i, c in enumerate(CATEGORIES, 1)}
    for cid, category in categories.items():
        require(category["name"] == rules[cid].name, f"{cid}: wrong category")
    for bid, brand in brands.items():
        cid = brand["categoryId"]
        require(cid in rules and brand["name"] in rules[cid].brands, f"{bid}: wrong brand category")
    for sid, seller in sellers.items():
        require(1 <= seller["rating"] <= 5, f"{sid}: invalid seller rating")

    specs = check_features(features, data["product_features"], products)
    counts = Counter()
    for pid, p in products.items():
        cid, bid = p["categoryId"], p["brandId"]
        require(cid in categories, f"{pid}: missing category {cid}")
        counts[cid] += 1
        rule = rules[cid]
        require(bid in brands and brands[bid]["categoryId"] == cid
                and p["name"].startswith(brands[bid]["name"] + " "), f"{pid}: incompatible brand")
        require(p["sellerId"] in sellers, f"{pid}: missing seller")
        require(p["warrantyMonths"] in rule.warranties, f"{pid}: invalid warranty")
        price, original = p["price"], p["originalPrice"]
        require(0 < price <= original, f"{pid}: invalid prices")
        # Nearest 0.01 percentage point.
        discount = round(100 * (original - price) / original, 2)
        require(discount == p["discountPercent"] and 0 <= discount <= 40.1, f"{pid}: invalid discount")
        attrs = specs[pid]
        valid = any(
            profile.low <= price <= profile.high and attrs.keys() == profile.options.keys()
            and all(v in profile.options[k] for k, v in attrs.items())
            for profile in rule.profiles
        )
        require(valid, f"{pid}: incompatible category, price or specifications")
        require(p["name"] in p["description"] and all(feature_name(k, v) in p["description"]
                for k, v in attrs.items()), f"{pid}: inconsistent description")
    require(all(counts[k] == c.count * scale for k, c in rules.items()), "Wrong category distribution")
    require({p["brandId"] for p in products.values()} == set(brands), "Unused brands")
    require({p["sellerId"] for p in products.values()} == set(sellers), "Unused sellers")
    require(len({p["inStock"] for p in products.values()}) == 2, "Missing stock states")
    check_reviews(data["reviews"], products)
    return specs


def validate_files(directory=DATA_DIR, scale=1):
    data = json.loads((directory / "dataset.json").read_text(encoding="utf-8"))
    validate(data, scale)
    for table, columns in FIELDS.items():
        with (directory / f"{table}.csv").open(encoding="utf-8", newline="") as stream:
            reader = csv.reader(stream, strict=True)
            require(next(reader, None) == list(columns), f"{table}.csv: wrong header")
            for i, row in enumerate(data[table], 2):
                expected = []
                for key in columns:
                    value = row[key]
                    if value is None or isinstance(value, bool):
                        value = {None: "", True: "true", False: "false"}[value]
                    expected.append(str(value))
                require(next(reader, None) == expected, f"{table}.csv: JSON mismatch at row {i}")
            require(next(reader, None) is None, f"{table}.csv: extra rows")
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DATA_DIR)
    parser.add_argument("--scale", type=int, default=1)
    args = parser.parse_args()
    try:
        data = validate_files(args.input, args.scale)
    except (ValueError, OSError, csv.Error) as error:
        parser.exit(1, f"Validation failed: {error}\n")
    print("PASS: all seven CSVs match the JSON, catalog rules and review aggregates.")
    print(", ".join(f"{len(data[table])} {table}" for table in FIELDS))
    products = data["products"]
    reviews = data["reviews"]
    print(f"In stock: {sum(p['inStock'] for p in products)}, "
          f"unrated: {sum(p['rating'] is None for p in products)}, "
          f"verified reviews: {sum(r['verifiedPurchase'] for r in reviews)}")
