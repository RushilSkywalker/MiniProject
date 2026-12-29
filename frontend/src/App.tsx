import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  ChevronDown,
  CircleHelp,
  FlaskConical,
  Heart,
  LoaderCircle,
  Search,
  SearchX,
  X,
  TriangleAlert,
  ArrowRight,
} from "lucide-react";
import { ResultsTable } from "./ResultsTable";
import { Inspector } from "./Inspector";
import {
  AppliedFilters,
  Categories,
  Comparison,
  FiltersDialog,
  Modal,
  Pages,
  Photo,
  ProductCard,
  ProductDetails,
  Toolbar,
  type Actions,
} from "./Shop";
import {
  type Product,
  type Sort,
  type Filters,
  featuredFirst,
  noFilters,
  matchProducts,
  visibleProducts,
  count,
} from "./catalog";
import studio from "./photos/studio.webp";
import logo from "./logo.svg";
import type { QueryResponse } from "../../backend/src/contracts";

const storeKey = "graphquery-saved";
function readSaved(byId: Map<string, Product>): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(storeKey) ?? "[]");
    if (Array.isArray(list))
      return Array.from(
        new Set(list.filter((id) => typeof id === "string" && byId.has(id))),
      );
  } catch {
    /* Private browsing may disable storage. */
  }
  return [];
}
export type Health = {
  mode: "demo" | "live";
  configured: boolean;
  requiresAccessCode?: boolean;
  schemaName?: string;
  maxRows?: number;
  dailyLimit?: number;
  examples?: string[];
  specialExamples?: string[];
  message?: string;
};
export type OfflineDemo = {
  health: Health;
  answer: (question: string) => QueryResponse;
};
export default function App({
  offline,
  listings,
}: {
  offline?: OfflineDemo;
  listings: Product[];
}) {
  const catalogItems = useMemo(() => featuredFirst(listings), [listings]);
  const byId = useMemo(
    () => new Map(catalogItems.map((p) => [p.id, p])),
    [catalogItems],
  );
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState("");
  const [question, setQuestion] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [response, setResponse] = useState<QueryResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [searchId, setSearchId] = useState(0);
  const [saved, setSaved] = useState(() => readSaved(byId));
  const [compared, setCompared] = useState<string[]>([]);
  const [savedOnly, setSavedOnly] = useState(false);
  const [category, setCategory] = useState("");
  const [filters, setFilters] = useState(noFilters);
  const [sort, setSort] = useState<Sort>("Featured");
  const [page, setPage] = useState(0);
  const [modal, setModal] = useState<
    "compare" | "filters" | "examples" | "about" | Product | null
  >(null);
  const [limitNote, setLimitNote] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const [suggest, setSuggest] = useState(false);
  const accessRef = useRef<HTMLInputElement>(null);
  const current = useRef<AbortController | null>(null);
  const [slow, setSlow] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const resultRef = useRef<HTMLElement>(null);

  async function checkHealth() {
    setHealthError("");
    if (offline) {
      setHealth(offline.health);
      return;
    }
    try {
      const res = await fetch("/api/health", {
        signal: AbortSignal.timeout(25000),
      });
      const data = (await res.json()) as Health;
      if (typeof data?.configured !== "boolean") throw Error();
      setHealth(data);
    } catch {
      setHealth(null);
      setHealthError(
        "Couldn’t connect to search. Check your connection and try again.",
      );
    }
  }
  useEffect(() => {
    void checkHealth();
  }, []);
  const demo = health?.mode === "demo";
  const catalog = health?.mode === "live" && !!health.examples?.length;
  function choose(value: string) {
    setModal(null);
    setSuggest(false);
    setQuestion(value);
    inputRef.current?.focus();
    inputRef.current?.setSelectionRange(0, 0);
    if (modal) requestAnimationFrame(() => inputRef.current?.focus());
  }
  async function ask(event: FormEvent) {
    event.preventDefault();
    if (current.current || !health?.configured) return;
    if (!question.trim()) {
      if (health.examples?.length) setModal("examples");
      else inputRef.current?.focus();
      return;
    }
    const controller = new AbortController();
    current.current = controller;
    const waiting = setTimeout(() => setSlow(true), 8000);
    const timeout = setTimeout(() => controller.abort("timeout"), 100000);
    setSlow(false);
    setSearchId((id) => id + 1);
    setBusy(true);
    setResponse(null);
    setSavedOnly(false);
    resetListing("Search order");
    setCategory("");
    setSuggest(false);
    setSubmitted(question.trim());
    try {
      if (offline) {
        setResponse(offline.answer(question.trim()));
        return;
      }
      const res = await fetch("/api/query", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(health.requiresAccessCode
            ? {
                Authorization:
                  "Bearer " + (accessRef.current?.value.trim() ?? ""),
              }
            : {}),
        },
        body: JSON.stringify({ question: question.trim() }),
        signal: controller.signal,
      });
      const data = (await res.json()) as QueryResponse;
      if (!data?.status || typeof data.ok !== "boolean") throw Error();
      if (data.error?.code === "ACCESS_CODE" && accessRef.current)
        accessRef.current.value = "";
      setResponse(data);
    } catch {
      setResponse({
        ok: false,
        mode: health?.mode ?? "demo",
        status: "error",
        message:
          controller.signal.reason === "stop"
            ? "Search cancelled. Your question is still here."
            : controller.signal.aborted
              ? "Search timed out. Try a narrower question."
              : "The connection was interrupted. Check your network before trying again.",
        elapsedMs: 0,
      });
    } finally {
      clearTimeout(waiting);
      clearTimeout(timeout);
      current.current = null;
      setBusy(false);
      requestAnimationFrame(() => {
        const target = resultRef.current;
        if (!target || current.current) return;
        target.focus({ preventScroll: true });
        if (
          target.getBoundingClientRect().top > window.innerHeight * 0.55 ||
          target.getBoundingClientRect().top < 0
        )
          target.scrollIntoView({ block: "start" });
      });
    }
  }
  function resetListing(order: Sort = "Featured") {
    setSort(order);
    setFilters(noFilters);
    setPage(0);
  }
  function browse(onlySaved = false) {
    if (busy) return;
    setCategory("");
    setSavedOnly(onlySaved);
    setQuestion("");
    setResponse(null);
    setSuggest(false);
    resetListing();
    window.scrollTo({ top: 0 });
  }
  function filter(next: Filters) {
    setFilters(next);
    setPage(0);
    setModal(null);
  }
  function compare(p: Product) {
    if (compared.includes(p.id)) {
      setCompared(compared.filter((id) => id !== p.id));
      setLimitNote(false);
    } else if (compared.length < 3) setCompared([...compared, p.id]);
    else {
      setLimitNote(true);
      setModal("compare");
    }
  }
  function save(p: Product) {
    const next = saved.includes(p.id)
      ? saved.filter((id) => id !== p.id)
      : [...saved, p.id];
    setSaved(next);
    if (savedOnly) setPage(0);
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
    } catch {
      /* Keep the in-memory list. */
    }
  }
  const actions: Actions = {
    saved,
    compared,
    compare,
    save,
    details: setModal,
  };
  const selected = compared.map((id) => byId.get(id)!);
  const rowData = response?.result;
  const comparison =
    !!rowData &&
    rowData.rows.length === 2 &&
    rowData.columns.includes("product") &&
    /\b(compare|versus|vs)\b/i.test(submitted);
  const matches =
    rowData && !comparison && (demo || catalog)
      ? matchProducts(rowData, catalogItems, demo)
      : null;
  const source =
    matches ??
    (savedOnly
      ? catalogItems.filter((p) => saved.includes(p.id))
      : catalogItems);
  const products = visibleProducts(source, category, filters, sort);
  const brands = Array.from(
    new Set(
      source
        .filter((p) => !category || p.category === category)
        .map((p) => p.brand),
    ),
  ).sort();
  const pageSize = response ? 6 : 12;
  const searching = !!response || busy;
  const inspector = !!(
    response?.candidate?.cypher ?? response?.generation?.cypher
  );
  const expanded = !searching && !savedOnly;
  const queryText = question.trim().toLowerCase();
  const suggestions =
    suggest && queryText.length > 1 && queryText.length < 52
      ? catalogItems
          .filter((p) => p.name.toLowerCase().includes(queryText))
          .slice(0, 4)
      : [];
  const close = () => {
    setModal(null);
    setLimitNote(false);
  };
  const status = offline
    ? "Offline Demo"
    : demo
      ? "Demo Mode"
      : health?.configured
        ? "Live search"
        : "Search offline";
  const samples = health?.examples ?? [];
  const titles = [
    "Headphones under ₹5,000",
    demo ? "Laptops under ₹70,000" : "Phones under ₹30k",
  ];
  const title = response
    ? "Search results"
    : savedOnly
      ? "Saved products"
      : category || "Explore products";
  function changePage(next: number) {
    setPage(next);
    listRef.current?.scrollIntoView({ block: "start" });
    listRef.current?.focus({ preventScroll: true });
  }
  const messageTitle =
    response?.status === "clarification_required"
      ? "A little more detail, please"
      : response?.status === "unsupported"
        ? catalog
          ? "Outside this catalog"
          : "Outside this demo or query scope"
        : response?.error?.code === "DAILY_LIMIT"
          ? "Daily search limit reached"
          : "Query stopped";
  return (
    <div className={selected.length ? "with-tray" : ""}>
      <header className="mast">
        <div className="wrap mast-in">
          <button
            className="brand"
            aria-label="GraphQuery home"
            disabled={busy}
            onClick={() => browse()}
          >
            <img src={logo} alt="" />
            GraphQuery
          </button>
          <nav aria-label="Shopping" className="main-nav">
            <button
              className={!savedOnly ? "active" : ""}
              disabled={busy}
              onClick={() => browse()}
            >
              Explore
            </button>
            <button
              className={savedOnly ? "active" : ""}
              disabled={busy}
              onClick={() => browse(!savedOnly)}
              aria-label={"Saved products, " + saved.length}
              title="Saved products"
            >
              <Heart size={18} />
              <span>Saved</span>
              {saved.length > 0 && <b>{saved.length}</b>}
            </button>
            <button
              onClick={() => setModal("compare")}
              aria-label={"Compare products, " + compared.length}
              title="Compare products"
            >
              <ArrowRightLeft size={18} />
              <span>Compare</span>
              {compared.length > 0 && <b>{compared.length}</b>}
            </button>
          </nav>
          <button
            className="mode"
            onClick={() => setModal("about")}
            title="About this catalog"
          >
            {health?.configured ? (
              demo ? (
                <FlaskConical size={14} />
              ) : (
                <i />
              )
            ) : (
              <CircleHelp size={16} />
            )}{" "}
            {health || healthError ? status : "Connecting"}{" "}
            <ChevronDown size={14} />
          </button>
        </div>
      </header>
      <main className="wrap">
        <section
          className={expanded ? "hero" : "hero compact"}
          aria-label="Product search"
        >
          {expanded && (
            <img className="still" src={studio} alt="" fetchPriority="high" />
          )}
          <div className="hero-content">
            {expanded ? (
              <h1>What are you looking for?</h1>
            ) : (
              <button className="back" disabled={busy} onClick={() => browse()}>
                <ArrowLeft size={16} />
                All products
              </button>
            )}
            {expanded && (
              <p>
                Search by price, ratings and features
                <span> in your own words</span>.
              </p>
            )}
            <form onSubmit={ask} className="question-form">
              {health?.requiresAccessCode && (
                <label className="access">
                  Project access code
                  <input
                    ref={accessRef}
                    type="password"
                    id="access-code"
                    autoComplete="off"
                    required
                    disabled={busy}
                  />
                </label>
              )}
              <div
                className="search-box"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget))
                    setSuggest(false);
                }}
              >
                <Search size={22} />
                <textarea
                  aria-label="Search products"
                  id="question"
                  ref={inputRef}
                  rows={1}
                  value={question}
                  onChange={(e) => {
                    setQuestion(e.target.value);
                    setSuggest(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSuggest(false);
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  maxLength={1000}
                  disabled={busy}
                  placeholder={
                    demo
                      ? "Choose an example or find a product"
                      : "Wireless headphones under ₹5,000 with 4+ stars"
                  }
                />
                {question && !busy && (
                  <button
                    className="clear icon"
                    aria-label="Clear search"
                    type="button"
                    onClick={() => choose("")}
                  >
                    <X size={18} />
                  </button>
                )}
                <button
                  className="primary ask-button"
                  aria-label="Search"
                  disabled={busy || !health?.configured}
                >
                  {busy ? (
                    <LoaderCircle className="spin" size={19} />
                  ) : (
                    <>
                      <Search size={19} />
                      <span>Search</span>
                    </>
                  )}
                </button>
                {suggestions.length > 0 && (
                  <div className="suggestions">
                    <b>In the catalog</b>
                    {suggestions.map((p) => (
                      <button
                        type="button"
                        key={p.id}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setSuggest(false);
                          setModal(p);
                        }}
                      >
                        <Photo p={p} />
                        {p.name}
                        <ArrowRight size={16} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </form>
            {samples.length > 0 && !busy && (
              <div className="example-list">
                {expanded && (
                  <>
                    <span>Try</span>
                    {samples.slice(0, 2).map((q, i) => (
                      <button key={q} title={q} onClick={() => choose(q)}>
                        {titles[i]}
                      </button>
                    ))}
                  </>
                )}
                <button
                  className="all-examples"
                  onClick={() => setModal("examples")}
                >
                  All examples
                  <ChevronDown size={14} />
                </button>
              </div>
            )}
          </div>
        </section>
        {(healthError || health?.configured === false) && (
          <div className="notice" role="alert">
            <TriangleAlert size={19} />
            {healthError ||
              health?.message ||
              "Search is unavailable. You can still browse the catalog."}
            <button className="text-btn" onClick={checkHealth}>
              Retry
            </button>
          </div>
        )}
        {expanded && (
          <Categories
            category={category}
            select={(c) => {
              setCategory(c);
              resetListing();
            }}
          />
        )}
        <section
          tabIndex={-1}
          className={"workspace" + (inspector ? " has-inspector" : "")}
          ref={resultRef}
          aria-label="Products and results"
        >
          {busy ? (
            <div className="empty-state busy" role="status">
              <LoaderCircle className="spin" />
              <h2>
                {slow
                  ? "Still working on your search…"
                  : "Searching the catalog…"}
              </h2>
              <p>{submitted}</p>
              <button
                className="outline"
                onClick={() => current.current?.abort("stop")}
              >
                Cancel search
              </button>
            </div>
          ) : (
            <>
              <div className="collection" ref={listRef} tabIndex={-1}>
                {response && (
                  <div className="question-summary">
                    <p>{submitted}</p>
                    <span>
                      {demo ? "Demo Mode · Simulated search" : "Live search"}
                      {response.result
                        ? " · " +
                          response.result.rows.length +
                          (response.result.rows.length === 1 ? " row" : " rows")
                        : ""}
                      {response.limitReached &&
                      response.result?.columns.includes("id") &&
                      !comparison
                        ? response.candidate?.limit === health?.maxRows
                          ? " · Row limit reached. More matches may exist."
                          : " · Query limit reached."
                        : ""}
                    </span>
                  </div>
                )}
                {!response || matches ? (
                  <>
                    <Toolbar
                      title={title}
                      length={products.length}
                      sort={sort}
                      filters={filters}
                      search={!!response}
                      open={() => setModal("filters")}
                      setSort={(s) => {
                        setSort(s);
                        setPage(0);
                      }}
                    />
                    <AppliedFilters filters={filters} change={filter} />
                    {products.length > 0 ? (
                      <>
                        <div className="product-grid">
                          {products
                            .slice(page * pageSize, (page + 1) * pageSize)
                            .map((p) => (
                              <ProductCard key={p.id} p={p} a={actions} />
                            ))}
                        </div>
                        <Pages
                          size={pageSize}
                          page={page}
                          length={products.length}
                          go={changePage}
                        />
                      </>
                    ) : savedOnly && !saved.length ? (
                      <div className="empty-state">
                        <Heart />
                        <h3>No saved products yet</h3>
                        <p>
                          Use the heart on a product to keep it here on this
                          device.
                        </p>
                        <button className="primary" onClick={() => browse()}>
                          Explore products
                        </button>
                      </div>
                    ) : (
                      <div className="empty-state">
                        <SearchX />
                        <h3>No products match these filters</h3>
                        <p>Try a wider price range or a lower rating.</p>
                        <button
                          className="outline"
                          onClick={() => filter(noFilters)}
                        >
                          Clear filters
                        </button>
                      </div>
                    )}
                  </>
                ) : rowData && rowData.rows.length > 0 ? (
                  <div className="data-result">
                    <h2>
                      {comparison
                        ? "Product comparison"
                        : rowData.columns.some((c) =>
                              ["review", "feedback"].includes(c),
                            )
                          ? "Customer reviews"
                          : "Search results"}
                    </h2>
                    <ResultsTable
                      key={searchId}
                      result={rowData}
                      catalog={catalog}
                      comparison={comparison}
                    />
                  </div>
                ) : (
                  <div
                    className="empty-state"
                    role={response.status === "error" ? "alert" : "status"}
                  >
                    {rowData ? <SearchX /> : <CircleHelp />}
                    <h2>{rowData ? "No matching records" : messageTitle}</h2>
                    <p>
                      {rowData
                        ? "Try a different category or adjust your budget."
                        : response.message}
                    </p>
                    {response.error?.code === "ACCESS_CODE" ? (
                      <button
                        className="outline"
                        onClick={() => accessRef.current?.focus()}
                      >
                        Enter access code
                      </button>
                    ) : (
                      <button
                        className="outline"
                        onClick={() => choose(submitted)}
                      >
                        Edit your question
                      </button>
                    )}
                  </div>
                )}
              </div>
              {response && inspector && (
                <Inspector
                  key={searchId}
                  response={response}
                  question={submitted}
                  offline={!!offline}
                />
              )}
            </>
          )}
        </section>
      </main>
      <footer className="wrap">
        <span>GraphQuery · Synthetic product catalog</span>
        <button className="text-btn" onClick={() => setModal("about")}>
          <CircleHelp size={16} />
          How search works
        </button>
      </footer>
      {selected.length > 0 && (
        <div className="tray">
          <div className="wrap">
            <div className="tray-items">
              {selected.map((p) => (
                <button
                  key={p.id}
                  onClick={() => compare(p)}
                  aria-label={"Remove " + p.name + " from comparison"}
                >
                  <Photo p={p} />
                  <span>{p.name}</span>
                  <X size={14} />
                </button>
              ))}
            </div>
            <button className="text-btn" onClick={() => setCompared([])}>
              Clear
            </button>
            <button className="primary" onClick={() => setModal("compare")}>
              Compare ({selected.length}/3)
            </button>
          </div>
        </div>
      )}
      {modal === "filters" && (
        <FiltersDialog
          filters={filters}
          brands={brands}
          close={close}
          apply={filter}
        />
      )}
      {modal === "compare" && (
        <Comparison
          items={selected}
          close={close}
          remove={compare}
          limitNote={limitNote}
        />
      )}
      {typeof modal === "object" && modal && (
        <ProductDetails p={modal} a={actions} close={close} />
      )}
      {modal === "examples" && (
        <Modal title="Example searches" close={close}>
          <p className="secondary">
            {demo
              ? "Demo mode supports these saved searches. Choose an example, then select Search."
              : "Choose a question, change any requirements and select Search."}
          </p>
          <div className="example-options">
            {samples.map((q) => (
              <button key={q} onClick={() => choose(q)}>
                <Search size={17} />
                {q}
                <ArrowRight size={16} />
              </button>
            ))}
          </div>
          {!!health?.specialExamples?.length && (
            <>
              <h3>Explore other outcomes</h3>
              <div className="example-options special">
                {health.specialExamples.map((q) => (
                  <button key={q} onClick={() => choose(q)}>
                    {q}
                    <ArrowRight size={16} />
                  </button>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}
      {modal === "about" && (
        <Modal title="How search works" close={close}>
          <div className="about">
            <p>
              Browse {count(catalogItems.length)} fictional products across 15
              categories. Photos illustrate each product type. Filters, saved
              items and comparisons work on this device.
            </p>
            {demo ? (
              <p>
                Demo mode simulates five searches and two special cases without
                any AI calls. Open the examples to try one.
              </p>
            ) : (
              <p>
                In live mode, one AI call translates your question into Cypher.
                The server checks the query and Neo4j verifies the plan before a
                read-only search. Avoid including personal details.
              </p>
            )}
            <p>
              After a search, the query inspector shows the original query and
              its parameters. Filters apply only to returned products. Review
              counts refer to the catalog totals and product details show a
              selection of excerpts.
            </p>
            {health?.dailyLimit && (
              <p>
                Everyone shares {health.dailyLimit} live searches per day. The
                limit resets at 05:30 IST.
              </p>
            )}
            {samples.length > 0 && (
              <button className="primary" onClick={() => setModal("examples")}>
                Example searches
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
