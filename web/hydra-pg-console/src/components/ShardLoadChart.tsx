import type { ShardLoadSnapshot } from "../engine";

interface ShardLoadChartProps {
  shardsBefore: ShardLoadSnapshot[];
  shardsAfter: ShardLoadSnapshot[];
  beforeLabel: string;
  afterLabel: string;
  idealLabel: string;
  skewBeforePct: number;
  skewAfterPct: number;
}

export default function ShardLoadChart({
  shardsBefore,
  shardsAfter,
  beforeLabel,
  afterLabel,
  idealLabel,
  skewBeforePct,
  skewAfterPct,
}: ShardLoadChartProps) {
  const beforeMap = new Map(shardsBefore.map((s) => [s.shardId, s.loadSharePct]));
  const ids = shardsAfter.map((s) => s.shardId);
  const maxPct = Math.max(
    90,
    ...shardsBefore.map((s) => s.loadSharePct),
    ...shardsAfter.map((s) => s.loadSharePct)
  );
  const idealAfterPct = 100 / Math.max(1, ids.length);

  const width = 680;
  const height = 250;
  const padLeft = 44;
  const padRight = 18;
  const padTop = 26;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yForPct = (pct: number) => padTop + plotH - (pct / maxPct) * plotH;
  const idealY = yForPct(idealAfterPct);
  const groupW = plotW / Math.max(1, ids.length);
  const barW = Math.max(8, Math.min(22, groupW * 0.34));

  return (
    <div className="w-full overflow-hidden">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tech">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#374151]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#DC2626]" />
            {beforeLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#374151]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#059669]" />
            {afterLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#1D4ED8]">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-[#1D4ED8]" />
            {idealLabel} ({idealAfterPct.toFixed(1)}%)
          </span>
        </div>
        <div className="rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 font-semibold text-[#047857]">
          HOOVER SKEW: {skewBeforePct.toFixed(1)}% -&gt; {skewAfterPct.toFixed(1)}%
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label="Shard Load Distribution Before and After Rebalance"
      >
        <rect width={width} height={height} fill="#FCFBF8" rx="8" />

        {[0, 25, 50, 75].map((tick) => {
          const y = yForPct(tick);
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#E5E2D7"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fontFamily="JetBrains Mono"
                fill="#6B7280"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        <line
          x1={padLeft}
          y1={idealY}
          x2={width - padRight}
          y2={idealY}
          stroke="#1D4ED8"
          strokeWidth="1.5"
          strokeDasharray="5 4"
        />

        {shardsAfter.map((afterShard, idx) => {
          const beforeVal = beforeMap.get(afterShard.shardId) ?? 0;
          const afterVal = afterShard.loadSharePct;
          const gx = padLeft + idx * groupW + groupW / 2;

          const bH = (beforeVal / maxPct) * plotH;
          const aH = (afterVal / maxPct) * plotH;
          const isHotBefore = beforeVal > 40;

          return (
            <g key={afterShard.shardId}>
              <rect
                x={gx - barW - 2}
                y={padTop + plotH - bH}
                width={barW}
                height={Math.max(1, bH)}
                rx="3"
                fill={isHotBefore ? "#DC2626" : "#FCA5A5"}
              />
              <rect
                x={gx + 2}
                y={padTop + plotH - aH}
                width={barW}
                height={Math.max(1, aH)}
                rx="3"
                fill={afterShard.isSplitTarget ? "#0284C7" : "#059669"}
              />
              {isHotBefore && (
                <text
                  x={gx - barW / 2 - 2}
                  y={Math.max(13, padTop + plotH - bH - 5)}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono"
                  fill="#DC2626"
                >
                  {beforeVal.toFixed(0)}%
                </text>
              )}
              <text
                x={gx + barW / 2 + 2}
                y={Math.max(13, padTop + plotH - aH - 5)}
                textAnchor="middle"
                fontSize="9"
                fontWeight="600"
                fontFamily="JetBrains Mono"
                fill={afterShard.isSplitTarget ? "#0284C7" : "#047857"}
              >
                {afterVal.toFixed(1)}%
              </text>
              <text
                x={gx}
                y={height - 14}
                textAnchor="middle"
                fontSize="10"
                fontFamily="JetBrains Mono"
                fill="#374151"
                fontWeight="600"
              >
                {afterShard.shardId.replace("shard-", "S")}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
