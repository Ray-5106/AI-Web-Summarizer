import * as cheerio from "cheerio";
import dns from "node:dns/promises";
import net from "node:net";

const FETCH_TIMEOUT_MS = 15000;
const MAX_HTML_BYTES = 3 * 1024 * 1024; // 3 MB is plenty for a normal article
const MAX_TEXT_CHARS = 12000; // keeps the prompt small enough for free tiers

// Stuff that is almost never part of the actual article
const JUNK_SELECTORS = [
  "script", "style", "noscript", "svg", "canvas", "iframe", "template",
  "nav", "footer", "header", "aside", "form", "button", "select",
  "[role=navigation]", "[role=banner]", "[role=contentinfo]", "[aria-hidden=true]",
  ".advert", ".ads", ".ad", ".cookie", ".cookies", ".newsletter", ".share", ".social",
  ".sidebar", ".comments", "#comments", ".related", ".breadcrumb"
].join(",");

const TEXT_BLOCKS = "h1, h2, h3, h4, p, li, blockquote, pre, figcaption, td";

export class ScrapeError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Checks the URL is a normal public http(s) link
export function parseUrl(input) {
  if (typeof input !== "string" || !input.trim()) {
    throw new ScrapeError("Please paste a URL first.");
  }
  let value = input.trim();
  // people often paste "example.com" without the scheme
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = "https://" + value;

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new ScrapeError("That doesn't look like a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ScrapeError("Only http and https links are supported.");
  }
  return url;
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 || a === 127 || a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const lower = ip.toLowerCase();
  return lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80");
}

// Don't let the server be used to poke at localhost or internal networks
async function assertPublicHost(url) {
  if (process.env.ALLOW_PRIVATE_URLS === "true") return; // only for local testing
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new ScrapeError("Local or internal addresses can't be summarised.");
  }
  let addresses;
  try {
    addresses = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  } catch {
    throw new ScrapeError(`Couldn't find the website "${host}". Check the spelling.`);
  }
  if (addresses.some((a) => isPrivateIp(a.address))) {
    throw new ScrapeError("Local or internal addresses can't be summarised.");
  }
}

const MAX_REDIRECTS = 5;

async function downloadHtml(startUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let res;
  let url = startUrl;
  try {
    // follow redirects by hand so every hop gets the same public-host check
    for (let hop = 0; ; hop++) {
      res = await fetch(url, {
        redirect: "manual",
        signal: controller.signal,
        headers: {
          // some sites refuse requests without a browser-ish user agent
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml;q=0.9,text/plain;q=0.8,*/*;q=0.5",
          "Accept-Language": "en-GB,en;q=0.9"
        }
      });
      const location = res.headers.get("location");
      if (res.status < 300 || res.status >= 400 || !location) break;
      if (hop >= MAX_REDIRECTS) throw new ScrapeError("That link redirects too many times.", 502);
      url = new URL(location, url);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new ScrapeError("That link redirects somewhere unsupported.");
      await assertPublicHost(url);
    }
  } catch (err) {
    if (err instanceof ScrapeError) throw err;
    if (err.name === "AbortError") throw new ScrapeError("The website took too long to respond.", 504);
    throw new ScrapeError("Couldn't reach that website.", 502);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    throw new ScrapeError(`The website answered with an error (HTTP ${res.status}).`, 502);
  }
  const type = res.headers.get("content-type") || "";
  if (type && !/text\/html|application\/xhtml|text\/plain/i.test(type)) {
    throw new ScrapeError("That link isn't a web page (it looks like a file or image).", 415);
  }
  const length = Number(res.headers.get("content-length") || 0);
  if (length > MAX_HTML_BYTES) throw new ScrapeError("That page is too large to process.", 413);

  const html = await res.text();
  return { html: html.slice(0, MAX_HTML_BYTES), finalUrl: url.href, isPlain: /text\/plain/i.test(type) };
}

const clean = (s) => s.replace(/\s+/g, " ").trim();

// "Some headline | Site Name" -> "Some headline"
function stripSiteName(title) {
  const cut = title.replace(/\s+[|–—-]\s+[^|–—]{2,40}$/, "");
  return cut.length >= 15 ? cut : title;
}

// Pulls the readable text out of raw HTML
export function extractText(html) {
  const $ = cheerio.load(html);

  const title = stripSiteName(
    clean($('meta[property="og:title"]').attr("content") || $("title").first().text() || $("h1").first().text() || "")
  );
  const description = clean(
    $('meta[name="description"]').attr("content") || $('meta[property="og:description"]').attr("content") || ""
  );

  $(JUNK_SELECTORS).remove();

  // Prefer the "main" part of the page if the site marks it
  let root = $("article").first();
  if (!root.length || clean(root.text()).length < 300) root = $("main, [role=main], #content, .content, .post").first();
  if (!root.length || clean(root.text()).length < 300) root = $("body");

  const seen = new Set();
  const lines = [];
  root.find(TEXT_BLOCKS).each((_, el) => {
    // skip a list item or cell if its text is already covered by a child block
    if ($(el).find(TEXT_BLOCKS).length) return;
    const line = clean($(el).text());
    if (line.length < 3 || seen.has(line)) return;
    seen.add(line);
    lines.push(line);
  });

  let text = lines.join("\n");
  // some pages are just divs with text in them, no <p> tags
  if (text.length < 200) text = clean(root.text());

  return { title, description, text };
}

export async function scrapePage(input) {
  const url = parseUrl(input);
  await assertPublicHost(url);
  const { html, finalUrl, isPlain } = await downloadHtml(url);

  const page = isPlain ? { title: "", description: "", text: clean(html) } : extractText(html);
  if (page.text.length < 150) {
    throw new ScrapeError(
      "Couldn't find enough readable text on that page. It may need JavaScript to load, or it may block scrapers.",
      422
    );
  }

  const wordCount = page.text.split(/\s+/).filter(Boolean).length;
  return {
    url: finalUrl,
    title: page.title || new URL(finalUrl).hostname,
    description: page.description,
    wordCount,
    text: page.text.slice(0, MAX_TEXT_CHARS),
    truncated: page.text.length > MAX_TEXT_CHARS
  };
}
