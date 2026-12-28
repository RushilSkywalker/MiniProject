# GraphQuery synthetic catalog

**Phase 2 · VTU mini project**

The catalog contains 1,000 fictional listings and 10,000 individual reviews. Its purpose is to test whether a product search preserves a shopper’s requirements. All prices are in Indian rupees. The stock flags, ratings and purchase verification flags are simulated.

[Browse the products](../dataset/products.csv) · [Read the reviews](../dataset/reviews.csv) · [Open the complete JSON](../dataset/dataset.json) · [See the search tests](../tests/test_dataset.py)

## A two-minute review

Start with the first five rows of the product file. Ask “Which phones under ₹30,000 have at least 8 GB RAM, a rating above 4.2 and more than 500 reviews?”

| Product | Price | RAM | Stars | Reviews | Decision |
| --- | ---: | ---: | ---: | ---: | --- |
| P0001 · Novexa Arc 8 | ₹29,999 | 8 GB | 4.3 | 501 | Matches all four conditions |
| P0002 · Orivox Arc 8 | ₹30,000 | 8 GB | 4.3 | 501 | Exactly at the excluded price |
| P0003 · Lunavo Arc 6 | ₹29,999 | 6 GB | 4.3 | 501 | Insufficient RAM |
| P0004 · Veltara Arc 8 | ₹29,999 | 8 GB | 4.2 | 501 | Exactly at the excluded rating |
| P0005 · Novexa Arc Lite | ₹29,999 | 8 GB | 4.3 | 500 | Exactly at the excluded review count |

Only Novexa Arc 8 qualifies in the full default dataset. Changing “under” to “up to” also admits Orivox Arc 8. This gives the team an example where changing one word changes the correct answer.

Next, filter the reviews file to product `P0211` (SoundWave Pro). It has 240 reviews and a 4.6 average. Filtering to verified purchases with one or two stars leaves 13 reviews. This distinction matters when a shopper asks for complaints about a highly rated product.

The website still runs its separate eight-product demo. These examples describe the exported data. [Phase 3](PHASE_3_DATABASE.md) verified the local graph import. Live English translation and the larger evaluation are later phases.

## How the data was made

1. **Set category rules.** [Catalog definitions](../scripts/catalog.py) specify category sizes, compatible brands, warranty options, price bands and valid specification combinations. One listing has one seller, brand and primary category. There are 50 fictional brands and 30 fictional sellers across ten cities.
2. **Build listings.** The [generator](../scripts/generate_dataset.py) uses the seed `2026`. It rotates brands and product profiles, samples valid details and assigns stock and seller information. It reserves 21 listings for familiar demo names, price endpoints, rating thresholds and ties. One additional listing per category deliberately has no reviews.
3. **Represent features.** Reuse a feature for every occurrence of a key and value pair. For example, 8 GB RAM and 8 inches of screen size have different keys and units. A listing has one value for each applicable key. Numeric filters use the value and unit fields.
4. **Allocate reviews.** Reserve counts for the boundary cases. Give each other rated product at least one review and distribute the remaining reviews using unequal popularity weights. The five phone examples intentionally account for 2,504 reviews. This makes the threshold tests possible with a total budget of 10,000 reviews.
5. **Generate review content.** Draw star scores from different satisfaction distributions. For the boundary cases, distribute individual star scores to reach the intended mean. [Review templates](../scripts/review_text.py) combine category-specific situations and feedback with rating-appropriate titles. A simulated purchase flag is true approximately 80% of the time. SoundWave Pro includes at least one verified negative review by design.
6. **Recalculate and verify.** Calculate each listing’s public rating and review count from every linked review, including unverified ones. Validate the records, write both formats and read them back to compare all values.

This approach avoids collecting personal data and gives repeatable answers for classroom demonstrations. The distributions reflect design choices. Repeated wording, deliberately popular products and invented stock make these data unsuitable for market research or claims about real customers.

## Files and field definitions

All CSV files are UTF-8 with a header row. IDs are strings. Booleans are `true` or `false`. Blank fields represent JSON `null`. The JSON file contains a `metadata` object with `synthetic`, `currency`, `seed` and `scale`, followed by seven arrays named after the CSV files.

| File | Rows | Fields |
| --- | ---: | --- |
| [categories.csv](../dataset/categories.csv) | 15 | `id` and unique category `name` |
| [brands.csv](../dataset/brands.csv) | 50 | `id`, `name`, `categoryId` for the category that the brand supplies |
| [sellers.csv](../dataset/sellers.csv) | 30 | `id`, `name`, `city`, simulated seller `rating` out of 5, independent of product reviews |
| [products.csv](../dataset/products.csv) | 1,000 | `id`, `name`, `categoryId`, `brandId`, `sellerId`, `originalPrice`, `price`, `discountPercent`, `rating`, `reviewCount`, `inStock`, `warrantyMonths`, `description` |
| [features.csv](../dataset/features.csv) | 234 | `id`, machine-readable `key`, display `name`, and either `numberValue` with `unit` or `textValue` |
| [reviews.csv](../dataset/reviews.csv) | 10,000 | `id`, `productId`, integer `rating` from 1 to 5, `title`, `text`, `verifiedPurchase` |
| [product_features.csv](../dataset/product_features.csv) | 4,338 | Unique pair of `productId` and `featureId` for each assigned specification |

- **Prices.** `price` is the current whole-rupee selling price. `discountPercent` is `100 × (originalPrice − price) / originalPrice`, rounded to two decimal places.
- **Ratings.** Use the arithmetic mean rounded to one decimal place, with halves rounded up. An unrated product has zero reviews and a null average. Rank by the stored rating and break ties by ascending product ID. Individual scores of 1–2 are negative, 3 neutral and 4–5 positive.
- **Units.** RAM and storage use GB, screen and compartment sizes use inches, capacity uses litres and battery life uses hours. Shoe sizes follow the UK scale. Feature flags such as `gps` and `noiseCancellation` use the text values `Yes` and `No`. Missing keys are inapplicable or unknown.
- **Stock.** Apply the stock condition when a question requests availability. By default a product search may include out-of-stock listings. Filter by current price and count distinct listing IDs before ranking or computing aggregate results.

## Relationship mapping for Phase 3

| Directed relationship | Join to use | Links |
| --- | --- | ---: |
| Product → IN_CATEGORY → Category | `products.categoryId = categories.id` | 1,000 |
| Product → MANUFACTURED_BY → Brand | `products.brandId = brands.id` | 1,000 |
| Product → SOLD_BY → Seller | `products.sellerId = sellers.id` | 1,000 |
| Product → HAS_FEATURE → Feature | Join the two IDs in `product_features` to the corresponding tables | 4,338 |
| Product → HAS_REVIEW → Review | `products.id = reviews.productId` | 10,000 |

The six entity tables represent **11,329 nodes** and the joins represent **17,338 relationships**. The brand category field checks consistency. The junction table represents relationships only. The Phase 3 guide explains the import.

## Distribution of the default export

| Category | Listings | In stock | Reviews | Selling prices in INR |
| --- | ---: | ---: | ---: | ---: |
| Smartphones | 110 | 96 | 3,047 | 7,599–84,899 |
| Laptops | 100 | 86 | 1,220 | 26,299–153,099 |
| Headphones | 90 | 80 | 1,450 | 699–24,299 |
| Earbuds | 70 | 66 | 699 | 899–13,899 |
| Smartwatches | 70 | 62 | 390 | 1,599–24,499 |
| Televisions | 60 | 54 | 328 | 10,599–179,799 |
| Cameras | 55 | 53 | 403 | 16,899–231,399 |
| Gaming accessories | 60 | 52 | 285 | 999–31,099 |
| Computer accessories | 70 | 63 | 455 | 399–10,499 |
| Tablets | 55 | 48 | 296 | 7,999–73,699 |
| Speakers | 55 | 51 | 298 | 999–32,699 |
| Home appliances | 65 | 58 | 411 | 899–21,699 |
| Footwear | 50 | 45 | 251 | 899–10,399 |
| Backpacks | 45 | 41 | 245 | 499–6,899 |
| Fitness equipment | 45 | 39 | 222 | 399–6,399 |
| **Total** | **1,000** | **894** | **10,000** | **399–231,399** |

There are 106 out-of-stock products and 15 unrated listings. Of 10,000 reviews, 8,022 carry the verified-purchase flag. The star counts are 423 one-star, 615 two-star, 1,259 three-star, 2,624 four-star and 5,079 five-star reviews.

## Reproduction and validation

Run from the repository root using Python 3.9 or later. The scripts use the standard library. The default files were checked with Python 3.9.6. Use the same interpreter and script versions to reproduce exact bytes.

```sh
# Check the saved export and run all offline tests without overwriting data.
python3 scripts/validate_dataset.py
python3 tests/test_dataset.py

# Regenerate the eight default files in dataset/.
python3 scripts/generate_dataset.py

# Generate and validate a separate 2,000-product, 20,000-review experiment.
python3 scripts/generate_dataset.py --seed 17 --scale 2 --output /tmp/graphquery-large
python3 scripts/validate_dataset.py --scale 2 --input /tmp/graphquery-large
```

The scale multiplies category sizes and total reviews. It keeps the same brand and seller lists. The number of distinct features can vary. The search tests use the default export, so keep alternate datasets in a separate directory.

### Validation results

The [validator](../scripts/validate_dataset.py) checked all seven CSV files against JSON, including column order, types, required fields, IDs, links, product profiles, prices, discounts, stock states, warranty options, units, unique review text and every review aggregate. All checks passed.

The [offline tests](../tests/test_dataset.py) passed all 22 tests. Four cover reproduction, scaling, a modified CSV and 20 invalid-record scenarios. The other 18 use Python filters over the saved records to establish reference answers. They do not test language-model accuracy or Neo4j execution.

| # | Search | Expected result |
| ---: | --- | --- |
| 1 | Phones under ₹30,000 with at least 8 GB RAM | 40 |
| 2 | Same, above 4.2 stars with over 500 reviews | P0001 only. Including ₹30,000 adds P0002. |
| 3 | Laptops between ₹50,000 and ₹80,000 rated above 4.5 | 12, including both price endpoints |
| 4 | Laptops in that range with an SSD and at least 16 GB RAM | 23 |
| 5 | Noise-cancelling headphones with over 100 reviews | SoundWave Pro and QuietStudio Max |
| 6 | Five cheapest GPS smartwatches | P0432, P0397, P0402, P0426, P0413 |
| 7 | Discounts above 30% | 261 listings |
| 8 | Verified negative reviews for SoundWave Pro | 13 reviews |
| 9 | Five cheapest wireless headphones with noise cancellation | P0234, P0263, P0277, P0287, P0282 |
| 10 | Highest-rated smartwatch under ₹10,000 | Wristova Mile |
| 11 | In-stock SSD laptop count | 71 |
| 12 | Available headphones under ₹500 | Empty list |
| 13 | Count of tablets with 64 GB RAM | One count equal to zero |
| 14 | Waterproof backpacks from 30 L with a laptop pocket of at least 16 inches | 5 |
| 15 | Average television price | ₹63,150.67 |
| 16 | In-stock headphones under ₹5,000 with at least 4 stars and 100 reviews | BeatLite Air and SoundWave Pro |
| 17 | Novexa phones from Fernline Bazaar with a warranty of at least one year | P0001 |
| 18 | Compare WorkBook 14 with CreatorBook 15 | Both have 16 GB RAM. WorkBook costs ₹54,999 with 512 GB storage. CreatorBook costs ₹68,999 with 1,024 GB. |

## Questions for the viva

**Why use synthetic data?** It lets us create and repeat difficult cases, including two listings on opposite sides of a strict price limit. Real-world evaluation would need an independently sourced catalog.

**How do you keep ratings consistent?** The generator creates review records first and derives each average. The validator groups them independently and checks both the count and the rounded mean.

**Why keep a separate feature table?** Many listings share specifications. A shared record for 8 GB RAM can connect to many products, while its numeric field supports comparisons such as “at least 8 GB.”

**Why do review counts vary so much?** The dataset deliberately includes a few popular listings, a long tail of less-reviewed products and unrated products. This helps distinguish popularity from high average ratings.

**Does passing these tests prove the AI translates correctly?** No. These tests supply known answers. The later evaluation will compare live answers with reference results and measure errors and latency.

**What would change with real data?** A new import would map retailer fields to these IDs and units, reconcile duplicate listings and check review coverage before calculating summaries.
