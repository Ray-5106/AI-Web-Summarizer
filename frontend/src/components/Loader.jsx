import { useEffect, useState } from "react";

// The backend does everything in one request, so these steps just rotate
// to show that something is happening while we wait.
const STEPS = ["Fetching the page", "Stripping out menus and ads", "Reading it with AI", "Writing the summary"];

export default function Loader() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1800);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="glass panel loader" role="status">
      <div className="loader__head">
        <span className="disc" aria-hidden="true" />
        <div>
          <span className="eyebrow eyebrow--red">Now playing</span>
          <p className="loader__title">Loading...</p>
        </div>
      </div>

      <div className="staff" aria-hidden="true">
        <span className="clef">𝄞</span>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`note ${i <= step ? "note--on" : ""} ${i % 2 ? "note--red" : ""}`} style={{ left: `${18 + i * 20}%`, top: `${[34, 10, 22, 4][i]}px` }}>
            ♪
          </span>
        ))}
      </div>

      <div className="progress" aria-hidden="true">
        <span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
      </div>
      <p className="loader__step">
        <b>
          Bar {step + 1} of {STEPS.length}
        </b>{" "}
        · {STEPS[step]}
      </p>
    </div>
  );
}
