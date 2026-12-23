import React, { useEffect, useMemo } from 'react';

interface OrderCelebrationProps {
  onDone: () => void;
}

const CELEBRATION_COLORS = [
  '#F26722', // Twiggy orange
  '#FFB020', // Warm gold
  '#13866B', // Fresh emerald
  '#FF5C8A', // Festive coral-pink
  '#3B82F6', // Sky blue
  '#8B5CF6', // Playful violet
];

interface BalloonSpec {
  id: number;
  leftPct: number;
  size: number;
  color: string;
  delayMs: number;
  durationMs: number;
  popAtY: number;
  swayPx: number;
}

interface RibbonSpec {
  id: number;
  leftPct: number;
  color: string;
  width: number;
  height: number;
  delayMs: number;
  durationMs: number;
  driftX: number;
  spinDeg: number;
  isCurl: boolean;
}

export const OrderCelebration: React.FC<OrderCelebrationProps> = ({ onDone }) => {
  const balloons = useMemo<BalloonSpec[]>(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        id: i,
        leftPct: 6 + ((i * 6.8) % 88) + (i % 2 === 0 ? -1.5 : 1.5),
        size: 38 + (i % 4) * 8,
        color: CELEBRATION_COLORS[i % CELEBRATION_COLORS.length],
        delayMs: (i % 5) * 140 + Math.floor(i / 5) * 190,
        durationMs: 1950 + (i % 4) * 260,
        popAtY: 16 + (i % 4) * 10,
        swayPx: (i % 2 === 0 ? 1 : -1) * (14 + (i % 3) * 10),
      })),
    []
  );

  const ribbons = useMemo<RibbonSpec[]>(
    () =>
      Array.from({ length: 34 }, (_, i) => ({
        id: i,
        leftPct: 3 + ((i * 2.95) % 94),
        color: CELEBRATION_COLORS[(i + 2) % CELEBRATION_COLORS.length],
        width: i % 3 === 0 ? 9 : 7,
        height: i % 2 === 0 ? 28 : 20,
        delayMs: (i % 7) * 90 + Math.floor(i / 7) * 150,
        durationMs: 2400 + (i % 5) * 280,
        driftX: (i % 2 === 0 ? 1 : -1) * (25 + (i % 5) * 16),
        spinDeg: (i % 2 === 0 ? 1 : -1) * (540 + (i % 4) * 180),
        isCurl: i % 2 === 0,
      })),
    []
  );

  useEffect(() => {
    const timer = window.setTimeout(onDone, 4000);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
      aria-hidden="true"
    >
      {/* Rising & popping balloons */}
      {balloons.map((b) => (
        <div
          key={`balloon-${b.id}`}
          className="celebration-balloon-track absolute bottom-[-110px]"
          style={
            {
              left: `${b.leftPct}%`,
              '--delay': `${b.delayMs}ms`,
              '--duration': `${b.durationMs}ms`,
              '--pop-y': `-${100 - b.popAtY}vh`,
              '--sway-x': `${b.swayPx}px`,
            } as React.CSSProperties
          }
        >
          {/* Balloon body that scales up and pops */}
          <div
            className="celebration-balloon-body relative flex flex-col items-center"
            style={
              {
                '--delay': `${b.delayMs}ms`,
                '--duration': `${b.durationMs}ms`,
              } as React.CSSProperties
            }
          >
            <svg
              width={b.size}
              height={Math.round(b.size * 1.25)}
              viewBox="0 0 48 60"
              fill="none"
            >
              <ellipse cx="24" cy="22" rx="19" ry="21" fill={b.color} />
              <ellipse cx="17" cy="14" rx="5.5" ry="9" fill="white" fillOpacity="0.34" transform="rotate(-18 17 14)" />
              <path d="M21 42.5L24 46L27 42.5H21Z" fill={b.color} />
              <path
                d="M24 46C22 50 26 54 23 59"
                stroke="#64748B"
                strokeWidth="1.2"
                strokeLinecap="round"
                fill="none"
                strokeOpacity="0.65"
              />
            </svg>
          </div>

          {/* Pop burst ring & sparks triggered right as the balloon pops */}
          <div
            className="celebration-pop-burst absolute left-1/2 top-4 -translate-x-1/2 -translate-y-1/2"
            style={
              {
                '--pop-delay': `${b.delayMs + Math.round(b.durationMs * 0.78)}ms`,
              } as React.CSSProperties
            }
          >
            {Array.from({ length: 8 }, (_, s) => (
              <span
                key={s}
                className="celebration-pop-spark"
                style={
                  {
                    backgroundColor: b.color,
                    '--angle': `${s * 45}deg`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        </div>
      ))}

      {/* Falling & swirling ribbons */}
      {ribbons.map((r) => (
        <div
          key={`ribbon-${r.id}`}
          className="celebration-ribbon absolute top-[-40px]"
          style={
            {
              left: `${r.leftPct}%`,
              '--delay': `${r.delayMs}ms`,
              '--duration': `${r.durationMs}ms`,
              '--drift-x': `${r.driftX}px`,
              '--spin': `${r.spinDeg}deg`,
            } as React.CSSProperties
          }
        >
          {r.isCurl ? (
            <svg width="18" height={r.height + 10} viewBox="0 0 18 38" fill="none">
              <path
                d="M9 1C15 5 3 10 9 15C15 20 3 25 9 30C12 33 10 36 8 37"
                stroke={r.color}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <span
              className="block rounded-sm shadow-sm"
              style={{
                width: `${r.width}px`,
                height: `${r.height}px`,
                backgroundColor: r.color,
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
};
