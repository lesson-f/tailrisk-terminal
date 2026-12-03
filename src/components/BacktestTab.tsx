import React, { useMemo, useState } from 'react';
import { Download, TrendingUp } from 'lucide-react';
import type { BacktestParams, BacktestStrategyId, OhlcvCandle, PoolSummary } from '../../shared/types';
import { runSlippageBacktest } from '../../shared/quant';
import { fmtPct, fmtUsd } from '../api';
import { MultiLineChart } from './SvgCharts';

interface BacktestTabProps {
  pool: PoolSummary;
  candles: OhlcvCandle[];
  timeframe: 'hour' | 'day';
  onChangeTimeframe: (tf: 'hour' | 'day') => void;
}

export const BacktestTab: React.FC<BacktestTabProps> = ({
  pool,
  candles,
  timeframe,
  onChangeTimeframe,
}) => {
  const [strategy, setStrategy] = useState<BacktestStrategyId>('ema_crossover');
  const [initialCapitalUsd, setInitialCapitalUsd] = useState(25_000);
  const [feeTierBps, setFeeTierBps] = useState(pool.estimatedFeeBps);
  const [activeDepthPct, setActiveDepthPct] = useState(50);
  const [fastPeriod, setFastPeriod] = useState(8);
  const [slowPeriod, setSlowPeriod] = useState(21);
  const [rsiBuy, setRsiBuy] = useState(32);
  const [rsiSell, setRsiSell] = useState(68);
  const [breakoutWindow, setBreakoutWindow] = useState(14);
  const [trailingStopPct, setTrailingStopPct] = useState(8);

  React.useEffect(() => {
    setFeeTierBps(pool.estimatedFeeBps);
  }, [pool.address, pool.estimatedFeeBps]);

  const result = useMemo(() => {
    if (candles.length < 15) return null;
    const params: BacktestParams = {
      strategy,
      initialCapitalUsd,
      orderSizePct: 100,
      feeTierBps,
      activeDepthRatio: activeDepthPct / 100,
      priorityFeeUsd: 0.05,
      fastPeriod,
      slowPeriod,
      rsiPeriod: 14,
      rsiBuy,
      rsiSell,
      breakoutWindow,
      trailingStopPct,
    };
    try {
      return runSlippageBacktest(pool, candles, params);
    } catch {
      return null;
    }
  }, [
    pool,
    candles,
    strategy,
    initialCapitalUsd,
    feeTierBps,
    activeDepthPct,
    fastPeriod,
    slowPeriod,
    rsiBuy,
    rsiSell,
    breakoutWindow,
    trailingStopPct,
  ]);

  const exportAuditJson = () => {
    if (!result) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            pool: { name: pool.name, address: pool.address, dex: pool.dexName, reserveUsd: pool.reserveUsd },
            attribution: 'Data by CoinGecko API',
            exportedAt: new Date().toISOString(),
            summary: {
              grossReturnPct: result.grossReturnPct,
              netReturnPct: result.netReturnPct,
              buyHoldReturnPct: result.buyHoldReturnPct,
              slippageAndFeeDragPct: result.slippageAndFeeDragPct,
              totalFeesPaidUsd: result.totalFeesPaidUsd,
              totalSlippagePaidUsd: result.totalSlippagePaidUsd,
              winRatePct: result.winRatePct,
              maxDrawdownNetPct: result.maxDrawdownNetPct,
              sharpeNet: result.sharpeNet,
            },
            assumptions: result.assumptions,
            trades: result.trades,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tailrisk-backtest-${pool.baseToken.symbol.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <TrendingUp size={15} color="#10b981" />
              Survivorship-Honest, Slippage-Aware DEX Strategy Backtester
            </h3>
            <div className="card-sub">
              Compares Paper Return (Gross) against Realistic Net Executable Return after DEX fee + AMM size impact + Solana tx cost
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className={`btn btn-sm ${timeframe === 'hour' ? 'btn-primary' : ''}`}
              onClick={() => onChangeTimeframe('hour')}
            >
              7D Hourly
            </button>
            <button
              className={`btn btn-sm ${timeframe === 'day' ? 'btn-primary' : ''}`}
              onClick={() => onChangeTimeframe('day')}
            >
              90D Daily
            </button>
            <button className="btn btn-sm" onClick={exportAuditJson} disabled={!result}>
              <Download size={12} />
              Export Audit JSON
            </button>
          </div>
        </div>

        <div className="controls-grid">
          <div className="field">
            <label>Strategy Rule</label>
            <select
              className="input"
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as BacktestStrategyId)}
            >
              <option value="ema_crossover">EMA Trend Crossover</option>
              <option value="rsi_mean_reversion">RSI Mean Reversion</option>
              <option value="breakout_trailing">Donchian Breakout + Trailing Stop</option>
            </select>
          </div>

          <div className="field">
            <label>Starting Capital (USD)</label>
            <input
              className="input mono"
              type="number"
              min={100}
              step={1000}
              value={initialCapitalUsd}
              onChange={(e) => setInitialCapitalUsd(Math.max(100, Number(e.target.value) || 5000))}
            />
          </div>

          <div className="field">
            <label>
              <span>DEX Fee</span>
              <span className="mono">{feeTierBps} bps</span>
            </label>
            <input type="range" min={1} max={100} value={feeTierBps} onChange={(e) => setFeeTierBps(Number(e.target.value))} />
          </div>

          <div className="field">
            <label>
              <span>Active Depth Assumption</span>
              <span className="mono">{activeDepthPct}%</span>
            </label>
            <input type="range" min={20} max={100} step={5} value={activeDepthPct} onChange={(e) => setActiveDepthPct(Number(e.target.value))} />
          </div>

          {strategy === 'ema_crossover' && (
            <>
              <div className="field">
                <label><span>Fast EMA</span><span className="mono">{fastPeriod} bars</span></label>
                <input type="range" min={3} max={20} value={fastPeriod} onChange={(e) => setFastPeriod(Number(e.target.value))} />
              </div>
              <div className="field">
                <label><span>Slow EMA</span><span className="mono">{slowPeriod} bars</span></label>
                <input type="range" min={Math.max(6, fastPeriod + 2)} max={50} value={slowPeriod} onChange={(e) => setSlowPeriod(Number(e.target.value))} />
              </div>
            </>
          )}

          {strategy === 'rsi_mean_reversion' && (
            <>
              <div className="field">
                <label><span>RSI Entry ≤</span><span className="mono">{rsiBuy}</span></label>
                <input type="range" min={15} max={45} value={rsiBuy} onChange={(e) => setRsiBuy(Number(e.target.value))} />
              </div>
              <div className="field">
                <label><span>RSI Exit ≥</span><span className="mono">{rsiSell}</span></label>
                <input type="range" min={55} max={85} value={rsiSell} onChange={(e) => setRsiSell(Number(e.target.value))} />
              </div>
            </>
          )}

          {strategy === 'breakout_trailing' && (
            <>
              <div className="field">
                <label><span>Breakout Window</span><span className="mono">{breakoutWindow} bars</span></label>
                <input type="range" min={5} max={40} value={breakoutWindow} onChange={(e) => setBreakoutWindow(Number(e.target.value))} />
              </div>
              <div className="field">
                <label><span>Trailing Stop</span><span className="mono">-{trailingStopPct}%</span></label>
                <input type="range" min={2} max={25} value={trailingStopPct} onChange={(e) => setTrailingStopPct(Number(e.target.value))} />
              </div>
            </>
          )}
        </div>

        {result ? (
          <>
            <div className="kpi-grid" style={{ marginBottom: 14 }}>
              <div className="kpi-box">
                <div className="kpi-label">Net Return (After Slippage)</div>
                <div className={`kpi-val mono ${result.netReturnPct >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {fmtPct(result.netReturnPct)}
                </div>
                <div className="kpi-foot mono">Gross (Paper): {fmtPct(result.grossReturnPct)}</div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Hidden Slippage + Fee Drag</div>
                <div className="kpi-val mono text-neg">-{Math.max(0, result.slippageAndFeeDragPct).toFixed(2)}%</div>
                <div className="kpi-foot mono">
                  Slippage {fmtUsd(result.totalSlippagePaidUsd)} · Fees {fmtUsd(result.totalFeesPaidUsd)}
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Buy &amp; Hold Benchmark</div>
                <div className={`kpi-val mono ${result.buyHoldReturnPct >= 0 ? 'text-pos' : 'text-neg'}`}>
                  {fmtPct(result.buyHoldReturnPct)}
                </div>
                <div className="kpi-foot mono">{result.candlesUsed} real candles</div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Win Rate / Trades</div>
                <div className="kpi-val mono">{result.winRatePct.toFixed(1)}%</div>
                <div className="kpi-foot mono">
                  {result.tradeCount} {result.tradeCount === 1 ? 'round-trip' : 'round-trips'} · PF {result.profitFactor ? result.profitFactor.toFixed(2) : '—'}
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Net Max Drawdown</div>
                <div className="kpi-val mono text-warn">-{result.maxDrawdownNetPct.toFixed(1)}%</div>
                <div className="kpi-foot mono">Ann. Net Sharpe: {result.sharpeNet.toFixed(2)}</div>
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <MultiLineChart
                timestamps={result.series.map((s) => s.timestamp)}
                height={250}
                series={[
                  { name: 'Net Executable Equity (After Fee & AMM Impact)', color: '#10b981', values: result.series.map((s) => s.netEquityUsd) },
                  { name: 'Paper Gross Equity (0 Slippage)', color: '#38bdf8', values: result.series.map((s) => s.grossEquityUsd), dashed: true },
                  { name: 'Buy & Hold', color: '#94a3b8', values: result.series.map((s) => s.buyHoldEquityUsd), dashed: true },
                ]}
              />
            </div>

            <div className="assumptions-box" style={{ marginBottom: 14 }}>
              <strong>Backtest Execution Assumptions:</strong>
              <ul>
                {result.assumptions.map((a, idx) => (
                  <li key={idx}>{a}</li>
                ))}
              </ul>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Entry (UTC)</th>
                    <th>Exit (UTC)</th>
                    <th>Size</th>
                    <th>Gross %</th>
                    <th>DEX Fees</th>
                    <th>AMM Slippage</th>
                    <th>Net PnL</th>
                    <th>Exit Trigger</th>
                  </tr>
                </thead>
                <tbody className="mono">
                  {result.trades.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 14 }}>
                        No signals triggered in this window with current parameters. Try tightening EMA periods or switching to 90D Daily.
                      </td>
                    </tr>
                  ) : (
                    result.trades.map((t) => (
                      <tr key={t.id}>
                        <td>{t.id}</td>
                        <td>{new Date(t.entryTime * 1000).toISOString().slice(5, 16).replace('T', ' ')}</td>
                        <td>{new Date(t.exitTime * 1000).toISOString().slice(5, 16).replace('T', ' ')}</td>
                        <td>{fmtUsd(t.sizeUsd)}</td>
                        <td className={t.grossReturnPct >= 0 ? 'text-pos' : 'text-neg'}>{fmtPct(t.grossReturnPct)}</td>
                        <td className="text-warn">{fmtUsd(t.feeCostUsd)}</td>
                        <td className="text-neg">{fmtUsd(t.slippageCostUsd)}</td>
                        <td className={t.netPnlUsd >= 0 ? 'text-pos' : 'text-neg'}>
                          {fmtUsd(t.netPnlUsd)} ({fmtPct(t.netReturnPct)})
                        </td>
                        <td style={{ fontFamily: 'var(--font-sans)', color: 'var(--text-secondary)' }}>{t.exitReason}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
            Not enough historical candles to run backtest.
          </div>
        )}
      </div>
    </div>
  );
};
