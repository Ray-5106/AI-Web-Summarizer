import { useEffect, useRef, useState } from "react";
import { summariseUrl } from "./api.js";
import Loader from "./components/Loader.jsx";
import SummaryCard from "./components/SummaryCard.jsx";
import Petals from "./components/Petals.jsx";

const PORTFOLIO_URL = "https://rayhan-hameed-portfolio.netlify.app/";

const EXAMPLES = [
  { label: "Wikipedia · Web scraping", url: "https://en.wikipedia.org/wiki/Web_scraping" },
  { label: "Paul Graham · Great Work", url: "https://paulgraham.com/greatwork.html" },
  { label: "Wikipedia · Chennai Metro", url: "https://en.wikipedia.org/wiki/Chennai_Metro" }
];

const STEPS = [
  { title: "Fetch", text: "The Express server downloads the page's HTML." },
  { title: "Clean", text: "cheerio strips scripts, menus, footers and ads, and keeps the article text." },
  { title: "Summarise", text: "The text goes to Gemini, which sends back a short summary and key points." }
];

const HISTORY_KEY = "gist-history";

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(items) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
  } catch {
    // storage can be blocked (private mode etc.), history is just a nice extra
  }
}

export default function App() {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState("idle"); // idle | loading | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [history, setHistory] = useState(loadHistory);
  const controllerRef = useRef(null);
  const inputRef = useRef(null);
  const outputRef = useRef(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function run(targetUrl) {
    const value = targetUrl.trim();
    if (!value) {
      setError("Paste a link first.");
      setStatus("error");
      inputRef.current?.focus();
      return;
    }

    controllerRef.current?.abort(); // cancel an older request if there is one
    const controller = new AbortController();
    controllerRef.current = controller;

    setStatus("loading");
    setError("");
    setResult(null);
    // bring the loading card into view on small screens
    setTimeout(() => outputRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);

    try {
      const data = await summariseUrl(value, controller.signal);
      setResult(data);
      setStatus("done");
      const next = [{ url: data.url, title: data.title }, ...history.filter((h) => h.url !== data.url)].slice(0, 5);
      setHistory(next);
      saveHistory(next);
    } catch (err) {
      if (err.name === "AbortError") return;
      setError(err.message);
      setStatus("error");
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    run(url);
  }

  function pick(exampleUrl) {
    setUrl(exampleUrl);
    run(exampleUrl);
  }

  const loading = status === "loading";

  return (
    <>
      <nav className="nav">
        <a className="brand" href="/">
          <span className="brand__mark" aria-hidden="true">
            ♪
          </span>
          <span className="brand__name">Gist</span>
          <span className="brand__by">· by Rayhan Hameed</span>
        </a>
        <a className="btn btn--navy" href={PORTFOLIO_URL} target="_blank" rel="noreferrer">
          Portfolio <span aria-hidden="true">↗</span>
        </a>
      </nav>

      <header className="hero">
        <Petals />
        <div className="hero__inner">
          <span className="tag">
            <b>I.</b> Prelude · Scrape &amp; summarise
          </span>
          <h1>
            Long web pages,
            <br />
            <em>played short.</em>
          </h1>
          <p className="hero__lede">
            Paste any article link. The server reads the page, cuts out the clutter and asks a free AI model for the
            short version.
          </p>

          <form className="search glass" onSubmit={handleSubmit} noValidate>
            <label htmlFor="url" className="sr-only">
              Web page URL
            </label>
            <input
              id="url"
              ref={inputRef}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck="false"
              placeholder="https://example.com/some-article"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={loading}
            />
            <button type="submit" className="btn btn--red" disabled={loading}>
              {loading ? "Loading..." : "Summarize"}
              {!loading && <span aria-hidden="true"> ↗</span>}
            </button>
          </form>

          <div className="examples">
            <span className="examples__label">Try one</span>
            {EXAMPLES.map((ex) => (
              <button type="button" key={ex.url} className="chip" onClick={() => pick(ex.url)} disabled={loading}>
                {ex.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="stage">
        <div className="stage__inner">
          <section className="output" ref={outputRef} aria-live="polite">
            <span className="tag tag--light">
              <b>II.</b> Étude · The summary
            </span>

            {status === "idle" && (
              <div className="glass panel empty">
                <h2>
                  Nothing played <em>yet.</em>
                </h2>
                <p>Paste a link above, or pick one of the examples, and the summary will appear here.</p>
              </div>
            )}

            {loading && <Loader />}

            {status === "error" && (
              <div className="glass panel error">
                <span className="eyebrow eyebrow--red">Rest · Couldn't read that</span>
                <p>{error}</p>
                <button type="button" className="text-link" onClick={() => run(url)}>
                  Try again ↻
                </button>
              </div>
            )}

            {status === "done" && result && <SummaryCard data={result} />}
          </section>

          <aside className="side">
            {history.length > 0 ? (
              <>
                <span className="tag tag--light">
                  <b>III.</b> Encore · Recent
                </span>
                <ol className="glass panel history">
                  {history.map((h) => (
                    <li key={h.url}>
                      <button type="button" onClick={() => pick(h.url)} disabled={loading}>
                        {h.title}
                      </button>
                      <span>{new URL(h.url).hostname.replace(/^www\./, "")}</span>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <>
                <span className="tag tag--light">
                  <b>III.</b> Score · How it works
                </span>
                <ol className="bars">
                  {STEPS.map((s, i) => (
                    <li key={s.title} className="glass bar">
                      <span className="eyebrow eyebrow--red">Bar {i + 1}</span>
                      <h3>{s.title}</h3>
                      <p>{s.text}</p>
                    </li>
                  ))}
                </ol>
              </>
            )}
          </aside>
        </div>

        <footer className="footer glass">
          <span>
            Gist · built by{" "}
            <a href={PORTFOLIO_URL} target="_blank" rel="noreferrer">
              Rayhan Hameed
            </a>{" "}
            with React, Express, cheerio and the Gemini API.
          </span>
          <span>Works on plain HTML pages. Sites that need JavaScript to load may not work.</span>
        </footer>
      </main>
    </>
  );
}
