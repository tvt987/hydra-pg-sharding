import type { MvccTimePoint } from "../engine";

interface MvccBloatChartProps {
  trajectory: MvccTimePoint[];
  triggerBloatPct: number;
  triggerLabel: string;
}

export default function MvccBloatChart({
  trajectory,
  triggerBloatPct,
  triggerLabel,
}: MvccBloatChartProps) {
  const width = 680;
  const height = 250;
  const padLeft = 46;
  const padRight = 22;
  const padTop = 22;
  const padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxHour = Math.max(1, trajectory[trajectory.length - 1]?.hour ?? 24);
  const maxBloat = Math.max(
    25,
    Math.ceil((Math.max(triggerBloatPct, ...trajectory.map((p) => p.deadTupleBloatPct)) + 5) / 10) *
      10
  );

  const xForHour = (h: number) => padLeft + (h / maxHour) * plotW;
  const yForPct = (pct: number) => padTop + plotH - (pct / maxBloat) * plotH;

  const linePath = trajectory
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${xForHour(p.hour).toFixed(1)} ${yForPct(p.deadTupleBloatPct).toFixed(1)}`)
    .join(" ");

  const areaPath =
    trajectory.length > 1
      ? `${linePath} L ${xForHour(maxHour).toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${padLeft} ${(padTop + plotH).toFixed(1)} Z`
      : "";

  const triggerY = yForPct(Math.min(maxBloat, triggerBloatPct));
  const yTicks = [0, Math.round(maxBloat * 0.25), Math.round(maxBloat * 0.5), Math.round(maxBloat * 0.75), maxBloat];

  return (
    <div className="w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label="PostgreSQL MVCC Dead-Tuple Bloat Sawtooth Trajectory"
      >
        <defs>
          <linearGradient id="mvccBloatFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D97706" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#D97706" stopOpacity="0.03" />
          </linearGradient>
        </defs>
        <rect width={width} height={height} fill="#FCFBF8" rx="8" />

        {yTicks.map((t) => {
          const y = yForPct(t);
          return (
            <g key={t}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#E5E2D7" strokeWidth="1" />
              <text x={padLeft - 8} y={y + 3.5} textAnchor="end" fontSize="10" fontFamily="JetBrains Mono" fill="#6B7280">
                {t}%
              </text>
            </g>
          );
        })}

        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const hr = Math.round(maxHour * frac);
          const x = xForHour(hr);
          return (
            <text
              key={frac}
              x={x}
              y={height - 12}
              textAnchor="middle"
              fontSize="10"
              fontFamily="JetBrains Mono"
              fill="#6B7280"
            >
              +{hr}h
            </text>
          );
        })}

        {/* Autovacuum trigger line */}
        <line
          x1={padLeft}
          y1={triggerY}
          x2={width - padRight}
          y2={triggerY}
          stroke="#059669"
          strokeWidth="1.5"
          strokeDasharray="6 4"
        />
        <text
          x={width - padRight - 4}
          y={Math.max(14, triggerY - 5)}
          textAnchor="end"
          fontSize="10"
          fontFamily="JetBrains Mono"
          fontWeight="600"
          fill="#047857"
        >
          {triggerLabel}: {triggerBloatPct.toFixed(1)}%
        </text>

        {/* Vacuum sweep vertical ticks */}
        {trajectory
          .filter((p) => p.vacuumTriggered)
          .map((p) => {
            const x = xForHour(p.hour);
            return (
              <line
                key={p.hour}
                x1={x}
                y1={padTop}
                x2={x}
                y2={padTop + plotH}
                stroke="#059669"
                strokeWidth="1"
                opacity="0.22"
              />
            );
          })}

        {areaPath && <path d={areaPath} fill="url(#mvccBloatFill)" />}
        {linePath && (
          <path d={linePath} fill="none" stroke="#D97706" strokeWidth="2.5" strokeLinejoin="round" />
        )}

        {trajectory
          .filter((p) => p.vacuumTriggered)
          .slice(0, 24)
          .map((p) => (
            <circle
              key={`dot-${p.hour}`}
              cx={xForHour(p.hour)}
              cy={yForPct(p.deadTupleBloatPct)}
              r="3.2"
              fill="#059669"
              stroke="#FFFFFF"
              strokeWidth="1.2"
            />
          ))}
      </svg>
    </div>
  );
}
