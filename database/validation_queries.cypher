// inventory
MATCH (n)
RETURN count(n) AS nodes;

// nodes
MATCH (n)
RETURN labels(n) AS labels, properties(n) AS props;

// edges
MATCH (p)-[r]->(n)
RETURN p.id AS source, type(r) AS kind, n.id AS target, properties(r) AS props;

// aggregates
MATCH (p:Product)
OPTIONAL MATCH (p)-[:HAS_REVIEW]->(r:Review)
WITH p, count(r) AS n, sum(r.rating) AS total
WHERE p.reviewCount <> n OR (n = 0 AND p.rating IS NOT NULL)
   OR (n > 0 AND (p.rating IS NULL OR p.rating <> round(1.0 * total / n, 1, 'HALF_UP')))
RETURN p.id AS mismatch LIMIT 1;

// constraints
SHOW CONSTRAINTS YIELD type, entityType, labelsOrTypes, properties
WHERE entityType = 'NODE' AND type IN ['UNIQUENESS', 'NODE_PROPERTY_UNIQUENESS']
RETURN labelsOrTypes, properties;

// indexes
SHOW INDEXES YIELD type, entityType, labelsOrTypes, properties, state
WHERE entityType = 'NODE' AND type = 'RANGE'
RETURN labelsOrTypes, properties, state;
