// Netlify version of POST /api/summarize.
// It reuses the exact same handler as the Express server in backend/.
import { handleSummarise } from "../../backend/src/handler.js";

export default async (req) => {
  if (req.method !== "POST") {
    return Response.json({ error: "Send a POST request with a JSON body like { \"url\": \"...\" }" }, { status: 405 });
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    // empty or broken JSON, the handler will reply with "Please paste a URL first."
  }

  const result = await handleSummarise(body);
  return Response.json(result.body, { status: result.status });
};

export const config = { path: "/api/summarize" };
