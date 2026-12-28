"""Compute the Phase 7 key from CSV before using the live endpoint."""
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from phase6.references import database, ROOT

KEY = ROOT / "evaluation" / "phase7.json"


def build():
    db = database()
    fixtures = []

    def add(question, kind, **kwargs):
        fixtures.append(dict(id=f"T{len(fixtures)+1:02}", question=question,
                             expected=dict(kind=kind, **kwargs)))

    def listings(question, where, limit=100, order="price, id"):
        rows = db.execute(f"SELECT * FROM catalog WHERE {where} ORDER BY {order} LIMIT ?", (limit,))
        wanted = [dict(id=r["id"], product=r["name"], priceINR=r["price"], stars=r["rating"],
                       reviewCount=r["reviewCount"], inStock=bool(r["inStock"])) for r in rows]
        add(question, "products", rows=wanted, limit=limit)

    listings("What are the two cheapest smartphones from Veltara?", "category='Smartphones' AND brand='Veltara'", 2)
    listings("Show wireless noise-cancelling headphones priced below ₹7,500.", "category='Headphones' AND wireless='Yes' AND noiseCancellation='Yes' AND price<7500")
    listings("I need a tablet under ₹25k with at least 6 GB RAM and 64 GB storage or more.", "category='Tablets' AND ram>=6 AND storage>=64 AND price<25000")
    listings("Which laptops cost exactly ₹50,000?", "category='Laptops' AND price=50000")
    listings("List cameras costing up to ₹75,000 with at least 24 megapixels.", "category='Cameras' AND price<=75000 AND megapixels>=24")
    listings("Show available speakers rated at least 4 stars and priced below INR 15000.", "category='Speakers' AND rating>=4 AND inStock=1 AND price<15000")
    listings("Which earbuds have an IPX4 water resistance rating and at least 6 hours of battery life?", "category='Earbuds' AND water='IPX4' AND battery>=6")
    listings("Which three available laptops have the highest ratings among those with at least 12 reviews?", "category='Laptops' AND inStock=1 AND reviewCount>=12",3,"rating DESC, id")
    listings("Find smartwatches under ₹12,000 that have GPS and heart rate monitoring.", "category='Smartwatches' AND price<12000 AND gps='Yes' AND heartRate='Yes'")
    listings("I want a waterproof backpack between 20 and 35 litres for less than ₹4k.", "category='Backpacks' AND waterproof='Yes' AND capacity BETWEEN 20 AND 35 AND price<4000")
    listings("Find the cheapest 4K television with a refresh rate of at least 100 Hz.", "category='Televisions' AND resolution='4K' AND refresh>=100",1)
    listings("Show me kettlebells weighing exactly 10 kg.", "category='Fitness equipment' AND kind='Kettlebell' AND weight=10")
    listings("Find in-stock tablets discounted by 20% or more.", "category='Tablets' AND inStock=1 AND discountPercent>=20")
    listings("Show cameras for under ₹800.", "category='Cameras' AND price<800")
    for q,expr,where,kind in [
        ("How many in-stock headphones have a rating of at least 4.5 stars?", "count(*)", "category='Headphones' AND inStock AND rating>=4.5","count"),
        ("What's the average price of all earbuds from Auralyn?", "avg(price)", "category='Earbuds' AND brand='Auralyn'","average"),
    ]:
        add(q, kind, value=db.execute(f"SELECT {expr} FROM catalog WHERE {where}").fetchone()[0])
    rows = db.execute("SELECT * FROM catalog WHERE name IN ('WorkBook Edge','CreatorBook 15') ORDER BY id")
    add("Compare CreatorBook 15 with WorkBook Edge on price, RAM and storage.", "comparison", rows=[
        dict(id=r["id"],product=r["name"],priceINR=r["price"],stars=r["rating"],reviewCount=r["reviewCount"],
             inStock=bool(r["inStock"]),ramGB=r["ram"],storageGB=r["storage"]) for r in rows])
    reviews = db.execute("""SELECT r.* FROM reviews r JOIN products p ON p.id=r.productId
       WHERE p.name='SoundWave Mini' AND r.verifiedPurchase=1 AND r.rating=3 ORDER BY r.id""")
    add("Show verified neutral reviews of SoundWave Mini.", "reviews", limit=100,
        rows=[dict(id=r["id"],title=r["title"],feedback=r["text"],stars=r["rating"],verified=True) for r in reviews])
    add("I need a camera under ₹20,000 but also above ₹60,000.", "clarification_required")
    add("How long would it take to deliver a smartwatch to Bengaluru?", "unsupported")
    db.close()
    earlier = {r["question"] for r in json.loads((ROOT/"evaluation/questions.json").read_text())}
    earlier.update(r["question"] for r in json.loads((ROOT/"docs/phase5-results.json").read_text())["run"])
    assert len(set(r["question"] for r in fixtures) - earlier) == len(fixtures) == 20
    return fixtures


if __name__ == "__main__":
    data = build()
    if sys.argv[1:] == ["--create"]:
        with KEY.open("x",encoding="utf-8") as f:
            json.dump(data,f,indent=2,ensure_ascii=False)
            f.write("\n")
    if data != json.loads(KEY.read_text(encoding="utf-8")):
        raise SystemExit("Expected answers differ from CSV export")
    print("Verified 20 distinct Phase 7 questions and expected answers.")
