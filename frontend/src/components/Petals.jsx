// A few cherry blossom petals drifting across the hero, same idea as my portfolio.
// Positions are fixed (not random) so the layout is identical on every load.
const PETALS = [
  { left: "6%", delay: "0s", duration: "13s", size: 12 },
  { left: "18%", delay: "4s", duration: "16s", size: 9 },
  { left: "31%", delay: "8s", duration: "14s", size: 11 },
  { left: "47%", delay: "2s", duration: "18s", size: 8 },
  { left: "62%", delay: "6s", duration: "15s", size: 12 },
  { left: "74%", delay: "1s", duration: "17s", size: 10 },
  { left: "86%", delay: "9s", duration: "13s", size: 9 },
  { left: "94%", delay: "5s", duration: "19s", size: 11 }
];

export default function Petals() {
  return (
    <div className="petals" aria-hidden="true">
      {PETALS.map((p, i) => (
        <span
          key={i}
          style={{
            left: p.left,
            width: p.size,
            height: p.size * 0.7,
            animationDelay: p.delay,
            animationDuration: p.duration
          }}
        />
      ))}
    </div>
  );
}
