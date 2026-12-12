// Talks to the AI provider. Gemini is the default, Groq is the backup.
// Both have free tiers, and both are called with plain fetch so no SDKs are needed.

// Netlify cuts functions off at 30 s, and the page fetch can take up to 10 s,
// so the AI gets 16 s. That way the user always gets a proper error message back.
const AI_TIMEOUT_MS = 16000;

export class AiError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

function buildPrompt(page) {
  return `You summarise web pages for busy readers.
Read the page content below and reply with JSON only, in this exact shape:
{"tldr": "2 to 3 sentence plain-English summary of what the page is about",
 "points": ["key point", "key point", "key point"],
 "readingTimeMinutes": number}

Rules:
- 3 to 5 points, each one short sentence with a concrete fact from the page.
- Don't invent anything that isn't in the text.
- readingTimeMinutes is how long the full page would take to read.
- If the text is mostly menus, errors or cookie banners, say so in the tldr.

Page title: ${page.title}
URL: ${page.url}
Content${page.truncated ? " (cut short, the page is long)" : ""}:
"""
${page.text}
"""`;
}

async function postJson(url, headers, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } catch (err) {
    if (err.name === "AbortError") throw new AiError("The AI took too long to answer. Try again in a moment.", 504);
    throw new AiError("Couldn't reach the AI service.");
  } finally {
    clearTimeout(timer);
  }
}

function friendlyError(provider, status, data) {
  const detail = data?.error?.message || "";
  if (status === 401 || status === 403 || (status === 400 && /api key/i.test(detail))) {
    return new AiError(`The ${provider} API key was rejected. Check the key in backend/.env (or in the host's environment variables).`, 500);
  }
  if (status === 503) {
    return new AiError(`${provider} is busy right now. Try again in a few seconds.`, 503);
  }
  if (status === 429) {
    return new AiError(`The free ${provider} quota is used up for now. Wait a minute and try again.`, 429);
  }
  return new AiError(`${provider} returned an error (${status})${detail ? ": " + detail : ""}`);
}

async function callGemini(prompt, apiKey) {
  // Flash-Lite answers in about a second, the full Flash model can take 30 s+ when busy.
  // The "-latest" alias tracks the newest version, the fixed name is a backup.
  const models = [process.env.GEMINI_MODEL || "gemini-flash-lite-latest", "gemini-3.5-flash-lite"];
  let lastError;
  for (const model of [...new Set(models)]) {
    const { status, data } = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { "x-goog-api-key": apiKey },
      {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, responseMimeType: "application/json" }
      }
    );
    if (status === 200) {
      const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
      if (!text) throw new AiError("Gemini returned an empty answer (the page may have been blocked by its safety filter).");
      return { text, model };
    }
    lastError = friendlyError("Gemini", status, data);
    // try the backup model only if this one doesn't exist or is overloaded
    if (status !== 404 && status !== 503) break;
  }
  throw lastError;
}

async function callGroq(prompt, apiKey) {
  const model = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
  const { status, data } = await postJson(
    "https://api.groq.com/openai/v1/chat/completions",
    { Authorization: `Bearer ${apiKey}` },
    {
      model,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }]
    }
  );
  if (status !== 200) throw friendlyError("Groq", status, data);
  const text = data.choices?.[0]?.message?.content || "";
  if (!text) throw new AiError("Groq returned an empty answer.");
  return { text, model };
}

// Models sometimes wrap JSON in ```json fences, so strip those before parsing
export function parseSummary(raw, wordCount) {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    try {
      parsed = match ? JSON.parse(match[0]) : null;
    } catch {
      parsed = null;
    }
  }
  const fallbackMinutes = Math.max(1, Math.round(wordCount / 230));
  if (!parsed || typeof parsed.tldr !== "string") {
    // not JSON at all, just show whatever text came back
    return { tldr: cleaned, points: [], readingTimeMinutes: fallbackMinutes };
  }
  return {
    tldr: parsed.tldr.trim(),
    points: Array.isArray(parsed.points) ? parsed.points.map(String).filter(Boolean).slice(0, 6) : [],
    readingTimeMinutes: Number(parsed.readingTimeMinutes) > 0 ? Math.round(parsed.readingTimeMinutes) : fallbackMinutes
  };
}

export async function summarise(page) {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!geminiKey && !groqKey) {
    throw new AiError("No AI key is set on the server. Add GEMINI_API_KEY (or GROQ_API_KEY) to backend/.env.", 500);
  }

  const prompt = buildPrompt(page);
  let result;
  let provider;

  if (geminiKey) {
    try {
      result = await callGemini(prompt, geminiKey);
      provider = "Gemini";
    } catch (err) {
      if (!groqKey) throw err;
      console.warn("Gemini failed, falling back to Groq:", err.message);
    }
  }
  if (!result) {
    result = await callGroq(prompt, groqKey);
    provider = "Groq";
  }

  return { ...parseSummary(result.text, page.wordCount), provider, model: result.model };
}
