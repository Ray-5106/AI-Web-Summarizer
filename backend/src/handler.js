import { scrapePage } from "./scrape.js";
import { summarise } from "./summarize.js";

// Shared by the Express server (local) and the Netlify function (deployed),
// so both run exactly the same logic.
export async function handleSummarise(body) {
  try {
    const page = await scrapePage(body?.url);
    const summary = await summarise(page);
    return {
      status: 200,
      body: {
        url: page.url,
        title: page.title,
        description: page.description,
        wordCount: page.wordCount,
        truncated: page.truncated,
        summary
      }
    };
  } catch (err) {
    if (err.status) return { status: err.status, body: { error: err.message } };
    console.error(err);
    return { status: 500, body: { error: "Something went wrong on the server. Try again." } };
  }
}
