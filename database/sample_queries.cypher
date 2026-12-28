// Q01 Which smartphones under ₹30,000 have at least 8 GB RAM?
MATCH (c:Category)<-[:IN_CATEGORY]-(p:Product)-[:HAS_FEATURE]->(f:Feature)
WHERE c.name = $category AND p.price < $price AND f.key = $key AND f.numberValue >= $ram
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q02 Which phones under ₹30k have at least 8 GB RAM, above 4.2 stars and over 500 reviews?
MATCH (p:Product)
WHERE p.categoryName = $category AND p.price < $price AND p.ramGB >= $ram
  AND p.rating > $rating AND p.reviewCount > $reviews
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q03 Which laptops between ₹50k and ₹80k are rated above 4.5?
MATCH (c:Category)<-[:IN_CATEGORY]-(p:Product)
WHERE c.name = $category AND p.price >= $low AND p.price <= $high AND p.rating > $rating
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q04 Which laptops between ₹50k and ₹80k have at least 16 GB RAM and an SSD?
MATCH (c:Category)<-[:IN_CATEGORY]-(p:Product)-[:HAS_FEATURE]->(f:Feature)
WHERE c.name = $category AND p.price >= $low AND p.price <= $high
  AND p.ramGB >= $ram AND f.key = $key AND f.textValue = $drive
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q05 Which headphones with noise cancellation have over 100 reviews?
MATCH (c:Category)<-[:IN_CATEGORY]-(p:Product)-[:HAS_FEATURE]->(f:Feature)
WHERE c.name = $category AND f.name = $feature AND p.reviewCount > $reviews
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q06 What are the five cheapest smartwatches with GPS?
MATCH (c:Category)<-[:IN_CATEGORY]-(p:Product)-[:HAS_FEATURE]->(f:Feature)
WHERE c.name = $category AND f.name = $feature
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q07 How many products have discounts above 30%?
MATCH (p:Product)
WHERE p.discountPercent > $discount
RETURN count(p) AS total
LIMIT $limit;

// Q08 Show verified negative reviews for SoundWave Pro.
MATCH (p:Product)-[:HAS_REVIEW]->(r:Review)
WHERE p.name = $name AND r.verifiedPurchase = $verified AND r.rating <= $stars
RETURN r.id AS id, r.title AS title, r.text AS feedback, r.rating AS stars, r.verifiedPurchase AS verified
ORDER BY id ASC
LIMIT $limit;

// Q09 Find the five cheapest wireless headphones with noise cancellation.
MATCH (a:Feature)<-[:HAS_FEATURE]-(p:Product)-[:HAS_FEATURE]->(b:Feature)
WHERE p.categoryName = $category AND a.name = $wireless AND b.name = $anc
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q10 What is the highest-rated smartwatch under ₹10,000?
MATCH (p:Product)-[:IN_CATEGORY]->(c:Category)
WHERE c.name = $category AND p.price < $price AND p.reviewCount >= $minimum
RETURN p.id AS id, p.name AS product, p.rating AS stars, p.price AS priceINR
ORDER BY stars DESC, id ASC
LIMIT $limit;

// Q11 How many in-stock laptops have an SSD?
MATCH (c:Category)<-[:IN_CATEGORY]-(p:Product)-[:HAS_FEATURE]->(f:Feature)
WHERE c.name = $category AND p.inStock = $available AND f.key = $key AND f.textValue = $drive
RETURN count(DISTINCT p) AS total
LIMIT $limit;

// Q12 Find in-stock headphones under ₹500.
MATCH (p:Product)-[:IN_CATEGORY]->(c:Category)
WHERE c.name = $category AND p.inStock = $available AND p.price < $price
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q13 How many tablets have 64 GB RAM?
MATCH (p:Product)
WHERE p.categoryName = $category AND p.ramGB = $ram
RETURN count(p) AS total
LIMIT $limit;

// Q14 Find waterproof backpacks of at least 30 L with a laptop compartment of at least 16 inches.
MATCH (a:Feature)<-[:HAS_FEATURE]-(p:Product)-[:HAS_FEATURE]->(b:Feature)
WHERE p.categoryName = $category AND p.capacityL >= $litres
  AND a.key = $pocket AND a.numberValue >= $inches AND b.name = $waterproof
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q15 What is the average price of a television?
MATCH (p:Product)-[:IN_CATEGORY]->(c:Category)
WHERE c.name = $category
RETURN avg(p.price) AS averageINR
LIMIT $limit;

// Q16 Find in-stock headphones under ₹5,000 with at least 4 stars and at least 100 reviews.
MATCH (p:Product)-[:IN_CATEGORY]->(c:Category)
WHERE c.name = $category AND p.inStock = $available AND p.price < $price
  AND p.rating >= $stars AND p.reviewCount >= $reviews
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q17 Which Novexa phones sold by Fernline Bazaar have at least a one-year warranty?
MATCH (b:Brand)<-[:MANUFACTURED_BY]-(p:Product)-[:SOLD_BY]->(s:Seller)
WHERE b.name = $brand AND s.name = $seller AND p.categoryName = $category AND p.warrantyMonths >= $months
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;

// Q18 Compare the price, RAM and storage of WorkBook 14 and CreatorBook 15.
MATCH (p:Product)
WHERE p.name IN $names
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.ramGB AS ramGB, p.storageGB AS storageGB
ORDER BY id ASC
LIMIT $limit;

// Q19 Which phones up to ₹30k have at least 8 GB RAM, above 4.2 stars and over 500 reviews?
MATCH (p:Product)
WHERE p.categoryName = $category AND p.price <= $price AND p.ramGB >= $ram
  AND p.rating > $rating AND p.reviewCount > $reviews
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC
LIMIT $limit;
