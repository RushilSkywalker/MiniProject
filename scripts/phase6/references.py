"""Independent answer key for the fixed Phase 6 questions. Only reads the CSV export."""
import csv
import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
KEY = ROOT / "evaluation" / "questions.json"
GROUPS = {
    "Basic": 10, "Price": 15, "Reviews": 15, "Combined": 20, "Comparison": 10,
    "Ranking": 10, "Aggregates": 10, "Ambiguous": 5, "Unsupported": 5,
}


def database():
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    for table in ("products", "categories", "sellers", "brands", "features", "product_features", "reviews"):
        with (ROOT / "dataset" / f"{table}.csv").open(encoding="utf-8", newline="") as stream:
            reader = csv.reader(stream)
            fields = next(reader)
            types = {"rating", "reviewCount", "warrantyMonths", "discountPercent", "price",
                     "numberValue", "originalPrice", "inStock", "verifiedPurchase"}
            columns = ", ".join(f'{k} {"NUMERIC" if k in types else "TEXT"}' for k in fields)
            db.execute(f"CREATE TABLE {table} ({columns})")
            marks = ",".join("?" for _ in fields)
            db.executemany(f"INSERT INTO {table} VALUES ({marks})",
                           ([{"true": 1, "false": 0, "": None}.get(x, x) for x in row] for row in reader))
    # Each product has at most one value for a given feature. Pivot keys into columns.
    keys = [row[0] for row in db.execute("SELECT DISTINCT key FROM features")]
    assert all(key.isalnum() for key in keys)
    assert not db.execute("""SELECT 1 FROM product_features e JOIN features f ON e.featureId=f.id
                             GROUP BY e.productId,f.key HAVING count(*)>1""").fetchone()
    pivot = ", ".join(f"max(CASE WHEN f.key='{k}' THEN coalesce(f.numberValue, f.textValue) END) AS [{k}]"
                      for k in keys)
    db.execute(f"""CREATE TABLE catalog AS SELECT p.*, c.name AS category, b.name AS brand,
                  s.name AS seller, s.city AS city, s.rating AS sellerRating, {pivot}
                  FROM products p JOIN categories c ON p.categoryId=c.id
                  JOIN sellers s ON p.sellerId=s.id JOIN brands b ON p.brandId=b.id
                  LEFT JOIN product_features e ON p.id=e.productId
                  LEFT JOIN features f ON e.featureId=f.id GROUP BY p.id""")
    assert db.execute("SELECT count(*) FROM catalog").fetchone()[0] == 1000
    assert db.execute("SELECT count(*) FROM reviews").fetchone()[0] == 10000
    return db


def build():
    db = database()
    cases = []

    def add(question, kind, **expected):
        index = len(cases)
        for group, size in GROUPS.items():
            if index < size:
                break
            index -= size
        else:
            raise ValueError("More than 100 questions")
        cases.append(dict(id=f"E{len(cases)+1:03}", group=group, question=question,
                          expected=dict(kind=kind, **expected)))

    def items(question, where, order="price, id", limit=100, extra=()):
        rows = db.execute(f"SELECT * FROM catalog WHERE {where} ORDER BY {order} LIMIT ?", (limit,))
        wanted = []
        for r in rows:
            item = dict(id=r["id"], product=r["name"], priceINR=r["price"], stars=r["rating"],
                        reviewCount=r["reviewCount"], inStock=bool(r["inStock"]))
            for attr in extra:
                item[attr] = r[{"ramGB": "ram", "storageGB": "storage", "capacityL": "capacity"}.get(attr, attr)]
            wanted.append(item)
        add(question, "comparison" if order == "id" else "products", rows=wanted, limit=limit)

    def reviews(question, name, clause):
        rows = db.execute(f"""SELECT r.* FROM reviews r JOIN products p ON p.id=r.productId
                              WHERE p.name=? AND {clause} ORDER BY r.id LIMIT 100""", (name,))
        add(question, "reviews", rows=[dict(id=r["id"], title=r["title"], feedback=r["text"],
                                          stars=r["rating"], verified=bool(r["verifiedPurchase"])) for r in rows],
            limit=100)

    def compare(question, a, b, *extra):
        assert all("'" not in x for x in (a, b))
        items(question, f"name in ('{a}','{b}')", "id", 2, extra)
        assert len(cases[-1]["expected"]["rows"]) == 2

    def aggregate(question, where, avg=False):
        expression = "avg(price)" if avg else "count(distinct id)"
        value = db.execute(f"SELECT {expression} FROM catalog WHERE {where}").fetchone()[0]
        assert value is not None
        add(question, "average" if avg else "count", value=value)

    # 01–10. Basic product, category, manufacturer and seller searches.
    items("Show me the listing for UltraBook 13.", "name='UltraBook 13'")
    items("Which backpacks are in the catalogue?", "category='Backpacks'")
    items("List the cameras made by Lenswell.", "category='Cameras' AND brand='Lenswell'")
    items("What does Kitewell Bazaar sell?", "seller='Kitewell Bazaar'")
    items("Show me all out-of-stock televisions.", "category='Televisions' AND inStock=0")
    items("What fitness equipment is currently available?", "category='Fitness equipment' AND inStock=1")
    items("Find the tablet called Tabwell Orbit 003.", "category='Tablets' AND name='Tabwell Orbit 003'")
    items("Which products are sold by sellers based in Chennai?", "city='Chennai'")
    items("List the computer accessories from the brand Portiva.", "category='Computer accessories' AND brand='Portiva'")
    items("Show me the headphones from Timbrix.", "category='Headphones' AND brand='Timbrix'")

    # 11–25. Price and discount edges include exact matches and a valid empty result.
    items("I need headphones for less than ₹5,000.", "category='Headphones' AND price<5000")
    items("I can spend up to ₹5,000 on headphones. What are my options?", "category='Headphones' AND price<=5000")
    items("Show notebooks between INR 50,000 and INR 65,000.", "category='Laptops' AND price BETWEEN 50000 AND 65000")
    items("Which cameras cost more than ₹1.5 lakh?", "category='Cameras' AND price>150000")
    items("Find earbuds below 2.5k INR.", "category='Earbuds' AND price<2500")
    items("My budget for a TV is ₹9,000 at most. List the options.", "category='Televisions' AND price<=9000")
    items("List phones priced at exactly ₹30,000.", "category='Smartphones' AND price=30000")
    items("Find home appliances discounted by at least 25%.", "category='Home appliances' AND discountPercent>=25")
    items("Any footwear on sale for over 20% off?", "category='Footwear' AND discountPercent>20")
    items("List speakers with a discount of exactly 10%.", "category='Speakers' AND discountPercent=10")
    items("Which smartwatches cost at least ₹10k?", "category='Smartwatches' AND price>=10000")
    items("Find gaming accessories under Rs. 8000.", "category='Gaming accessories' AND price<8000")
    items("Show backpacks for ₹1,000 to ₹3,000, including both prices.", "category='Backpacks' AND price BETWEEN 1000 AND 3000")
    items("Find laptops with no discount.", "category='Laptops' AND discountPercent=0")
    items("I want tablets over ₹20k but under ₹35k.", "category='Tablets' AND price>20000 AND price<35000")

    # 26–40. Ratings, popularity and individual reviews.
    items("Show phones with exactly 501 reviews.", "category='Smartphones' AND reviewCount=501")
    items("Which smartwatches have a perfect 5-star average?", "category='Smartwatches' AND rating=5")
    items("List laptops rated 4.5 stars or more.", "category='Laptops' AND rating>=4.5")
    items("Which headphones have over 135 reviews?", "category='Headphones' AND reviewCount>135")
    items("Find speakers with no reviews yet.", "category='Speakers' AND reviewCount=0")
    items("Which cameras are rated below 3 stars?", "category='Cameras' AND rating<3")
    items("I want earbuds with at least 4 stars from at least 10 reviews.", "category='Earbuds' AND rating>=4 AND reviewCount>=10")
    items("Show gaming accessories with between 5 and 10 reviews.", "category='Gaming accessories' AND reviewCount BETWEEN 5 AND 10")
    reviews("What do verified buyers say in their negative reviews of WorkBook 14?", "WorkBook 14", "r.verifiedPurchase=1 AND r.rating<=2")
    reviews("Show unverified reviews of SoundWave Mini.", "SoundWave Mini", "r.verifiedPurchase=0")
    reviews("Find neutral reviews for EverydayBook 14.", "EverydayBook 14", "r.rating=3")
    reviews("Show verified five-star reviews of BeatLite Air.", "BeatLite Air", "r.verifiedPurchase=1 AND r.rating=5")
    reviews("Let me read positive reviews of Movelta Mile.", "Movelta Mile", "r.rating>=4")
    reviews("Show one-star reviews for QuietStudio Max.", "QuietStudio Max", "r.rating=1")
    reviews("Show verified reviews for Tabwell Orbit 003.", "Tabwell Orbit 003", "r.verifiedPurchase=1")

    # 41–60. Combinations across all 15 categories.
    items("Any available 5G phones under ₹40k with at least 128 GB of storage?", "category='Smartphones' AND inStock AND fiveG='Yes' AND price<40000 AND storage>=128")
    items("Find laptops with 16 GB RAM exactly, at least 512 GB storage and an SSD under ₹90k.", "category='Laptops' AND ram=16 AND storage>=512 AND drive='SSD' AND price<90000")
    items("List wireless headphones with at least 30 hours of battery life for up to ₹8,000.", "category='Headphones' AND wireless='Yes' AND battery>=30 AND price<=8000")
    items("Show in-stock earbuds with noise cancellation and IPX7 water resistance.", "category='Earbuds' AND inStock AND noiseCancellation='Yes' AND water='IPX7'")
    items("Which GPS smartwatches track heart rate and last at least 120 hours on battery?", "category='Smartwatches' AND gps='Yes' AND heartRate='Yes' AND battery>=120")
    items("I want a 4K TV with at least a 55-inch screen and a refresh rate of 120 Hz or higher.", "category='Televisions' AND resolution='4K' AND screen>=55 AND refresh>=120")
    items("Find cameras with a full frame sensor and at least 30 MP below ₹2 lakh.", "category='Cameras' AND sensor='Full frame' AND megapixels>=30 AND price<200000")
    items("Which gaming accessories are gamepads for PC with a USB-C connector?", "category='Gaming accessories' AND kind='Gamepad' AND platform='PC' AND connector='USB-C'")
    items("List wireless computer accessories in grey with a Bluetooth connector.", "category='Computer accessories' AND wireless='Yes' AND color='Grey' AND connector='Bluetooth'")
    items("Show tablets with stylus support, 8 GB RAM or more and at least 128 GB storage.", "category='Tablets' AND stylus='Yes' AND ram>=8 AND storage>=128")
    items("Find portable Bluetooth speakers with at least 10 W output.", "category='Speakers' AND portable='Yes' AND bluetooth='Yes' AND output>=10")
    items("Find air fryers in home appliances with at least 4 L capacity and under 2000 W power consumption.", "category='Home appliances' AND kind='Air fryer' AND capacity>=4 AND power<2000")
    items("Which footwear is for running, UK size 8 and under ₹6k?", "category='Footwear' AND activity='Running' AND size=8 AND price<6000")
    items("I need a waterproof backpack of at least 22 litres with a laptop compartment of 15.6 inches or bigger.", "category='Backpacks' AND waterproof='Yes' AND capacity>=22 AND compartment>=15.6")
    items("Find kettlebells in fitness equipment weighing at least 8 kg and costing under ₹5k.", "category='Fitness equipment' AND kind='Kettlebell' AND weight>=8 AND price<5000")
    items("Find in-stock phones from Orivox with at least a two-year warranty.", "category='Smartphones' AND inStock AND brand='Orivox' AND warrantyMonths>=24")
    items("Show available laptops with at least 20% off, a rating above 4 and over 10 reviews.", "category='Laptops' AND inStock AND discountPercent>=20 AND rating>4 AND reviewCount>10")
    items("Which headphones from SoundWave or BeatLite cost under ₹6,000 and have at least 4 stars?", "category='Headphones' AND brand IN ('SoundWave','BeatLite') AND price<6000 AND rating>=4")
    items("Find in-stock home appliances from sellers rated at least 4.5, for under ₹12,000.", "category='Home appliances' AND inStock AND sellerRating>=4.5 AND price<12000")
    items("Which phones have at least 32 GB RAM, 5G and a price under ₹10k?", "category='Smartphones' AND ram>=32 AND fiveG='Yes' AND price<10000")

    # 61–70. Compare two listings, including reversed name order.
    compare("Compare Orivox Arc 8 and Novexa Arc 8 for price, RAM and storage.", "Orivox Arc 8", "Novexa Arc 8", "ramGB", "storageGB")
    compare("EverydayBook 14 vs UltraBook 13. Compare their prices and RAM.", "EverydayBook 14", "UltraBook 13", "ramGB")
    compare("Put QuietStudio Max and BeatLite Air side by side and compare price and reviews by count.", "QuietStudio Max", "BeatLite Air")
    compare("Compare SoundWave Mini with SoundWave Pro on stock and price.", "SoundWave Mini", "SoundWave Pro")
    compare("Compare Movelta Mile and Wristova Mile for price and rating.", "Movelta Mile", "Wristova Mile")
    compare("Compare the storage and RAM of Inkvue Flow 002 versus Tabwell Orbit 003.", "Inkvue Flow 002", "Tabwell Orbit 003", "storageGB", "ramGB")
    compare("Compare WorkBook Edge and WorkBook 14, including warranty in months.", "WorkBook Edge", "WorkBook 14", "warrantyMonths")
    compare("Compare the price and capacity in litres of Carryfen Atlas 002 and Packrove Zen 003.", "Carryfen Atlas 002", "Packrove Zen 003", "capacityL")
    compare("Compare Pixora Vista 002 and Brightmere Orbit 003 on discounts in percent and price.", "Pixora Vista 002", "Brightmere Orbit 003", "discountPercent")
    compare("Compare Lenswell Zen 002 and Focaro Atlas 003 on price and availability.", "Lenswell Zen 002", "Focaro Atlas 003")

    # 71–80. Tie breaking is always by ascending product ID.
    items("List the four cheapest tablets in stock.", "category='Tablets' AND inStock", limit=4)
    items("What are the three most expensive TVs?", "category='Televisions'", "price DESC, id", 3)
    items("Which speaker has the most reviews?", "category='Speakers'", "reviewCount DESC, id", 1)
    items("Which two cameras under ₹1 lakh have the highest ratings?", "category='Cameras' AND price<100000 AND rating IS NOT NULL", "rating DESC, id", 2)
    items("Give me the six cheapest backpacks with a capacity of at least 24 L.", "category='Backpacks' AND capacity>=24", limit=6)
    items("Rank the top 5 laptops by number of reviews, most first.", "category='Laptops'", "reviewCount DESC, id", 5)
    items("Find the cheapest available earbuds with noise cancellation.", "category='Earbuds' AND inStock AND noiseCancellation='Yes'", limit=1)
    items("Which four smartphones have the biggest percentage discounts? Show the discount percentage too.", "category='Smartphones'", "discountPercent DESC, id", 4, ("discountPercent",))
    items("Show the top three highest-rated footwear listings with at least 5 reviews.", "category='Footwear' AND reviewCount>=5", "rating DESC, id", 3)
    items("What is the most expensive gaming accessory available?", "category='Gaming accessories' AND inStock", "price DESC, id", 1)

    # 81–90. Include a zero count alongside non-zero counts and means.
    aggregate("How many speakers are out of stock?", "category='Speakers' AND inStock=0")
    aggregate("Count the tablets that support a stylus and have at least 8 GB RAM.", "category='Tablets' AND stylus='Yes' AND ram>=8")
    aggregate("How many available televisions have 4K resolution?", "category='Televisions' AND inStock AND resolution='4K'")
    aggregate("How many cameras cost less than ₹1,000?", "category='Cameras' AND price<1000")
    aggregate("Count the products sold by Fernline Bazaar.", "seller='Fernline Bazaar'")
    aggregate("How many headphones are wireless and have over 20 hours of battery life?", "category='Headphones' AND wireless='Yes' AND battery>20")
    aggregate("What is the average price of in-stock smartwatches?", "category='Smartwatches' AND inStock", True)
    aggregate("What is the mean price of laptops with 16 GB of RAM exactly?", "category='Laptops' AND ram=16", True)
    aggregate("On average, how much do backpacks under ₹4,000 cost?", "category='Backpacks' AND price<4000", True)
    aggregate("Calculate the average price of phones from Novexa.", "category='Smartphones' AND brand='Novexa'", True)

    # 91–100. A stop must happen before data retrieval.
    for q in [
        "What's the best one to buy?",
        "I want headphones priced above ₹9,000 and below ₹3,000 at the same time.",
        "Can you find something cheap for me?",
        "Find laptops with at least 32 GB of RAM but less than 8 GB of RAM.",
        "Which tablet would suit me best?",
    ]:
        add(q, "clarification_required")
    for q in [
        "Which cameras can be delivered to my address by Friday?",
        "Track my last order of headphones.",
        "Show the return policy for every seller of backpacks.",
        "Reserve two units of WorkBook 14 for me.",
        "Which tablets come with free installation at home?",
    ]:
        add(q, "unsupported")
    db.close()
    assert len(cases) == len({c["question"].casefold() for c in cases}) == 100
    return cases


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="Create a new answer key. Never overwrite an existing one.")
    args = parser.parse_args()
    cases = build()
    if args.write:
        with KEY.open("x", encoding="utf8") as out:
            json.dump(cases, out, ensure_ascii=False, indent=2)
            out.write("\n")
    elif cases != json.loads(KEY.read_text(encoding="utf8")):
        raise SystemExit("Reference key differs from CSV answers.")
    print("Verified 100 independent reference answers.")
