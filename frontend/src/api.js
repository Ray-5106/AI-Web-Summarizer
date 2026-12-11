// Empty by default, so requests go to /api on the same site.
// Set VITE_API_URL only if the backend is hosted somewhere else (e.g. Render).
const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export async function summariseUrl(url, signal) {
  let res;
  try {
    res = await fetch(`${API_BASE}/api/summarize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      signal
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new Error("Couldn't reach the backend. Is it running?");
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw new Error(data?.error || `The server returned an error (${res.status}).`);
  }
  return data;
}
