"""Build the fictional GraphQuery catalog with Python's standard library."""

import argparse
from collections import Counter
import csv
from decimal import Decimal, ROUND_HALF_UP
import json
from pathlib import Path
from random import Random

from catalog import CATEGORIES, DATA_DIR, FIELDS, SEED, UNITS, feature_name
from review_text import review_copy
from validate_dataset import validate, validate_files

# Hand-picked boundary listings keep the interesting searches meaningful for
# every seed. Each entry gives model, price, review count, target mean, stock
# and overrides within a compatible category profile.
FIXTURES = {
    "Smartphones": [
        ("Novexa Arc 8", 29999, 501, 4.3, True, {"ram": 8}),
        ("Orivox Arc 8", 30000, 501, 4.3, True, {"ram": 8}),
        ("Lunavo Arc 6", 29999, 501, 4.3, True, {"ram": 6}),
        ("Veltara Arc 8", 29999, 501, 4.2, True, {"ram": 8}),
        ("Novexa Arc Lite", 29999, 500, 4.3, True, {"ram": 8}),
    ],
    "Laptops": [
        ("WorkBook 14", 54999, 180, 4.5, True, {"ram": 16, "storage": 512, "screen": 14}),
        ("CreatorBook 15", 68999, 210, 4.7, True, {"ram": 16, "storage": 1024, "screen": 15}),
        ("EverydayBook 14", 39999, 75, 4.1, True, {"ram": 8, "screen": 14, "drive": "SSD"}),
        ("UltraBook 13", 64999, 160, 4.6, False, {"ram": 16, "screen": 13}),
        ("WorkBook Edge", 50000, 20, 4.6, True, {"ram": 16}),
        ("CreatorBook Edge", 80000, 30, 4.8, True, {"ram": 32}),
    ],
    "Headphones": [
        ("SoundWave Pro", 4499, 240, 4.6, True, {"noiseCancellation": "Yes"}),
        ("BeatLite Air", 2499, 135, 4.2, True, {"wireless": "Yes", "noiseCancellation": "No"}),
        ("QuietStudio Max", 7999, 320, 4.8, True, {"noiseCancellation": "Yes"}),
        ("SoundWave Mini", 3499, 90, 4.5, False, {"noiseCancellation": "Yes"}),
        ("Timbrix One", 5000, 100, 4.0, True, {"noiseCancellation": "Yes"}),
    ],
    "Smartwatches": [
        ("Wristova Mile", 7999, 20, 5.0, True, {"gps": "Yes"}),
        ("Movelta Mile", 10000, 20, 5.0, True, {"gps": "Yes"}),
        ("Paceora Mile", 2999, 10, 4.4, True, {"gps": "Yes"}),
        ("Timeleaf Mile", 2999, 10, 4.6, True, {"gps": "Yes"}),
        ("Wristova Peak", 9999, 10, 5.0, True, {"gps": "Yes"}),
    ],
}

SERIES = ("Aero", "Drift", "Orbit", "Muse", "Cove", "Vista", "Atlas", "Echo", "Flow", "Zen")
CITIES = ("Bengaluru", "Delhi", "Chennai", "Pune", "Mumbai", "Kochi",
          "Ahmedabad", "Jaipur", "Hyderabad", "Mysuru")
STORES = ("Fernline", "Mapleway", "Kitewell", "Grovebox", "Limegate", "Copperbay",
          "Sunridge", "Riverpost", "Blueacre", "Cedarlane")
TYPES = ("Bazaar", "Retail", "Market")


def sellers(rng):
    names = [f"{store} {kind}" for kind in TYPES for store in STORES]
    return [
        dict(id=f"S{i+1:02}", name=name, city=CITIES[i % len(CITIES)],
             rating=rng.randint(33, 49) / 10)
        for i, name in enumerate(names)
    ]


def make_listing(rng, category, index, number, brands, seller, features, tables):
    anchors = FIXTURES.get(category.name, [])
    preset = None
    if index < len(anchors):
        name, price, count, mean, stock, fixed = anchors[index]
        preset = (count, mean)
        brand = name.split()[0]
        profile = next(p for p in category.profiles if p.low <= price <= p.high
                       and all(v in p.options.get(k, ()) for k, v in fixed.items()))
    else:
        # Rotate profiles and brands independently so each brand has multiple tiers.
        j = index - len(anchors)
        brand = category.brands[j % len(category.brands)]
        profile = category.profiles[(j // len(category.brands) + j) % len(category.profiles)]
        price = rng.randint(profile.low // 100, profile.high // 100) * 100 + 99
        price = min(profile.high, max(profile.low, price))
        name = f"{brand} {rng.choice(SERIES)} {index+1:03}"
        stock = rng.random() < 0.86
        fixed = {}
        if j == 0:
            preset = (0, None)  # At least one unrated listing in every category.
    specs = {k: rng.choice(values) for k, values in profile.options.items()}
    specs.update(fixed)
    if index >= len(anchors) and "kind" in specs:
        name += " " + specs["kind"]
    percent = 20 if name == "Timbrix One" else rng.choice((0, 5, 10, 15, 20, 25, 30, 35, 40))
    original = round(price * 100 / (100 - percent))
    discount = round((original - price) * 100 / original, 2)
    product_id = f"P{number:04}"
    details = []
    for key, value in specs.items():
        if (key, value) not in features:
            numeric = key in UNITS
            feature = dict(id=f"F{len(features)+1:03}", key=key, name=feature_name(key, value),
                           numberValue=value if numeric else None,
                           textValue=None if numeric else value, unit=UNITS[key][1] if numeric else None)
            features[key, value] = feature
            tables["features"].append(feature)
        feature = features[key, value]
        if key != "kind":
            details.append(feature["name"])
        tables["product_features"].append(dict(productId=product_id, featureId=feature["id"]))
    item = dict(id=product_id, name=name, categoryId=brands[brand]["categoryId"],
                brandId=brands[brand]["id"], sellerId=seller["id"], originalPrice=original,
                price=price, discountPercent=discount, rating=None, reviewCount=0,
                inStock=stock, warrantyMonths=rng.choice(category.warranties),
                description=f"{name} · " + ", ".join(details) + ".")
    tables["products"].append(item)
    return preset


def review_counts(rng, presets, total):
    # Reserve the known cases first. Popularity varies strongly in the rest.
    base = [preset[0] if preset else 1 for preset in presets]
    pool = [i for i, preset in enumerate(presets) if preset is None]
    weights = [min(75, rng.paretovariate(1.25)) for _ in pool]
    extra = Counter(rng.choices(pool, weights, k=total - sum(base)))
    return [n + extra[i] for i, n in enumerate(base)]


def ratings(rng, count, target):
    if target is None:
        # Draw from a different satisfaction distribution for each product.
        weights = rng.choices(((21, 29, 30, 15, 5), (6, 10, 26, 40, 18),
                               (2, 4, 12, 40, 42), (1, 2, 6, 25, 66)),
                              weights=(8, 22, 45, 25))[0]
        return rng.choices((1, 2, 3, 4, 5), weights, k=count)
    # Allocate a real list of individual stars for each boundary case.
    # Spend the missing stars on mixed reviews, including low scores.
    deficit = 5 * count - round(target * count)
    stars = []
    if deficit >= 4:
        stars.append(1)
        deficit -= 4
    while deficit:
        loss = min(deficit, rng.choice((1, 1, 1, 1, 2, 2, 3, 4)))
        stars.append(5 - loss)
        deficit -= loss
    stars += [5] * (count - len(stars))
    rng.shuffle(stars)
    return stars


def add_reviews(rng, tables, presets, total):
    categories = {c["id"]: c["name"] for c in tables["categories"]}
    counts = review_counts(rng, presets, total)
    for product, count, preset in zip(tables["products"], counts, presets):
        if not count:
            continue
        category = categories[product["categoryId"]]
        scores = ratings(rng, count, preset[1] if preset else None)
        seen = set()
        need_verified_low = True
        for score in scores:
            for _ in range(200):
                title, text = review_copy(rng, category, product["name"], score)
                if text not in seen:
                    seen.add(text)
                    break
            else:
                raise ValueError(f"Ran out of review variations for {product['id']}")
            verified = rng.random() < 0.8
            if need_verified_low and score <= 2 and product["name"] == "SoundWave Pro":
                verified, need_verified_low = True, False
            tables["reviews"].append(dict(id=f"R{len(tables['reviews'])+1:05}",
                                          productId=product["id"], rating=score, title=title,
                                          text=text, verifiedPurchase=verified))
        product["reviewCount"] = len(scores)
        product["rating"] = float((Decimal(sum(scores)) / len(scores)).quantize(
            Decimal("0.1"), rounding=ROUND_HALF_UP))


def generate(seed=SEED, scale=1):
    if scale < 1:
        raise ValueError("Scale must be a positive integer")
    rng = Random(seed)
    tables = {name: [] for name in FIELDS}
    tables["sellers"] = sellers(rng)
    features, presets = {}, []
    sellers_list = tables["sellers"]
    for i, category in enumerate(CATEGORIES, 1):
        cat_id = f"C{i:02}"
        tables["categories"].append(dict(id=cat_id, name=category.name))
        brands = {}
        for brand in category.brands:
            row = dict(id=f"B{len(tables['brands'])+1:02}", name=brand, categoryId=cat_id)
            brands[brand] = row
            tables["brands"].append(row)
        for j in range(category.count * scale):
            number = len(presets) + 1
            seller = sellers_list[number - 1] if number <= len(sellers_list) else rng.choice(sellers_list)
            presets.append(make_listing(rng, category, j, number, brands, seller, features, tables))
    add_reviews(rng, tables, presets, 10000 * scale)
    return {"metadata": {"synthetic": True, "seed": seed, "scale": scale, "currency": "INR"}, **tables}


def csv_value(value):
    return str(value).lower() if isinstance(value, bool) else value


def export(data, directory):
    directory.mkdir(parents=True, exist_ok=True)
    for name, columns in FIELDS.items():
        with (directory / f"{name}.csv").open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, columns, lineterminator="\n")
            writer.writeheader()
            for row in data[name]:
                writer.writerow({key: csv_value(value) for key, value in row.items()})
    # One record per line also makes version control diffs and spot checks easy.
    with (directory / "dataset.json").open("w", encoding="utf-8", newline="") as stream:
        stream.write('{\n  "metadata": ' + json.dumps(data["metadata"]))
        for name in FIELDS:
            stream.write(f',\n  "{name}": [\n    ')
            stream.write(",\n    ".join(json.dumps(row, ensure_ascii=False) for row in data[name]))
            stream.write("\n  ]")
        stream.write("\n}\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=SEED)
    parser.add_argument("--scale", type=int, default=1, help="Multiply product and review counts")
    parser.add_argument("--output", type=Path, default=DATA_DIR)
    args = parser.parse_args()
    if args.scale < 1:
        parser.error("--scale must be at least 1")
    data = generate(args.seed, args.scale)
    validate(data, args.scale)
    export(data, args.output)
    validate_files(args.output, args.scale)
    print(f"Exported and verified {args.output} (seed {args.seed}, scale {args.scale})")
    for table in FIELDS:
        print(f"{table}: {len(data[table])}")
