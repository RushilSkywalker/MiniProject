import { useState, useEffect, useRef } from "react";
import {
  Check,
  CheckCheck,
  ChevronDown,
  Clock3,
  Code2,
  Copy,
  Database,
  GitFork,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import type { QueryResponse } from "../../backend/src/contracts";
import { ResultsTable } from "./ResultsTable";

function Cypher({ query }: { query: string }) {
  const tokens = query.split(
    /(\$\w+|\b(?:AND|OR|NOT|MATCH|WHERE|IN|RETURN|DISTINCT|ORDER BY|LIMIT|AS|ASC|DESC|CONTAINS|STARTS WITH|ENDS WITH)\b)/g,
  );
  return (
    <pre tabIndex={0}>
      <code>
        {tokens.map((token, i) =>
          i % 2 === 0 ? (
            token
          ) : (
            <span
              key={i}
              className={
                token.startsWith("$")
                  ? "param"
                  : /^(WHERE|RETURN|ORDER BY|LIMIT)$/.test(token) &&
                      !tokens[i - 1].endsWith("\n")
                    ? "keyword clause"
                    : "keyword"
              }
            >
              {token}
            </span>
          ),
        )}
      </code>
    </pre>
  );
}

export function Inspector({
  response: r,
  offline,
  question,
}: {
  response: QueryResponse;
  offline: boolean;
  question: string;
}) {
  const [copy, setCopy] = useState<"idle" | "done" | "error">("idle");
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLElement>(null);
  const query = r.candidate?.cypher ?? r.generation?.cypher;
  const demo = r.mode === "demo";
  const links = Array.from(
    new Set(Array.from((query ?? "").matchAll(/\[\w*:(\w+)\]/g), (m) => m[1])),
  );
  useEffect(() => {
    if (copy === "idle") return;
    const id = setTimeout(() => setCopy("idle"), 3000);
    return () => clearTimeout(id);
  }, [copy]);
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(query!);
      setCopy("done");
    } catch {
      setCopy("error");
    }
  }
  if (!query) return null;
  return (
    <aside
      className="inspector"
      ref={root}
      aria-label="Technical query inspector"
    >
      <button
        className="mobile-inspector outline"
        aria-expanded={expanded}
        aria-controls="query-details"
        onClick={() => {
          setExpanded(!expanded);
          if (!expanded)
            requestAnimationFrame(() =>
              root.current?.scrollIntoView({ block: "start" }),
            );
        }}
      >
        <Code2 size={18} />
        {expanded ? "Hide Cypher" : "View Cypher"}
        <ChevronDown size={16} />
      </button>
      <div
        className={"inspect-box" + (expanded ? " open" : "")}
        id="query-details"
      >
        <div className="inspector-title">
          <Code2 size={19} />
          <h2>Query inspector</h2>
          <span>
            <Clock3 size={14} />
            {offline ? "Saved" : r.elapsedMs + " ms"}
          </span>
        </div>
        <p className="secondary">{r.generation?.explanation || question}</p>
        <div className="code-pane">
          <div className="code-bar">
            <span>{demo ? "Simulated Cypher" : "Generated Cypher"}</span>
            <span role="status" className="sr-only">
              {copy === "done" ? "Cypher query copied" : ""}
            </span>
            <button onClick={copyCode} aria-label="Copy Cypher query">
              {copy === "done" ? <CheckCheck size={15} /> : <Copy size={15} />}
              {copy === "done" ? "Copied" : "Copy"}
            </button>
          </div>
          <Cypher query={query} />
          {copy === "error" && (
            <p role="alert">Select and copy the code manually.</p>
          )}
        </div>
        {r.candidate && (
          <details open>
            <summary>
              Parameters <ChevronDown size={15} />
            </summary>
            <dl className="bindings">
              {Object.entries(r.candidate.parameters).map(([name, val]) => (
                <div key={name}>
                  <dt>${name}</dt>
                  <dd>{JSON.stringify(val)}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
        <details>
          <summary>
            <ShieldCheck size={17} />
            Query checks
            <ChevronDown size={15} />
          </summary>
          {r.result ? (
            <ul>
              <li>
                <Check size={16} />
                Schema, syntax and parameters checked
              </li>
              <li>
                <Check size={16} />
                Row limit of {r.candidate?.limit ?? 100}
              </li>
              <li>
                <Check size={16} />
                {demo
                  ? "Simulated read-only plan"
                  : "Read-only Neo4j plan verified"}
              </li>
            </ul>
          ) : (
            <p className="stopped">
              <TriangleAlert size={16} />
              {r.message}
            </p>
          )}
          <p className="secondary">
            A valid query can still miss a condition. Check the filters against
            your question.
          </p>
        </details>
        {links.length > 0 && (
          <details>
            <summary>
              <GitFork size={17} />
              Graph relationships
              <ChevronDown size={15} />
            </summary>
            <ul>
              {links.map((rel) => (
                <li key={rel}>
                  <code>{rel}</code>
                </li>
              ))}
            </ul>
          </details>
        )}
        {r.result && (
          <details>
            <summary>
              <Database size={16} />
              {demo ? "Sample rows" : "Database rows"} ({r.result.rows.length})
              <ChevronDown size={15} />
            </summary>
            <ResultsTable
              result={r.result}
              catalog={false}
              comparison={false}
            />
          </details>
        )}
      </div>
    </aside>
  );
}
