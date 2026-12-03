import React, { useMemo, useState } from 'react';
import { Layers, Sliders } from 'lucide-react';
import type { LPSimulationParams, OhlcvCandle, PoolSummary } from '../../shared/types';
import { simulateLPPosition } from '../../shared/quant';
import { fmtPct, fmtUsd } from '../api';
import { MultiLineChart } from './SvgCharts';

interface LPPlannerTabProps {
  pool: PoolSummary;
  candles: OhlcvCandle[];
  comparablePools: PoolSummary[];
  timeframe: 'hour' | 'day';
  onChangeTimeframe: (tf: 'hour' | 'day') => void;
  onSelectPool: (address: string) => void;
}

export const LPPlannerTab: React.FC<LPPlannerTabProps> = ({
  pool,
  candles,
  comparablePools,
  timeframe,
  onChangeTimeframe,
  onSelectPool,
}) => {
  const [depositUsd, setDepositUsd] = useState(10_000);
  const [mode, setMode] = useState<'clmm' | 'full_range'>('clmm');
  const [rangeLowerPct, setRangeLowerPct] = useState(-18);
  const [rangeUpperPct, setRangeUpperPct] = useState(22);
  const [feeTierBps, setFeeTierBps] = useState(pool.estimatedFeeBps);
  const [avgPoolConcentration, setAvgPoolConcentration] = useState(3.0);

  // Sync default fee tier when pool changes
  React.useEffect(() => {
    setFeeTierBps(pool.estimatedFeeBps);
  }, [pool.address, pool.estimatedFeeBps]);

  const sim = useMemo(() => {
    if (candles.length < 2) return null;
    const params: LPSimulationParams = {
      depositUsd,
      mode,
      rangeLowerPct,
      rangeUpperPct,
      feeTierBps,
      avgPoolConcentration,
    };
    try {
      return simulateLPPosition(pool, candles, params);
    } catch {
      return null;
    }
  }, [pool, candles, depositUsd, mode, rangeLowerPct, rangeUpperPct, feeTierBps, avgPoolConcentration]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Sliders size={15} color="#a78bfa" />
              CLMM &amp; Full-Range LP Stress-Test (Real CoinGecko Historical Pool OHLCV)
            </h3>
            <div className="card-sub">
              Exact fee accrual during in-range candles vs. impermanent loss &amp; 50/50 HODL benchmark
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className={`btn btn-sm ${timeframe === 'hour' ? 'btn-primary' : ''}`}
              onClick={() => onChangeTimeframe('hour')}
            >
              7D Hourly (168h)
            </button>
            <button
              className={`btn btn-sm ${timeframe === 'day' ? 'btn-primary' : ''}`}
              onClick={() => onChangeTimeframe('day')}
            >
              90D Daily
            </button>
          </div>
        </div>

        <div className="controls-grid">
          <div className="field">
            <label>Liquidity Model</label>
            <select
              className="input"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'clmm' | 'full_range')}
            >
              <option value="clmm">Concentrated (CLMM)</option>
              <option value="full_range">Full-Range (CPMM)</option>
            </select>
          </div>

          <div className="field">
            <label>Position Deposit (USD)</label>
            <input
              className="input mono"
              type="number"
              min={100}
              step={500}
              value={depositUsd}
              onChange={(e) => setDepositUsd(Math.max(100, Number(e.target.value) || 1000))}
            />
          </div>

          <div className="field">
            <label>
              <span>Fee Tier</span>
              <span className="mono">{feeTierBps} bps ({(feeTierBps / 100).toFixed(2)}%)</span>
            </label>
            <input
              type="range"
              min={1}
              max={100}
              value={feeTierBps}
              onChange={(e) => setFeeTierBps(Number(e.target.value))}
            />
          </div>

          {mode === 'clmm' && (
            <>
              <div className="field">
                <label>
                  <span>Lower Bound</span>
                  <span className="mono">{rangeLowerPct}%</span>
                </label>
                <input
                  type="range"
                  min={-60}
                  max={-3}
                  value={rangeLowerPct}
                  onChange={(e) => setRangeLowerPct(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <label>
                  <span>Upper Bound</span>
                  <span className="mono">+{rangeUpperPct}%</span>
                </label>
                <input
                  type="range"
                  min={3}
                  max={100}
                  value={rangeUpperPct}
                  onChange={(e) => setRangeUpperPct(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <label>
                  <span>Competing LP Conc.</span>
                  <span className="mono">{avgPoolConcentration.toFixed(1)}x</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={8}
                  step={0.5}
                  value={avgPoolConcentration}
                  onChange={(e) => setAvgPoolConcentration(Number(e.target.value))}
                />
              </div>
            </>
          )}
        </div>

        {sim ? (
          <>
            <div className="kpi-grid" style={{ marginBottom: 14 }}>
              <div className="kpi-box">
                <div className="kpi-label">Net LP Value (w/ Fees)</div>
                <div className={`kpi-val mono ${sim.netPnlUsd >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {fmtUsd(sim.finalLpTotalUsd)}
                </div>
                <div className={`kpi-foot mono ${sim.netPnlUsd >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {fmtUsd(sim.netPnlUsd)} ({fmtPct(sim.netPnlPct)})
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Estimated Fees Earned</div>
                <div className="kpi-val mono text-pos">+{fmtUsd(sim.totalFeesEarnedUsd)}</div>
                <div className="kpi-foot mono">
                  Ann. Fee APR: {sim.annualizedFeeAprPct.toFixed(1)}%
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Impermanent Loss</div>
                <div className={`kpi-val mono ${sim.impermanentLossUsd < 0 ? 'text-neg' : 'text-pos'}`}>
                  {fmtUsd(sim.impermanentLossUsd)}
                </div>
                <div className="kpi-foot mono">
                  {fmtPct(sim.impermanentLossPct)} vs initial mix
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">LP vs. 50/50 HODL</div>
                <div className={`kpi-val mono ${sim.netVsHodl50Usd >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {fmtUsd(sim.netVsHodl50Usd)}
                </div>
                <div className="kpi-foot mono">
                  {fmtPct(sim.netVsHodl50Pct)} alpha over HODL
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Active Time In-Range</div>
                <div className={`kpi-val mono ${sim.inRangePct >= 70 ? 'text-pos' : sim.inRangePct >= 40 ? 'text-warn' : 'text-neg'}`}>
                  {sim.inRangePct.toFixed(1)}%
                </div>
                <div className="kpi-foot mono">
                  Efficiency: {sim.capitalEfficiency.toFixed(2)}x · Share {sim.effectiveFeeSharePct.toFixed(3)}%
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Max Drawdown / Breakeven</div>
                <div className="kpi-val mono text-warn">-{sim.maxDrawdownPct.toFixed(1)}%</div>
                <div className="kpi-foot mono">
                  IL Breakeven:{' '}
                  {sim.breakevenDays === null ? 'Never (0 fees)' : `${sim.breakevenDays.toFixed(1)}d`}
                </div>
              </div>
            </div>

            <div className="two-col" style={{ marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Historical Price Path &amp; Active CLMM Range Band
                </div>
                <MultiLineChart
                  timestamps={sim.series.map((s) => s.timestamp)}
                  series={[
                    { name: `${pool.baseToken.symbol} Spot Price`, color: '#38bdf8', values: sim.series.map((s) => s.price) },
                  ]}
                  band={
                    mode === 'clmm'
                      ? {
                          low: sim.priceLower,
                          high: sim.priceUpper,
                          label: `Active Band [${fmtUsd(sim.priceLower)} – ${fmtUsd(sim.priceUpper)}]`,
                        }
                      : null
                  }
                />
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  LP Total Equity vs. LP Ex-Fees vs. 50/50 HODL
                </div>
                <MultiLineChart
                  timestamps={sim.series.map((s) => s.timestamp)}
                  series={[
                    { name: 'LP Total (w/ Fees)', color: '#10b981', values: sim.series.map((s) => s.lpTotalValueUsd) },
                    { name: 'LP Ex-Fees (IL Only)', color: '#ef4444', values: sim.series.map((s) => s.lpValueExFeesUsd), dashed: true },
                    { name: '50/50 HODL', color: '#94a3b8', values: sim.series.map((s) => s.hodl50ValueUsd), dashed: true },
                  ]}
                />
              </div>
            </div>

            <div className="assumptions-box">
              <strong>Transparent Mathematical Model &amp; Assumptions (Auditable):</strong>
              <ul>
                {sim.assumptions.map((a, idx) => (
                  <li key={idx}>{a}</li>
                ))}
              </ul>
            </div>
          </>
        ) : (
          <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
            Not enough historical OHLCV data for this pool to run LP stress test.
          </div>
        )}
      </div>

      {/* Pool Comparator across Solana DEXs (Raydium, Orca, Meteora, PumpSwap) */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Layers size={15} color="#38bdf8" />
              Cross-DEX Pool Comparator for {pool.baseToken.symbol}
            </h3>
            <div className="card-sub">
              Compare TVL, 24h volume, turnover yield potential, and fee tier across Raydium, Orca &amp; Meteora — click any pool to switch
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Pool</th>
                <th>DEX</th>
                <th>TVL (USD)</th>
                <th>24h Volume</th>
                <th>Vol/TVL</th>
                <th>Est. Fee</th>
                <th>Gross Pool APR*</th>
                <th>24h Chg</th>
              </tr>
            </thead>
            <tbody className="mono">
              {comparablePools.map((cp) => {
                const turnover = cp.reserveUsd > 0 ? cp.volume24hUsd / cp.reserveUsd : 0;
                const grossApr = turnover * (cp.estimatedFeeBps / 10_000) * 365 * 100;
                const isCur = cp.address === pool.address;
                return (
                  <tr
                    key={cp.address}
                    className="clickable"
                    onClick={() => onSelectPool(cp.address)}
                    style={isCur ? { background: 'rgba(56, 189, 248, 0.1)' } : undefined}
                  >
                    <td style={{ fontFamily: 'var(--font-sans)', fontWeight: isCur ? 700 : 500 }}>
                      {cp.name} {isCur ? '●' : ''}
                    </td>
                    <td>{cp.dexName}</td>
                    <td>{fmtUsd(cp.reserveUsd, true)}</td>
                    <td>{fmtUsd(cp.volume24hUsd, true)}</td>
                    <td>{turnover.toFixed(2)}x</td>
                    <td>{(cp.estimatedFeeBps / 100).toFixed(2)}%</td>
                    <td className="text-pos">{grossApr > 9999 ? '>9,999%' : `${grossApr.toFixed(1)}%`}</td>
                    <td className={cp.priceChange24hPct >= 0 ? 'text-pos' : 'text-neg'}>
                      {fmtPct(cp.priceChange24hPct, 1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 6 }}>
          *Gross Pool APR = (24h Volume ÷ TVL) × Fee Tier × 365 before impermanent loss or out-of-range downtime. Data by CoinGecko API.
        </div>
      </div>
    </div>
  );
};
