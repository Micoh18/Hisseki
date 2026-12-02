export type ArtworkVariant = "day" | "night" | "sketch" | "progress" | "empty";

type Props = {
  variant?: ArtworkVariant;
  stage?: 0 | 1 | 2 | 3;
  className?: string;
};

export function Artwork({ variant = "day", stage = 3, className }: Props) {
  if (variant === "empty") {
    return (
      <svg viewBox="0 0 800 620" className={className} role="img" aria-label="Sin imagen">
        <rect width="800" height="620" fill="#ddd9d2" />
      </svg>
    );
  }

  const sketch = variant === "sketch" || stage < 3;
  const night = variant === "night";
  const showFill = variant !== "sketch" && stage >= 2;
  const showInk = stage >= 1 || variant === "sketch" || variant === "day" || variant === "night";
  const sky = night ? "#243044" : sketch && !showFill ? "#f7f4ee" : "#e7e0d4";
  const sun = night ? "#e2b15a" : "#e0b04a";
  const far = night ? "#8ea0b4" : "#c5ced6";
  const mid = night ? "#6d8298" : "#a9b6c2";
  const front = night ? "#152033" : "#1c2c4a";
  const ink = night ? "#d9d3c7" : "#3a3936";

  return (
    <svg viewBox="0 0 800 620" className={className} role="img" aria-label="Ilustración de proceso">
      <rect width="800" height="620" fill={sky} />
      {(showFill || variant === "day" || variant === "night") && stage >= 2 && (
        <circle cx="590" cy="168" r={night ? 54 : 78} fill={sun} />
      )}
      {stage < 2 && <circle cx="590" cy="168" r="78" fill="none" stroke={ink} strokeWidth="2.2" />}
      {showInk && (
        <g fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round">
          <path d="M70 150c40-18 70-8 92 6 28 18 18 8 48-10 22-14 48-6 70 8" />
          <path d="M430 118c36-10 54 8 78 2 20-6 36 4 58-8" />
          {stage >= 1 && <path d="M520 96c22 8 28-6 48-2" />}
        </g>
      )}
      {showFill && (
        <>
          <path d="M0 300c80-40 140-20 210-48 90-36 150 10 250-20 70-20 120 8 180-16 40-16 90 4 160 20v180H0Z" fill={far} />
          <path d="M0 390c90-50 160-10 240-36 100-32 150 24 260-8 80-24 140 10 220-20 30-10 60 0 80 10v180H0Z" fill={mid} />
          <path d="M0 470c70-30 130 10 210-8 90-20 130 36 230 8 90-24 150 20 230-6 40-10 80 8 130 16v140H0Z" fill={front} />
        </>
      )}
      {!showFill && stage >= 1 && (
        <g fill="none" stroke={ink} strokeWidth="2">
          <path d="M0 340c90-46 160-8 240-40 100-40 160 20 260-10 90-26 160 16 300 8" />
          <path d="M0 430c80-36 150 6 230-18 110-32 150 30 250 4 100-26 160 18 320 6" />
          <path d="M0 510c100-20 160 16 250-4 120-24 160 28 260 6 90-18 150 20 290 10" />
        </g>
      )}
      {variant === "sketch" && stage >= 3 && (
        <g fill="none" stroke="#b7b3aa" strokeWidth="1.6">
          <circle cx="590" cy="150" r="70" />
          <path d="M40 360c120-50 180 0 280-30 140-40 180 30 300 0 80-16 120 10 180 8" />
          <path d="M20 450c140-30 200 20 320-10 150-36 180 24 300 4 70-8 110 12 160 10" />
          <path d="M0 530c160-16 220 18 340 0 150-22 200 20 280 8 80-10 120 8 180 12" />
        </g>
      )}
    </svg>
  );
}

export function stageForTime(seconds: number, markers: { seconds: number }[]): 0 | 1 | 2 | 3 {
  const [m1, m2, m3] = markers;
  if (!m1 || seconds < m1.seconds) return 0;
  if (!m2 || seconds < m2.seconds) return 1;
  if (!m3 || seconds < m3.seconds) return 2;
  return 3;
}
