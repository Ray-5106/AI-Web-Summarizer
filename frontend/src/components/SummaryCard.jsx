import { useState } from "react";

export default function SummaryCard({ data }) {
  const { url, title, wordCount, truncated, summary } = data;
  const [copied, setCopied] = useState(false);
  const host = new URL(url).hostname.replace(/^www\./, "");

  async function copy() {
    const text = [title, "", summary.tldr, "", ...summary.points.map((p, i) => `${i + 1}. ${p}`), "", url].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <article className="glass panel card">
      <div className="card__meta">
        <span className="eyebrow">{host}</span>
        <span className="eyebrow eyebrow--red">
          {wordCount.toLocaleString("en-GB")} words read{truncated ? " (first part)" : ""} · {summary.readingTimeMinutes} min
          saved
        </span>
      </div>

      <h2 className="card__title">{title}</h2>

      <div className="card__tldr">
        <span className="eyebrow">The short of it</span>
        <p>{summary.tldr}</p>
      </div>

      {summary.points.length > 0 && (
        <>
          <span className="eyebrow">Key points</span>
          <ol className="card__points">
            {summary.points.map((point, i) => (
              <li key={i}>
                <span className="num">{String(i + 1).padStart(2, "0")}</span>
                <span>{point}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      <div className="card__foot">
        <span className="card__model">
          Summarised by {summary.provider} · <code>{summary.model}</code>
        </span>
        <div className="card__actions">
          <button type="button" className="btn btn--ghost" onClick={copy}>
            {copied ? "Copied ✓" : "Copy summary"}
          </button>
          <a className="btn btn--navy" href={url} target="_blank" rel="noreferrer">
            Open original <span aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </article>
  );
}
