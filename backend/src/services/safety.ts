import type {
  Candidate,
  Generation,
  GraphSchema,
  ParameterValue,
} from "../contracts.js";
import { AppError } from "../errors.js";
import { checkCatalogFilters, type CatalogFilter } from "./catalog.js";

export function queryGrammar(schema: GraphSchema) {
  const pattern =
    schema.profile === "catalog"
      ? "one connected path or a star around a single Product, with at most 3 directed, typed relationships and only scalar output columns"
      : "a single connected chain of at most 3 directed, typed relationships";
  return `MATCH one labeled node or ${pattern}. Every node must have a variable and label. Optional WHERE compares properties with parameters using =, <>, <, <=, >, >=, IN, CONTAINS, STARTS WITH, ENDS WITH, parentheses, AND/OR. RETURN each expression AS a unique alias. ORDER BY returned aliases only. End with LIMIT $limit. Functions allowed: count (including DISTINCT), sum, avg, min, max, toLower, toUpper. No nested functions. Bind all values as typed parameters, including booleans and limits. Numbers are numeric. IN takes stringList or numberList. No literals, comments, quoted identifiers, inline maps, subqueries, UNION, WITH, OPTIONAL MATCH, procedures, writes, loads, variable-length paths, arithmetic, SKIP, disconnected patterns or multiple statements. Honor smaller requested limits.`;
}
type Type =
  | "string"
  | "number"
  | "boolean"
  | "stringList"
  | "numberList"
  | "entity";
type Token = {
  value: string;
  kind: "id" | "param" | "symbol" | "number";
  start: number;
};
const fail = (message: string): never => {
  throw new AppError("QUERY_RESTRICTED", message);
};
// A full-consumption lexer + recursive-descent allowlist parser, not a keyword blacklist.
function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    if (/\s/.test(source[i])) {
      i++;
      continue;
    }
    const rest = source.slice(i);
    const parameter = /^\$[A-Za-z][A-Za-z0-9_]*/.exec(rest);
    const identifier = /^[A-Za-z][A-Za-z0-9_]*/.exec(rest);
    const symbol = /^(->|<-|<=|>=|<>|[()\[\]:.,*=<>-])/.exec(rest);
    const numeric = /^(?:0|[1-9]\d*)(?:\.\d+)?\b/.exec(rest);
    const match = parameter ?? identifier ?? symbol ?? numeric;
    if (!match)
      fail(
        "Unsupported Cypher token. Literals, comments, and extra statements are not allowed.",
      );
    tokens.push({
      value: match![0],
      kind: parameter
        ? "param"
        : identifier
          ? "id"
          : numeric
            ? "number"
            : "symbol",
      start: i,
    });
    i += match![0].length;
  }
  return tokens;
}
export function prepareCandidate(
  generation: Generation,
  schema: GraphSchema,
  maxRows: number,
  question?: string,
): Candidate {
  if (!generation.cypher || generation.cypher.length > 8000)
    fail("A query of at most 8,000 characters is required.");
  const params: Record<string, ParameterValue> = Object.create(null);
  const types: Record<string, Type> = Object.create(null);
  if (generation.parameters.length > 30) fail("Too many parameters.");
  for (const p of generation.parameters) {
    if (
      !/^[A-Za-z][A-Za-z0-9_]*$/.test(p.name) ||
      ["constructor", "prototype", "__proto__"].includes(p.name) ||
      Object.hasOwn(params, p.name)
    )
      fail("Invalid or duplicate parameter name.");
    const v = p.value;
    const matches =
      p.type === "stringList"
        ? Array.isArray(v) && v.every((x) => typeof x === "string")
        : p.type === "numberList"
          ? Array.isArray(v) &&
            v.every(
              (x) =>
                typeof x === "number" &&
                Number.isFinite(x) &&
                (!Number.isInteger(x) || Number.isSafeInteger(x)),
            )
          : typeof v === p.type;
    if (
      !matches ||
      (typeof v === "number" &&
        (!Number.isFinite(v) ||
          (Number.isInteger(v) && !Number.isSafeInteger(v)))) ||
      (typeof v === "string" && v.length > 2000) ||
      (Array.isArray(v) &&
        (v.length > 100 ||
          v.some((x) => typeof x === "string" && x.length > 2000)))
    )
      fail(`Invalid value for parameter ${p.name}.`);
    params[p.name] = v;
    types[p.name] = p.type;
  }
  const tokens = tokenize(generation.cypher!);
  let pos = 0;
  const peek = () => tokens[pos]?.value.toUpperCase();
  const take = (value: string) => {
    if (peek() === value) {
      pos++;
      return true;
    }
    return false;
  };
  const expect = (value: string) => {
    if (!take(value))
      fail(`Expected ${value} in the supported read-only query grammar.`);
  };
  const id = () => {
    const t = tokens[pos++];
    if (
      !t ||
      t.kind !== "id" ||
      ["constructor", "prototype", "__proto__"].includes(t.value)
    )
      return fail("Expected a safe identifier.");
    return t.value;
  };
  const used = new Set<string>();
  const edits: { offset: number; length: number; text: string }[] = [];
  const parameter = () => {
    const t = tokens[pos++];
    // Lift bare model-generated scalars ONLY where the parser expects a value.
    // Never bind missing named parameters, quoted text, or arbitrary expressions.
    if (
      schema.profile === "catalog" &&
      t &&
      (t.kind === "number" ||
        (t.kind === "id" && /^(true|false)$/i.test(t.value)))
    ) {
      const v =
        t.kind === "number"
          ? Number(t.value)
          : t.value.toLowerCase() === "true";
      if (
        typeof v === "number" &&
        (!Number.isFinite(v) ||
          (Number.isInteger(v) && !Number.isSafeInteger(v)))
      )
        fail("Invalid numeric constant.");
      if (Object.keys(params).length >= 30) fail("Too many parameters.");
      let i = edits.length;
      while (
        Object.hasOwn(params, "bound" + i) ||
        generation.cypher!.includes("$bound" + i)
      )
        i++;
      const name = "bound" + i;
      params[name] = v;
      types[name] = typeof v === "number" ? "number" : "boolean";
      used.add(name);
      edits.push({ offset: t.start, length: t.value.length, text: "$" + name });
      return name;
    }
    if (!t || t.kind !== "param")
      return fail("Filter values and LIMIT must use parameters.");
    const name = t.value.slice(1);
    if (!Object.hasOwn(params, name))
      return fail(`Missing parameter: ${name}.`);
    used.add(name);
    return name;
  };
  const variables = new Map<
    string,
    {
      properties: Record<string, "string" | "number" | "boolean">;
      label?: string;
    }
  >();
  const node = () => {
    expect("(");
    const name = id();
    expect(":");
    const label = id();
    expect(")");
    const found = schema.nodes.find((n) => n.label === label);
    if (!found) fail(`Unknown node label: ${label}.`);
    const prev = variables.get(name);
    if (prev && prev.label !== label) fail("Variable label mismatch.");
    variables.set(name, { properties: found!.properties, label });
    return { name, label };
  };
  expect("MATCH");
  const root = node();
  let hasProduct = root.label === "Product";
  let from = root.label;
  let hops = 0;
  let branches = false;
  while (peek() === "-" || peek() === "<-" || peek() === ",") {
    if (take(",")) {
      // Permit only one-hop spokes anchored to the existing product.
      if (
        schema.profile !== "catalog" ||
        root.label !== "Product" ||
        !hops ||
        (!branches && hops !== 1) ||
        from === "Product"
      )
        fail("Only connected product branches are supported.");
      // Cypher also permits (p) when p was already bound as (p:Product).
      if (tokens[pos + 2]?.value === ")") {
        expect("(");
        if (id() !== root.name) fail("Unknown product variable.");
        expect(")");
      } else if (node().name !== root.name)
        fail("Each branch must start at the same labeled product.");
      if (peek() !== "-")
        fail("Each branch must start at the same labeled product.");
      branches = true;
      from = root.label;
    } else if (branches)
      fail("Each product branch must contain exactly one relationship.");
    if (++hops > 3) fail("At most three relationship hops are supported.");
    const backwards = take("<-");
    if (!backwards) expect("-");
    expect("[");
    const variable = peek() !== ":" ? id() : null;
    expect(":");
    const type = id();
    expect("]");
    expect(backwards ? "-" : "->");
    const previousSize = variables.size;
    const target = node();
    const to = target.label;
    if (
      schema.profile === "catalog" &&
      (variables.size === previousSize || (hasProduct && to === "Product"))
    )
      fail("Use distinct neighbors for a single listing.");
    if (to === "Product") hasProduct = true;
    const rel = schema.relationships.find(
      (r) =>
        r.type === type &&
        r.from === (backwards ? to : from) &&
        r.to === (backwards ? from : to),
    );
    if (!rel)
      fail("Relationship type or direction does not match the trusted schema.");
    if (variable) {
      if (variables.has(variable))
        fail("Relationship variable must be unique.");
      variables.set(variable, { properties: rel!.properties });
    }
    from = to;
  }
  const property = (): Type => {
    const name = id();
    const variable = variables.get(name);
    if (!variable) return fail(`Unknown variable: ${name}.`);
    expect(".");
    const key = id();
    if (!Object.hasOwn(variable.properties, key))
      return fail(`Unknown property: ${key}.`);
    return variable.properties[key];
  };
  // Keep a bounded set of AND paths. Required predicates must hold on
  // every OR alternative, with Cypher's AND-before-OR precedence.
  type Paths = CatalogFilter[][];
  let filterPaths: Paths = [[]];
  const bounded = (paths: Paths) => {
    if (paths.length > 32) fail("Simplify the alternatives in this search.");
    return paths;
  };
  const predicate = (depth = 0): Paths => {
    if (depth > 12) fail("Filter nesting is too deep.");
    if (take("(")) {
      const nested = booleanExpression(depth + 1);
      expect(")");
      return nested;
    }
    const variable = tokens[pos]?.value;
    const key = tokens[pos + 2]?.value;
    const type = property();
    let operator = tokens[pos++]?.value.toUpperCase();
    if (operator === "STARTS" || operator === "ENDS") {
      expect("WITH");
      operator += " WITH";
    }
    if (
      ![
        "=",
        "<>",
        "<",
        "<=",
        ">",
        ">=",
        "IN",
        "CONTAINS",
        "STARTS WITH",
        "ENDS WITH",
      ].includes(operator ?? "")
    )
      fail("Unsupported comparison operator.");
    const name = parameter();
    const expected = operator === "IN" ? `${type}List` : type;
    if (types[name] !== expected)
      fail(`Parameter ${name} does not match the property type.`);
    if (
      ["CONTAINS", "STARTS WITH", "ENDS WITH"].includes(operator!) &&
      type !== "string"
    )
      fail("Text comparison requires a string property.");
    return schema.profile === "catalog"
      ? [
          [
            {
              label: variables.get(variable)?.label,
              variable,
              key,
              operator: operator!,
              value: params[name],
            },
          ],
        ]
      : [[]];
  };
  const andExpression = (depth: number): Paths => {
    let conjunction = predicate(depth);
    while (take("AND")) {
      const right = predicate(depth);
      if (right.length * conjunction.length > 32)
        fail("Simplify the alternatives in this search.");
      conjunction = conjunction.flatMap((left) =>
        right.map((group) => [...left, ...group]),
      );
    }
    return conjunction;
  };
  const booleanExpression = (depth = 0): Paths => {
    let alternatives = andExpression(depth);
    while (take("OR"))
      alternatives = bounded([...alternatives, ...andExpression(depth)]);
    return alternatives;
  };
  if (take("WHERE")) filterPaths = booleanExpression();
  expect("RETURN");
  take("DISTINCT");
  const expression = (): Type => {
    const name = tokens[pos]?.value;
    if (tokens[pos + 1]?.value === "(") {
      const fn = id().toLowerCase();
      if (
        !["count", "sum", "avg", "min", "max", "tolower", "toupper"].includes(
          fn,
        )
      )
        return fail("Unsupported function.");
      expect("(");
      const distinct = take("DISTINCT");
      if (distinct && fn !== "count")
        fail("DISTINCT is supported only in count().");
      let type: Type;
      if (take("*")) {
        if (fn !== "count" || distinct)
          fail("Only count(*) supports a wildcard.");
        type = "entity";
      } else if (tokens[pos + 1]?.value === ".") type = property();
      else {
        if (!variables.has(id())) fail("Unknown function argument.");
        type = "entity";
      }
      expect(")");
      if (["sum", "avg"].includes(fn) && type !== "number")
        fail("Numeric aggregate requires a number property.");
      if (["tolower", "toupper"].includes(fn) && type !== "string")
        fail("Text function requires a string property.");
      if (["min", "max"].includes(fn) && type === "entity")
        fail("Min/max requires a scalar property.");
      return ["count", "sum", "avg"].includes(fn) ? "number" : type;
    }
    if (tokens[pos + 1]?.value === ".") return property();
    if (!name || !variables.has(id()))
      return fail("Unknown return expression.");
    return "entity";
  };
  const aliases = new Set<string>();
  do {
    if (expression() === "entity" && schema.profile === "catalog")
      fail("Select individual catalog properties for the results table.");
    expect("AS");
    const alias = id();
    if (aliases.has(alias)) fail("Duplicate return alias.");
    aliases.add(alias);
    if (aliases.size > 20) fail("Too many result columns.");
  } while (take(","));
  if (take("ORDER")) {
    expect("BY");
    do {
      if (!aliases.has(id())) fail("ORDER BY must reference a returned alias.");
      if (!take("ASC")) take("DESC");
    } while (take(","));
  }
  expect("LIMIT");
  const limitName = parameter();
  if (pos !== tokens.length)
    fail("Additional clauses or statements are not supported.");
  if (
    tokens.at(-1)?.kind === "param" &&
    tokens.filter((t) => t.kind === "param" && t.value === `$${limitName}`)
      .length !== 1
  )
    fail("LIMIT needs its own dedicated parameter.");
  const requested = params[limitName];
  if (
    typeof requested !== "number" ||
    !Number.isSafeInteger(requested) ||
    requested < 1
  )
    fail("LIMIT must be a positive integer.");
  for (const name of Object.keys(params))
    if (!used.has(name)) fail(`Unused parameter: ${name}.`);
  params[limitName] = Math.min(requested as number, maxRows);
  if (schema.profile === "catalog") {
    const all = filterPaths.flat();
    for (const branch of filterPaths)
      checkCatalogFilters(branch, question, all);
  }
  let cypher = generation.cypher!;
  for (const { offset, length, text } of edits.reverse())
    cypher = cypher.slice(0, offset) + text + cypher.slice(offset + length);
  return {
    cypher,
    parameters: params,
    limit: params[limitName] as number,
  };
}
