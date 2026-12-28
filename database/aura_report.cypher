// Run one statement at a time in Neo4j Query. These are fixed report queries.
// Node inventory
MATCH (n)
RETURN labels(n)[0] AS label, count(*) AS total ORDER BY label;

// Directed relationships
MATCH (:Product)-[r]->(n)
RETURN type(r) AS kind, labels(n)[0] AS target, count(*) AS total ORDER BY kind;

// Product availability and missing ratings
MATCH (p:Product)
RETURN count(CASE WHEN p.inStock THEN 1 END) AS available,
       count(*) - count(p.rating) AS unrated;

// Graph view of one product and its descriptive neighbors
MATCH (p:Product {id: 'P0211'})-[edge]->(n)
WHERE NOT n:Review
RETURN p, edge, n ORDER BY n.id;

// Reviews by star rating
MATCH (:Product {id: 'P0211'})-[:HAS_REVIEW]->(r:Review)
RETURN r.rating AS stars, count(*) AS cnt ORDER BY stars DESC;

// Graph view of verified negative reviews
MATCH (p:Product {id: 'P0211'})-[edge:HAS_REVIEW]->(r:Review)
WHERE r.verifiedPurchase = true AND r.rating <= 2
RETURN p, edge, r ORDER BY r.id;

// Search example Q16
MATCH (p:Product)-[:IN_CATEGORY]->(c:Category)
WHERE c.name = 'Headphones' AND p.inStock = true AND p.price < 5000
  AND p.rating >= 4 AND p.reviewCount >= 100
RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.inStock AS inStock
ORDER BY priceINR ASC, id ASC LIMIT 100;
