import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { extractText, parseUrl, scrapePage } from "../src/scrape.js";
import { parseSummary } from "../src/summarize.js";
import { handleSummarise } from "../src/handler.js";

const ARTICLE = `<!doctype html><html><head>
<title>Fallback title</title>
<meta property="og:title" content="How Chennai Metro Phase 2 Works">
<meta name="description" content="A look at the new lines.">
<script>var tracking = "should not appear";</script>
<style>.x{color:red}</style>
</head><body>
<nav><a href="/">Home</a><a href="/about">About us menu link</a></nav>
<article>
  <h1>How Chennai Metro Phase 2 Works</h1>
  <p>Phase 2 of the Chennai Metro adds three new corridors covering about 118 kilometres across the city.</p>
  <p>The longest line runs from Madhavaram to SIPCOT and is built mostly underground through the dense central areas.</p>
  <p>Trains on the new lines are planned to run without a driver, using communication-based train control for signalling.</p>
  <ul><li>Corridor 3: Madhavaram to SIPCOT</li><li>Corridor 4: Lighthouse to Poonamallee</li></ul>
  <aside>Subscribe to our newsletter for more!</aside>
</article>
<footer>Copyright 2026, all rights reserved</footer>
</body></html>`;

test("extractText keeps article text and drops scripts, nav and footer", () => {
  const page = extractText(ARTICLE);
  assert.equal(page.title, "How Chennai Metro Phase 2 Works");
  assert.equal(page.description, "A look at the new lines.");
  assert.match(page.text, /118 kilometres/);
  assert.match(page.text, /Corridor 4: Lighthouse to Poonamallee/);
  assert.doesNotMatch(page.text, /tracking/);
  assert.doesNotMatch(page.text, /About us menu link/);
  assert.doesNotMatch(page.text, /Copyright/);
  assert.doesNotMatch(page.text, /newsletter/);
});

test("extractText falls back to body text when there are no paragraph tags", () => {
  const body = "Plain div text about solar panels. ".repeat(20);
  const page = extractText(`<html><body><div>${body}</div></body></html>`);
  assert.match(page.text, /solar panels/);
});

test("site name is removed from the end of page titles", () => {
  const page = extractText("<html><head><title>Chennai Metro Phase 2 explained | City Desk</title></head><body></body></html>");
  assert.equal(page.title, "Chennai Metro Phase 2 explained");
  const wiki = extractText("<html><head><title>Web scraping - Wikipedia</title></head><body></body></html>");
  assert.equal(wiki.title, "Web scraping");
  const short = extractText("<html><head><title>Home - BBC</title></head><body></body></html>");
  assert.equal(short.title, "Home - BBC");
});

test("parseUrl adds https and rejects bad input", () => {
  assert.equal(parseUrl("example.com/page").href, "https://example.com/page");
  assert.throws(() => parseUrl(""), /paste a URL/);
  assert.throws(() => parseUrl("ftp://example.com"), /http and https/);
  assert.throws(() => parseUrl("https://"), /valid URL/);
});

test("scrapePage refuses localhost and private IPs", async () => {
  delete process.env.ALLOW_PRIVATE_URLS;
  await assert.rejects(scrapePage("http://localhost:3000"), /internal addresses/);
  await assert.rejects(scrapePage("http://127.0.0.1/admin"), /internal addresses/);
  await assert.rejects(scrapePage("http://192.168.1.1"), /internal addresses/);
  await assert.rejects(scrapePage("http://169.254.169.254/latest/meta-data"), /internal addresses/);
});

test("parseSummary handles fenced JSON and plain text", () => {
  const fenced = '```json\n{"tldr":"Short.","points":["a","b"],"readingTimeMinutes":4}\n```';
  assert.deepEqual(parseSummary(fenced, 900), { tldr: "Short.", points: ["a", "b"], readingTimeMinutes: 4 });
  const plain = parseSummary("Just a sentence back.", 460);
  assert.equal(plain.tldr, "Just a sentence back.");
  assert.equal(plain.readingTimeMinutes, 2);
});

test("full request: local page -> scraper -> (stubbed) Gemini -> JSON", async () => {
  // serve the sample article locally, with a redirect in front of it
  const server = http.createServer((req, res) => {
    if (req.url === "/old") {
      res.writeHead(301, { Location: "/article" });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(ARTICLE);
  });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;

  // stub only the Gemini call, let the page fetch go through for real
  const realFetch = globalThis.fetch;
  let promptSent = "";
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      promptSent = JSON.parse(opts.body).contents[0].parts[0].text;
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"tldr":"Phase 2 adds three corridors.","points":["118 km","Driverless trains"],"readingTimeMinutes":1}' }] } }]
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return realFetch(url, opts);
  };

  process.env.ALLOW_PRIVATE_URLS = "true";
  process.env.GEMINI_API_KEY = "test-key";
  try {
    const result = await handleSummarise({ url: `http://127.0.0.1:${port}/old` });
    assert.equal(result.status, 200);
    assert.equal(result.body.title, "How Chennai Metro Phase 2 Works");
    assert.equal(result.body.url, `http://127.0.0.1:${port}/article`);
    assert.equal(result.body.summary.tldr, "Phase 2 adds three corridors.");
    assert.equal(result.body.summary.provider, "Gemini");
    assert.match(promptSent, /118 kilometres/);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.ALLOW_PRIVATE_URLS;
    delete process.env.GEMINI_API_KEY;
    server.close();
  }
});

test("missing API key gives a clear error", async () => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(ARTICLE);
  });
  await new Promise((r) => server.listen(0, r));
  process.env.ALLOW_PRIVATE_URLS = "true";
  try {
    const result = await handleSummarise({ url: `http://127.0.0.1:${server.address().port}/` });
    assert.equal(result.status, 500);
    assert.match(result.body.error, /GEMINI_API_KEY/);
  } finally {
    delete process.env.ALLOW_PRIVATE_URLS;
    server.close();
  }
});
