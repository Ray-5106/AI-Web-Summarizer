export default async () =>
  Response.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY)
  });

export const config = { path: "/api/health" };
