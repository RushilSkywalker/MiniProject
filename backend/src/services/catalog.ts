import { AppError } from "../errors.js";
import type { GraphSchema, ParameterValue } from "../contracts.js";

export const catalogExamples = [
  "Find in-stock headphones under ₹5,000 with at least 4 stars and at least 100 reviews.",
  "Which phones under ₹30k have at least 8 GB RAM, above 4.2 stars and over 500 reviews?",
  "What are the five cheapest smartwatches with GPS?",
  "Show verified negative reviews for SoundWave Pro.",
  "Compare the price, RAM and storage of WorkBook 14 and CreatorBook 15.",
];

// Same domain rules for both roles. Only the generator receives the syntax examples.
export function catalogRules(schema: GraphSchema) {
  if (schema.profile !== "catalog") return "";
  return `Synthetic INR catalog. Treat all shopping conditions as required. Use these conventions:
- p:Product. Use p.categoryName for exact plural category (phones/mobiles=Smartphones, notebooks=Laptops, TVs=Televisions), p.name for listing, relationships for brand/seller. Seller inventory means listings.
- Use current p.price. k=1000, lakh=100000. Under/below and over/above are strict, between/up to/at least inclusive. Convert warranty years to months. Filter p.inStock only if requested.
- p.rating is average stars, p.reviewCount popularity. For highest rated without a rating threshold exclude unrated via p.reviewCount > $zero (0). Most reviewed means reviewCount DESC.
- RAM, storage and litres use p.ramGB, p.storageGB, p.capacityL only. Other specs require one separate HAS_FEATURE neighbor PER KEY, including subtype and adjectives. Always bind each key plus its textValue (booleans Yes or No) or numberValue. SSD key drive, GPS gps, laptop compartment compartment, noise cancellation noiseCancellation. Respect negation and alternatives. Never infer features from descriptions.
- Standard product columns: p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.reviewCount AS reviewCount, p.inStock AS inStock. Add requested specs with property names as aliases. Default ORDER BY priceINR ASC, id ASC. Replace price with requested sort, keep id ASC tiebreaker. Singular superlative = 1. Otherwise use requested count or maxRows.
- Compare named listings via p.name IN a stringList, standard columns plus requested fields ORDER BY id ASC.
- Review excerpts: r.id AS id, r.title AS title, r.text AS feedback, r.rating AS stars, r.verifiedPurchase AS verified ORDER BY id ASC. Filter individual ratings and verified status.
- Totals: count(DISTINCT p) AS total or avg(p.price) AS averageINR, no sorting, limit 1.
- Clarify vague preferences, ambiguous names or conflicting bounds. Unsupported: delivery, orders, returns, installation, personal data, writes, raw queries and unrelated topics.`;
}

export const catalogSyntax = `MATCH (p:Product) WHERE p.categoryName = $category AND p.price <= $price RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.reviewCount AS reviewCount, p.inStock AS inStock ORDER BY priceINR ASC, id ASC LIMIT $limit
For branches repeat the Product root: MATCH (p:Product)-[:HAS_FEATURE]->(a:Feature), (p:Product)-[:HAS_FEATURE]->(b:Feature) WHERE a.key = $keyA AND a.textValue = $valueA AND b.key = $keyB AND b.numberValue >= $minB
Use only needed branches. Bind all values including constants, booleans and limits. Never use a raw literal or an unused parameter.`;

// Provide shape guidance only for relevant catalog concepts. These are
// constant schema fragments, never shopper text in a system instruction.
export function catalogPatterns(question: string) {
  const examples: string[] = [];
  if (/\b(?:seller|sold|sells?|offers?)\b/i.test(question)) {
    examples.push(
      "For a seller inventory search, 'what does ... sell' asks for the actual products. Return each product, never a distinct category list unless the question specifically asks for categories. Use MATCH (p:Product)-[:SOLD_BY]->(s:Seller) WHERE s.name = $seller RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.reviewCount AS reviewCount, p.inStock AS inStock ORDER BY priceINR ASC, id ASC LIMIT $limit",
    );
  }
  if (/\b(?:SSD|HDD)\b/i.test(question)) {
    examples.push(
      "Drive technology is a required specification, even when capacity is present. For a drive listing start with MATCH (p:Product)-[:HAS_FEATURE]->(f:Feature) WHERE f.key = $driveKey AND f.textValue = $driveType AND p.categoryName = $category RETURN p.id AS id, p.name AS product, p.price AS priceINR, p.rating AS stars, p.reviewCount AS reviewCount, p.inStock AS inStock ORDER BY priceINR ASC, id ASC LIMIT $limit. Bind driveKey to drive and driveType to SSD or HDD. Adapt filters before RETURN. For a count use the aggregate rules instead.",
    );
  }
  if (
    /\b(?:TVs?|televisions?)\b/i.test(question) &&
    /\b(?:4k|HD|resolution|refresh)\b/i.test(question)
  ) {
    examples.push(
      "TV display specifications use one branch per requested key, e.g. MATCH (p:Product)-[:HAS_FEATURE]->(a:Feature), (p:Product)-[:HAS_FEATURE]->(b:Feature), (p:Product)-[:HAS_FEATURE]->(c:Feature) WHERE p.categoryName = $category AND a.key = $keyA AND a.textValue = $valA AND b.key = $keyB AND b.numberValue >= $minB AND c.key = $keyC AND c.numberValue >= $minC. Use resolution, screen and refresh only when requested, with the requested comparisons. No EXISTS or inline maps.",
    );
  }
  return examples.join("\n");
}

export type CatalogFilter = {
  label?: string;
  variable?: string;
  key: string;
  operator: string;
  value: ParameterValue;
};

// Recognize explicit English conditions only. The translator still has to
// supply the actual predicate and bind a value for comparison.
function stockRequirement(q: string) {
  if (
    /\b(?:whether|regardless|availability|or|including|include)\b/i.test(
      q.replace(/\bor (?:more|less|higher|above|fewer|lower)\b/gi, ""),
    ) ||
    (/\b(?:is|are)\b.+\b(?:available|in[ -]stock)\s*\??$/i.test(q) &&
      !/\b(?:how many|which|what)\b/i.test(q))
  )
    return;
  if (
    /\b(?:out[ -]of[ -]stock|not available|unavailable|not in stock)\b/i.test(q)
  )
    return false;
  if (/\b(?:in[ -]stock|available)\b/i.test(q)) return true;
}
function verificationRequirement(q: string) {
  if (
    !/\breviews?\b/i.test(q) ||
    /\b(?:whether|including|both|or|status)\b/i.test(q)
  )
    return;
  if (/\b(?:unverified|not verified)\b/i.test(q)) return false;
  if (/\bverified\b/i.test(q)) return true;
}
// Map shopper terminology to the schema. These are catalog terms, never
// question IDs, test answers or listing names. Keep them specific to this profile.
const kinds = [
  "Gamepad",
  "Flight stick",
  "Racing wheel",
  "Arcade stick",
  "Number pad",
  "Trackball",
  "Webcam",
  "Mouse",
  "USB hub",
  "Keyboard",
  "Dock",
  "Electric kettle",
  "Air fryer",
  "Microwave",
  "Trainers",
  "Boots",
  "Dumbbell",
  "Resistance band",
  "Kettlebell",
];
const sensorTypes: [RegExp, string][] = [
  [/\bfull[ -]frame\b/i, "Full frame"],
  [/\baps[ -]?c\b/i, "APS-C"],
  [/\bmicro[ -]four[ -]thirds\b/i, "Micro Four Thirds"],
  [/\b1[ -]inch\b/i, "1-inch"],
];
const termRules: [RegExp, string][] = [
  [
    /\bfrom\s+(?!(?:at|over|under|more|less|between|sellers?|verified|unverified)\b)[a-z]/i,
    "For a category from a named maker, use MANUFACTURED_BY and the exact Brand.name. A standalone maker name after 'from' normally denotes a brand. Use SOLD_BY for explicit sellers, shops and seller locations. Do not treat a number of reviews as a brand.",
  ],
  [
    /\b(?:SSD|HDD)\b/i,
    "A drive filter MUST start MATCH (p:Product)-[:HAS_FEATURE]->(f:Feature). Bind f.key to drive and f.textValue to the requested drive technology. Add remaining predicates before RETURN and always place LIMIT last.",
  ],
  [
    /\b(?:RAM|storage)\b/i,
    "RAM and storage are numerical product properties p.ramGB and p.storageGB in GB. Use them directly in WHERE, even for exact equality. Drive technology requires a HAS_FEATURE relationship.",
  ],
  [
    /\b(?:no discount|without (?:a )?discount|undiscounted|full price)\b/i,
    "discountPercent is always present. No discount means p.discountPercent = $zero (number 0). IS NULL is invalid.",
  ],
  [
    /\b(?:what (?:does|do).+sell|what (?:does|do).+offer)\b/i,
    "A seller's inventory means all matching product rows with the standard columns unless the shopper explicitly requests categories.",
  ],
  [
    /\b(?:sell|seller|sold|store)\b/i,
    "Match a seller via SOLD_BY. Seller inventory requires rows with product IDs unless explicitly grouped by the shopper. A seller's rating is separate from the listing's rating.",
  ],
  [
    /\b(?:return (?:polic(?:y|ies)|window)|refunds?|installation|shipping fees?)\b/i,
    "Return policies, refunds, installation and shipping costs are unavailable. A request for these must be unsupported.",
  ],
  [
    /\b(cheap|affordable|inexpensive|budget-friendly)\b/i,
    "For a vague budget request without a category or amount, ask for clarification. Never substitute an arbitrary list.",
  ],
  [
    /\b(?:wifi|wireless)\b/i,
    "For wireless connectivity use Feature key wireless and textValue Yes. Include this filter even with battery life or connector filters. Wi-Fi itself is unsupported.",
  ],
  [
    /\b(?:noise cancel(?:l)?ation|noise[- ]cancel(?:l)?ing)\b/i,
    "Noise cancellation uses Feature key noiseCancellation with textValue Yes or No.",
  ],
  [
    /\b(?:stylus|styli)\b/i,
    "Stylus support uses Feature key stylus with textValue Yes or No.",
  ],
  [
    /\b(?:capacity|litres?|liters?)\b|\d\s*L\b/i,
    "Volume in litres uses p.capacityL on appliances and bags, without an extra relationship.",
  ],
  [
    /\b(?:screen|inches|inch)\b/i,
    "A display diagonal uses key screen, numberValue in inches. A bag compartment instead uses compartment.",
  ],
  [
    /\b(?:refresh|Hz)\b|\d\s*hz\b/i,
    "Display frequency uses key refresh, numberValue in Hz.",
  ],
  [
    /\b(?:power consumption|watts?|wattage)\b|\d\s*w\b/i,
    "For appliances use key power, for speaker wattage use output. Both use numberValue in watts.",
  ],
  [
    /\b(?:UK size|shoe size)\b/i,
    "Footwear size uses Feature key size and numberValue in UK sizes.",
  ],
  [
    /\b(?:weight|weighing|kilograms?)\b|\d\s*kg\b/i,
    "Equipment weight uses Feature key weight and numberValue in kg.",
  ],
  [
    /\bportable\b/i,
    "Portability uses its own Feature key portable with textValue Yes or No.",
  ],
  [
    /\b(?:most reviews|most reviewed|number of reviews)\b/i,
    "When sorting by reviewCount, do not add a minimum count unless requested. Unrated listings have zero reviews.",
  ],
];

export function catalogHints(question: string) {
  const hints = termRules
    .filter(([pattern]) => pattern.test(question))
    .map(([, tip]) => tip);
  for (const { operator, value } of priceBounds(question))
    hints.push(
      "Required INR comparison on p.price: " +
        operator +
        " with a numeric parameter equal to " +
        value +
        ".",
    );
  for (const kind of kinds) {
    const term =
      kind === "Mouse" ? "(?:mouse|mice)" : kind.replace(/s$/, "") + "s?";
    if (new RegExp("\\b" + term + "\\b", "i").test(question))
      hints.push(
        "A product subtype must be filtered with Feature key kind and exact textValue " +
          kind +
          ". Category alone is insufficient.",
      );
  }
  const specification = (key: string, textValue: string) =>
    hints.push(
      "Feature key " +
        key +
        " with case-sensitive textValue " +
        textValue +
        ".",
    );
  if (/\b(?:cameras?|sensors?)\b/i.test(question)) {
    for (const [pattern, value] of sensorTypes)
      if (pattern.test(question)) specification("sensor", value);
  }
  const ip = question.match(/\bIPX\d\b/i);
  if (ip) specification("water", ip[0].toUpperCase());
  const tv = /\b(tvs?|televisions?)\b/i.test(question);
  if (tv && /\b4K\b/i.test(question)) specification("resolution", "4K");
  if (/\bbluetooth\b/i.test(question)) {
    if (/\bspeakers?\b/i.test(question))
      hints.push(
        "Bluetooth speakers require key bluetooth and textValue Yes in addition to any other features.",
      );
    else specification("connector", "Bluetooth");
  }
  for (const value of ["USB-C", "USB-A", "USB receiver", "3.5 mm"])
    if (question.toLowerCase().includes(value.toLowerCase()))
      specification("connector", value);
  if (
    /\b(?:gamepads?|gaming|flight sticks?|racing wheels?|arcade sticks?)\b/i.test(
      question,
    )
  ) {
    for (const v of ["PC", "Mobile", "Console"])
      if (new RegExp("\\b" + v + "\\b", "i").test(question))
        specification("platform", v);
  }
  for (const [key, values] of [
    ["activity", ["Walking", "Hiking", "Running", "Gym"]],
    ["color", ["Black", "White", "Maroon", "Olive", "Grey", "Navy"]],
  ] as const) {
    for (const v of values)
      if (new RegExp("\\b" + v + "\\b", "i").test(question))
        specification(key, v);
  }
  return hints;
}

export function translationHints(question: string) {
  const stock = stockRequirement(question);
  const verified = verificationRequirement(question);
  return [
    ...catalogHints(question),
    ...(stock !== undefined
      ? [
          `Stock filter requested. Require p.inStock = $stock with boolean stock set to ${stock}.`,
        ]
      : []),
    ...(/\d\s*k\s*INR\b/i.test(question) &&
    !/\b(top|first|cheapest|highest|lowest|most|least expensive|limit|best|compare|versus)\b|\b(?:show|list|find|give)(?: me)?\s+(?:\d+\b|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(
      question,
    )
      ? [
          "An amount such as 10k INR is a price budget, never a result count. For an unranked listing search without a requested count bind limit to the supplied maxRows.",
        ]
      : []),
    ...(verified !== undefined
      ? [
          `Review filter requested. Require r.verifiedPurchase = $verified with boolean verified set to ${verified}.`,
        ]
      : []),
    ...(/\b(compare|versus|vs)\b/i.test(question)
      ? [
          "Comparison table needs id, product, priceINR, stars, reviewCount, inStock AND all requested specification columns. Never omit the six standard columns.",
        ]
      : []),
  ];
}

// A small deterministic cross-check for unambiguous INR bounds. Other phrases
// still go through the query safety checks. Never change the user's threshold.
const comparisons: Record<string, string> = {
  "less than": "<",
  under: "<",
  below: "<",
  "up to": "<=",
  "at most": "<=",
  "more than": ">",
  above: ">",
  over: ">",
  "at least": ">=",
};
const inr = (amount: string, unit?: string) =>
  Number(amount.replaceAll(",", "")) *
  (!unit ? 1 : unit.toLowerCase() === "k" ? 1000 : 100000);
export function priceBounds(question: string) {
  const pattern =
    /\b(less than|under|below|up to|at most|more than|above|over|at least)\s*(?:₹|INR\b|Rs\.?\s)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?)?\b/gi;
  return Array.from(question.matchAll(pattern), ([, term, amount, unit]) => ({
    phrase: term,
    operator: comparisons[term.toLowerCase()],
    value: inr(amount, unit),
  }));
}

// Check explicit ranges as well as the single comparisons used in prompt
// hints. A currency marker keeps ratings, storage and review counts separate.
function budgetGroups(question: string) {
  const groups = question.split(
    /\bor\s+(?=(?:less than|under|below|up to|at most|more than|above|over|at least|exactly|between)\s*(?:₹|INR\b|Rs\.?\s))/i,
  );
  return groups
    .map((part) => {
      const required = priceBounds(part);
      const exact =
        /\bexactly\s*(?:₹|INR\b|Rs\.?\s)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?)?\b/gi;
      for (const [, amount, unit] of part.matchAll(exact))
        required.push({
          phrase: "exactly",
          operator: "=",
          value: inr(amount, unit),
        });
      const range =
        /(?:(between)\s+)?(?:₹|INR\b|Rs\.?\s)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?)?\s*(and|to|[-–])\s*(?:₹|INR\b|Rs\.?\s)\s*(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?)?\b/gi;
      for (const [, between, low, unitA, sep, high, unitB] of part.matchAll(
        range,
      )) {
        if (sep.toLowerCase() === "and" && !between) continue;
        required.push(
          { phrase: "from", operator: ">=", value: inr(low, unitA) },
          { phrase: "to", operator: "<=", value: inr(high, unitB) },
        );
      }
      return required;
    })
    .filter((group) => group.length);
}
const featureKeys = new Set(
  "ram storage fiveG screen panel drive processor fit wireless noiseCancellation battery connector water gps heartRate resolution refresh sensor megapixels video kind platform color stylus output bluetooth portable capacity power size activity material compartment waterproof weight resistance".split(
    " ",
  ),
);
const numericKeys = new Set([
  "ram",
  "storage",
  "screen",
  "compartment",
  "battery",
  "refresh",
  "megapixels",
  "output",
  "power",
  "capacity",
  "size",
  "weight",
]);

// A single feature row has either a number or a text value. Compare only
// predicates on that same variable, never merge separate branches or OR arms.
function checkFeatureTypes(filters: CatalogFilter[]) {
  for (const filter of filters) {
    if (
      filter.label !== "Feature" ||
      !filter.variable ||
      filter.key !== "key" ||
      filter.operator !== "=" ||
      typeof filter.value !== "string"
    )
      continue;
    const numeric = numericKeys.has(filter.value);
    const invalid = filters.some(
      (f) =>
        f.variable === filter.variable &&
        (f.key === (numeric ? "textValue" : "numberValue") ||
          (f.key === "textValue" &&
            f.operator === "=" &&
            typeof f.value === "string" &&
            ((/^IPX[0-9]$/i.test(f.value) && filter.value !== "water") ||
              (filter.value === "sensor" &&
                sensorTypes.some(
                  ([pattern, exact]) =>
                    pattern.test(String(f.value)) && exact !== f.value,
                )) ||
              (filter.value === "kind" &&
                kinds.some(
                  (k) =>
                    k.toLowerCase() === String(f.value).toLowerCase() &&
                    k !== f.value,
                ))))),
    );
    if (invalid)
      throw new AppError(
        "CATALOG_FEATURE",
        "A specification was paired with the wrong value or unit. Try restating the feature.",
      );
  }
}

export function checkCatalogFilters(
  filters: CatalogFilter[],
  question = "",
  allFilters = filters,
) {
  checkFeatureTypes(filters);
  for (const f of filters) {
    if (
      f.label === "Feature" &&
      f.key === "key" &&
      ["=", "IN"].includes(f.operator)
    ) {
      const values = Array.isArray(f.value) ? f.value : [f.value];
      if (values.some((v) => typeof v !== "string" || !featureKeys.has(v)))
        throw new AppError(
          "CATALOG_FEATURE",
          "The translation used an unknown specification. Try naming the feature and its unit.",
        );
    }
  }
  for (const [label, key, required] of [
    ["Product", "inStock", stockRequirement(question)],
    ["Review", "verifiedPurchase", verificationRequirement(question)],
  ] as const) {
    if (
      required !== undefined &&
      !filters.some(
        (f) =>
          f.label === label &&
          f.key === key &&
          ((f.operator === "=" && f.value === required) ||
            (f.operator === "<>" && f.value === !required)),
      )
    )
      throw new AppError(
        "MISSING_FILTER",
        `The proposed query missed the ${key === "inStock" ? "stock" : "verified purchase"} requirement. Please rephrase your question.`,
      );
  }
  const price = filters.filter(
    (f) => f.label === "Product" && f.key === "price",
  );
  const budgets = budgetGroups(question);
  if (!budgets.length) return;
  const includes = (
    values: CatalogFilter[],
    bound: { operator: string; value: number },
  ) =>
    values.some(
      (f) =>
        f.label === "Product" &&
        f.key === "price" &&
        f.operator === bound.operator &&
        f.value === bound.value,
    );
  if (
    !budgets.some((group) => group.every((b) => includes(price, b))) ||
    !budgets.flat().every((b) => includes(allFilters, b))
  )
    throw new AppError(
      "PRICE_BOUNDARY",
      "The proposed price filter did not match your budget. Try restating the price and whether to include it.",
    );
}
