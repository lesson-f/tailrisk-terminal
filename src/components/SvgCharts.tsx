import React from 'react';
import { fmtUsd } from '../api';

export interface LineSeries {
  name: string;
  color: string;
  values: number[];
  dashed?: boolean;
}

interface MultiLineChartProps {
  timestamps: number[];
  series: LineSeries[];
  height?: number;
  band?: { low: number; high: number; label?: string } | null;
  valueFormatter?: (v: number) => string;
}

function formatAxisTime(ts: number): string {
  const d = new Date(ts * 1000);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}h`;
}

export const MultiLineChart: React.FC<MultiLineChartProps> = ({
  timestamps,
  series,
  height = 230,
  band = null,
  valueFormatter = (v) => fmtUsd(v, Math.abs(v) >= 1000),
}) => {
  const width = 680;
  const padL = 74;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals: number[] = [];
  for (const s of series) {
    for (const v of s.values) {
      if (Number.isFinite(v)) allVals.push(v);
    }
  }
  if (band && Number.isFinite(band.low) && Number.isFinite(band.high)) {
    allVals.push(band.low, band.high);
  }

  if (timestamps.length < 2 || allVals.length === 0) {
    return (
      <div style={{ height, display: 'grid', placeItems: 'center', color: 'var(--text-muted)', fontSize: 12 }}>
        Not enough historical data points to render chart.
      </div>
    );
  }

  const rawMin = Math.min(...allVals);
  let minV = rawMin;
  let maxV = Math.max(...allVals);
  if (minV === maxV) {
    minV *= 0.95;
    maxV *= 1.05;
  }
  const margin = (maxV - minV) * 0.08;
  minV = rawMin >= 0 ? Math.max(0, minV - margin) : minV - margin;
  maxV += margin;

  const xOf = (idx: number) => padL + (idx / Math.max(1, timestamps.length - 1)) * plotW;
  const yOf = (val: number) => padT + ((maxV - val) / Math.max(1e-12, maxV - minV)) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxV - t * (maxV - minV));
  const xTickIdxs = [0, Math.floor((timestamps.length - 1) * 0.33), Math.floor((timestamps.length - 1) * 0.66), timestamps.length - 1];

  return (
    <div>
      <div className="chart-legend">
        {series.map((s) => (
          <span key={s.name}>
            <span className="legend-dot" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
        {band && Number.isFinite(band.high) && (
          <span>
            <span className="legend-dot" style={{ background: 'rgba(167, 139, 250, 0.65)' }} />
            {band.label || 'CLMM Active Range'}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', background: '#090d14', borderRadius: 8, border: '1px solid var(--border)' }}
      >
        {/* Horizontal gridlines */}
        {yTicks.map((val, i) => {
          const y = yOf(val);
          return (
            <g key={i}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#1b2434" strokeWidth={1} />
              <text
                x={padL - 8}
                y={y + 3.5}
                textAnchor="end"
                fill="#64748b"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
              >
                {valueFormatter(val)}
              </text>
            </g>
          );
        })}

        {/* Optional CLMM active price band */}
        {band && Number.isFinite(band.low) && Number.isFinite(band.high) && (
          <g>
            <rect
              x={padL}
              y={Math.max(padT, yOf(band.high))}
              width={plotW}
              height={Math.max(2, Math.min(padT + plotH, yOf(band.low)) - Math.max(padT, yOf(band.high)))}
              fill="rgba(167, 139, 250, 0.14)"
            />
            <line
              x1={padL}
              x2={width - padR}
              y1={yOf(band.high)}
              y2={yOf(band.high)}
              stroke="#a78bfa"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
            <line
              x1={padL}
              x2={width - padR}
              y1={yOf(band.low)}
              y2={yOf(band.low)}
              stroke="#a78bfa"
              strokeWidth={1}
              strokeDasharray="4 4"
            />
          </g>
        )}

        {/* Series paths */}
        {series.map((s) => {
          const d = s.values
            .map((v, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`)
            .join(' ');
          return (
            <path
              key={s.name}
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? '5 4' : undefined}
            />
          );
        })}

        {/* X axis ticks */}
        {xTickIdxs.map((idx, i) => (
          <text
            key={i}
            x={xOf(idx)}
            y={height - 8}
            textAnchor={i === 0 ? 'start' : i === xTickIdxs.length - 1 ? 'end' : 'middle'}
            fill="#64748b"
            fontSize={10}
            fontFamily="JetBrains Mono, monospace"
          >
            {formatAxisTime(timestamps[idx])}
          </text>
        ))}
      </svg>
    </div>
  );
};

interface ImpactBarChartProps {
  points: Array<{
    label: string;
    baselineBps: number;
    stressedBps: number;
  }>;
  budgetBps: number;
  height?: number;
}

export const ImpactBarChart: React.FC<ImpactBarChartProps> = ({ points, budgetBps, height = 220 }) => {
  const width = 680;
  const padL = 56;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxBps = Math.max(budgetBps * 1.5, ...points.map((p) => p.stressedBps), 100);
  const cappedMax = Math.min(maxBps, Math.max(budgetBps * 4, 600));
  const yOf = (bps: number) => padT + ((cappedMax - Math.min(bps, cappedMax)) / cappedMax) * plotH;
  const groupW = plotW / Math.max(1, points.length);

  return (
    <div>
      <div className="chart-legend">
        <span><span className="legend-dot" style={{ background: '#38bdf8' }} />Baseline AMM Cost (bps)</span>
        <span><span className="legend-dot" style={{ background: '#f59e0b' }} />Stressed CLMM ≤ Guard</span>
        <span><span className="legend-dot" style={{ background: '#ef4444' }} />Stressed CLMM &gt; Guard ({budgetBps} bps)</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', background: '#090d14', borderRadius: 8, border: '1px solid var(--border)' }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
          const val = cappedMax * (1 - t);
          const y = yOf(val);
          return (
            <g key={i}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#1b2434" strokeWidth={1} />
              <text x={padL - 8} y={y + 3.5} textAnchor="end" fill="#64748b" fontSize={10} fontFamily="JetBrains Mono, monospace">
                {Math.round(val)}bp
              </text>
            </g>
          );
        })}

        {points.map((p, idx) => {
          const cx = padL + idx * groupW + groupW * 0.16;
          const barW = Math.max(8, groupW * 0.3);
          const yBase = yOf(p.baselineBps);
          const yStress = yOf(p.stressedBps);
          const bottom = padT + plotH;

          return (
            <g key={p.label}>
              <rect x={cx} y={yBase} width={barW} height={Math.max(1, bottom - yBase)} fill="#38bdf8" rx={2} />
              <rect
                x={cx + barW + 3}
                y={yStress}
                width={barW}
                height={Math.max(1, bottom - yStress)}
                fill={p.stressedBps > budgetBps ? '#ef4444' : '#f59e0b'}
                rx={2}
              />
              <text
                x={cx + barW}
                y={height - 10}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize={10}
                fontFamily="JetBrains Mono, monospace"
              >
                {p.label}
              </text>
            </g>
          );
        })}

        {/* Slippage Guard Threshold Line */}
        <line
          x1={padL}
          x2={width - padR}
          y1={yOf(budgetBps)}
          y2={yOf(budgetBps)}
          stroke="#ef4444"
          strokeWidth={1.5}
          strokeDasharray="5 4"
        />
      </svg>
    </div>
  );
};
