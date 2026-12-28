"""Offline acceptance tests for the exported data, independent of the app and LLM."""

from copy import deepcopy
from pathlib import Path
from statistics import mean
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from catalog import DATA_DIR, FIELDS
from generate_dataset import export, generate
from validate_dataset import validate, validate_files


class DatasetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = validate_files()

    def test_reproducible_export(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            export(generate(), folder)
            for filename in [f"{name}.csv" for name in FIELDS] + ["dataset.json"]:
                self.assertEqual((folder / filename).read_bytes(), (DATA_DIR / filename).read_bytes(),
                                 f"Reproduction mismatch in {filename}")

    def test_custom_seed_and_larger_export(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            export(generate(seed=17, scale=2), folder)
            data = validate_files(folder, scale=2)
            self.assertNotEqual(data["products"][0], self.data["products"][0])
            self.assertEqual((len(data["products"]), len(data["reviews"])), (2000, 20000))

    def test_csv_tampering(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            export(self.data, folder)
            with (folder / "reviews.csv").open("a") as stream:
                stream.write("extra row\n")
            with self.assertRaisesRegex(ValueError, "reviews.csv: extra rows"):
                validate_files(folder)

    def test_invalid_records(self):
        # Mutate a single row at a time. Check the specific reason for failure.
        mutations = [
            ("products", 1, {"id": "P0001"}, "duplicate ID"),
            ("products", 1, {"name": "Novexa Arc 8"}, "duplicate name"),
            ("sellers", 0, {"city": ""}, "missing or invalid city"),
            ("products", 0, {"brandId": "B05"}, "incompatible brand"),
            ("products", 0, {"categoryId": "C99"}, "missing category"),
            ("products", 0, {"sellerId": "S00"}, "missing seller"),
            ("products", 0, {"price": -1}, "invalid prices"),
            ("products", 0, {"discountPercent": 17}, "invalid discount"),
            ("products", 0, {"rating": 4.4}, "incorrect average"),
            ("products", 0, {"reviewCount": 500}, "incorrect review count"),
            ("products", 0, {"inStock": "yes"}, "invalid inStock"),
            ("products", 0, {"warrantyMonths": 75}, "invalid warranty"),
            ("features", 0, {"numberValue": 999}, "unknown feature"),
            ("features", 0, {"unit": "L"}, "wrong unit"),
            ("product_features", 1, {"featureId": "F001"}, "duplicate feature"),
            ("product_features", 0, {"productId": "P9999"}, "Broken HAS_FEATURE"),
            ("product_features", 0, {"featureId": "F999"}, "Broken HAS_FEATURE"),
            ("product_features", 0, {"featureId": "F020"}, "incompatible category"),
            ("reviews", 0, {"rating": 6}, "invalid stars"),
            ("reviews", 0, {"productId": "P0000"}, "missing product"),
        ]
        for table, index, changes, message in mutations:
            with self.subTest(table=table, changes=changes):
                data = self.data.copy()
                data[table] = self.data[table].copy()
                data[table][index] = {**data[table][index], **changes}
                with self.assertRaisesRegex(ValueError, message):
                    validate(data)


class SearchCases(unittest.TestCase):
    """Reference filters over the saved catalog. Docstrings are shopper questions."""

    @classmethod
    def setUpClass(cls):
        data = validate_files()
        cls.products = {p["id"]: deepcopy(p) for p in data["products"]}
        cls.reviews = data["reviews"]
        for table, field in [("categories", "category"), ("brands", "brand"), ("sellers", "seller")]:
            names = {x["id"]: x["name"] for x in data[table]}
            for p in cls.products.values():
                p[field] = names[p[field + "Id"]]
        features = {f["id"]: f for f in data["features"]}
        for edge in data["product_features"]:
            f = features[edge["featureId"]]
            value = f["numberValue"] if f["numberValue"] is not None else f["textValue"]
            cls.products[edge["productId"]][f["key"]] = value

    def category(self, name):
        return [p for p in self.products.values() if p["category"] == name]

    @staticmethod
    def cheapest_five(rows):
        return [p["id"] for p in sorted(rows, key=lambda p: (p["price"], p["id"]))[:5]]

    def test_01_phones(self):
        """Show smartphones under ₹30,000 with at least 8 GB RAM."""
        ids = [p["id"] for p in self.category("Smartphones") if p["price"] < 30000 and p["ram"] >= 8]
        self.assertEqual(len(ids), 40)
        self.assertIn("P0001", ids)
        self.assertNotIn("P0002", ids)
        self.assertNotIn("P0003", ids)

    def test_02_boundaries(self):
        """Show phones under ₹30k with 8 GB RAM or more, above 4.2 stars and over 500 reviews."""
        rows = [p for p in self.category("Smartphones")
                if p["ram"] >= 8 and (p["rating"] or 0) > 4.2 and p["reviewCount"] > 500]
        self.assertEqual([p["id"] for p in rows if p["price"] < 30000], ["P0001"])
        self.assertEqual([p["id"] for p in rows if p["price"] <= 30000], ["P0001", "P0002"])

    def test_03_laptops(self):
        """Find laptops between ₹50,000 and ₹80,000 with ratings above 4.5."""
        rows = [p for p in self.category("Laptops")
                if 50000 <= p["price"] <= 80000 and (p["rating"] or 0) > 4.5]
        self.assertEqual(len(rows), 12)
        self.assertTrue({50000, 80000} <= {p["price"] for p in rows})
        self.assertNotIn("WorkBook 14", [p["name"] for p in rows])

    def test_04_multiple_specs(self):
        """Which laptops between ₹50k and ₹80k have at least 16 GB RAM and an SSD?"""
        rows = [p for p in self.category("Laptops")
                if 50000 <= p["price"] <= 80000 and p["ram"] >= 16 and p["drive"] == "SSD"]
        self.assertEqual(len(rows), 23)
        self.assertTrue({50000, 80000} <= {p["price"] for p in rows})

    def test_05_popular_headphones(self):
        """Which headphones have noise cancellation and more than 100 reviews?"""
        rows = [p["name"] for p in self.category("Headphones")
                if p["noiseCancellation"] == "Yes" and p["reviewCount"] > 100]
        self.assertEqual(rows, ["SoundWave Pro", "QuietStudio Max"])

    def test_06_watch_top_five(self):
        """Show the five cheapest smartwatches with GPS."""
        rows = [p for p in self.category("Smartwatches") if p["gps"] == "Yes"]
        self.assertEqual(self.cheapest_five(rows), ["P0432", "P0397", "P0402", "P0426", "P0413"])

    def test_07_discounts(self):
        """How many products have discounts above 30%?"""
        self.assertEqual(sum(p["discountPercent"] > 30 for p in self.products.values()), 261)

    def test_08_verified_negative(self):
        """Show verified negative reviews for SoundWave Pro."""
        product = next(p for p in self.products.values() if p["name"] == "SoundWave Pro")
        ids = [r["id"] for r in self.reviews if r["productId"] == product["id"]
               and r["verifiedPurchase"] and r["rating"] <= 2]
        self.assertEqual(ids, ["R04300", "R04309", "R04324", "R04343", "R04344",
                               "R04347", "R04400", "R04405", "R04432", "R04444",
                               "R04445", "R04456", "R04488"])

    def test_09_two_features(self):
        """Find the five cheapest wireless headphones with noise cancellation."""
        rows = [p for p in self.category("Headphones")
                if p["wireless"] == "Yes" and p["noiseCancellation"] == "Yes"]
        self.assertEqual(self.cheapest_five(rows), ["P0234", "P0263", "P0277", "P0287", "P0282"])

    def test_10_rank(self):
        """What is the highest-rated smartwatch under ₹10,000?"""
        rows = [p for p in self.category("Smartwatches") if p["rating"] is not None and p["price"] < 10000]
        self.assertEqual(min(rows, key=lambda p: (-p["rating"], p["id"]))["name"], "Wristova Mile")

    def test_11_in_stock_count(self):
        """How many in-stock laptops have an SSD?"""
        self.assertEqual(sum(p["inStock"] and p["drive"] == "SSD" for p in self.category("Laptops")), 71)

    def test_12_no_match(self):
        """Find in-stock headphones under INR 500."""
        self.assertEqual([p for p in self.category("Headphones") if p["inStock"] and p["price"] < 500], [])

    def test_13_empty_count(self):
        """How many 64 GB RAM tablets are there?"""
        self.assertEqual(sum(p["ram"] == 64 for p in self.category("Tablets")), 0)

    def test_14_units(self):
        """Find waterproof backpacks of at least 30 litres with a 16-inch or larger laptop pocket."""
        rows = [p["id"] for p in self.category("Backpacks") if p["waterproof"] == "Yes"
                and p["capacity"] >= 30 and p["compartment"] >= 16]
        self.assertEqual(rows, ["P0912", "P0918", "P0948", "P0951", "P0954"])

    def test_15_average(self):
        """What is the average price of a television?"""
        self.assertEqual(round(mean(p["price"] for p in self.category("Televisions")), 2), 63150.67)

    def test_16_compound(self):
        """Show in-stock headphones under ₹5,000 with at least 4 stars and at least 100 reviews."""
        rows = [p["name"] for p in self.category("Headphones") if p["inStock"] and p["price"] < 5000
                and (p["rating"] or 0) >= 4 and p["reviewCount"] >= 100]
        self.assertCountEqual(rows, ["BeatLite Air", "SoundWave Pro"])

    def test_17_brand_seller(self):
        """Show Novexa phones from Fernline Bazaar with at least a one-year warranty."""
        rows = [p["id"] for p in self.category("Smartphones") if p["brand"] == "Novexa"
                and p["seller"] == "Fernline Bazaar" and p["warrantyMonths"] >= 12]
        self.assertEqual(rows, ["P0001"])

    def test_18_compare(self):
        """Compare the price, RAM and storage of WorkBook 14 and CreatorBook 15."""
        rows = {p["name"]: (p["price"], p["ram"], p["storage"]) for p in self.products.values()
                if p["name"] in ("WorkBook 14", "CreatorBook 15")}
        self.assertEqual(rows, {"WorkBook 14": (54999, 16, 512), "CreatorBook 15": (68999, 16, 1024)})


if __name__ == "__main__":
    unittest.main(verbosity=2)
