import "dotenv/config";
import express from "express";
import cors from "cors";
import { handleSummarise } from "./handler.js";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY)
  });
});

app.post("/api/summarize", async (req, res) => {
  const result = await handleSummarise(req.body);
  res.status(result.status).json(result.body);
});

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
  if (!process.env.GEMINI_API_KEY && !process.env.GROQ_API_KEY) {
    console.warn("No GEMINI_API_KEY or GROQ_API_KEY found. Copy backend/.env.example to backend/.env and add a key.");
  }
});
