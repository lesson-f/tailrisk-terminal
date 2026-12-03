import React, { useMemo, useState } from 'react';
import { ExternalLink, Gauge, Shield, Zap } from 'lucide-react';
import type { PoolRiskAudit, PoolSummary, PoolTrade } from '../../shared/types';
import { simulateExecutionCurve } from '../../shared/quant';
import { fmtUsd, shortAddr, testSolanaAction } from '../api';
import { ImpactBarChart } from './SvgCharts';

interface ExecutionTabProps {
  pool: PoolSummary;
  trades: PoolTrade[];
  riskAudit: PoolRiskAudit;
}

export const ExecutionTab: React.FC<ExecutionTabProps> = ({ pool, trades, riskAudit }) => {
  const [maxSlippageBudgetBps, setMaxSlippageBudgetBps] = useState(100);
  const [feeTierBps, setFeeTierBps] = useState(pool.estimatedFeeBps);
  const [stressedDepthPct, setStressedDepthPct] = useState(45);
  const [blinkOrderUsd, setBlinkOrderUsd] = useState(5000);
  const [blinkLoading, setBlinkLoading] = useState(false);
  const [blinkOutput, setBlinkOutput] = useState<{
    manifest: unknown;
    actionMeta: unknown;
    guardResult: unknown;
  } | null>(null);

  React.useEffect(() => {
    setFeeTierBps(pool.estimatedFeeBps);
    setBlinkOutput(null);
  }, [pool.address, pool.estimatedFeeBps]);

  const curve = useMemo(
    () =>
      simulateExecutionCurve(
        pool.reserveUsd,
        feeTierBps,
        maxSlippageBudgetBps,
        0.05,
        stressedDepthPct / 100,
      ),
    [pool.reserveUsd, feeTierBps, maxSlippageBudgetBps, stressedDepthPct],
  );

  const handleRunBlinkGuard = async () => {
    setBlinkLoading(true);
    try {
      const res = await testSolanaAction(pool.address, blinkOrderUsd);
      setBlinkOutput(res);
    } catch (err) {
      setBlinkOutput({
        manifest: null,
        actionMeta: null,
        guardResult: { error: err instanceof Error ? err.message : 'Blink check failed' },
      });
    } finally {
      setBlinkLoading(false);
    }
  };

  const of = riskAudit.orderflow;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Execution Sizing & Price-Impact Simulator */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Gauge size={15} color="#38bdf8" />
              Order-Size Price-Impact Curve &amp; Max Safe Execution Cap
            </h3>
            <div className="card-sub">
              Computes baseline constant-product impact and conservative CLMM active-depth impact from live CoinGecko reserves
            </div>
          </div>
        </div>

        <div className="controls-grid">
          <div className="field">
            <label>
              <span>Max Slippage Budget</span>
              <span className="mono">{maxSlippageBudgetBps} bps ({(maxSlippageBudgetBps / 100).toFixed(2)}%)</span>
            </label>
            <input
              type="range"
              min={30}
              max={400}
              step={10}
              value={maxSlippageBudgetBps}
              onChange={(e) => setMaxSlippageBudgetBps(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label>
              <span>Pool DEX Fee</span>
              <span className="mono">{feeTierBps} bps</span>
            </label>
            <input
              type="range"
              min={1}
              max={100}
              value={feeTierBps}
              onChange={(e) => setFeeTierBps(Number(e.target.value))}
            />
          </div>

          <div className="field">
            <label>
              <span>Stressed CLMM Active Depth</span>
              <span className="mono">{stressedDepthPct}% of half-TVL</span>
            </label>
            <input
              type="range"
              min={20}
              max={90}
              step={5}
              value={stressedDepthPct}
              onChange={(e) => setStressedDepthPct(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="kpi-grid" style={{ marginBottom: 14 }}>
          <div className="kpi-box">
            <div className="kpi-label">Max Safe Order (Baseline)</div>
            <div className="kpi-val mono text-cyan">{fmtUsd(curve.maxSafeOrderUsd, true)}</div>
            <div className="kpi-foot mono">Total cost ≤ {maxSlippageBudgetBps} bps</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Max Safe Order (Stressed CLMM)</div>
            <div className="kpi-val mono text-pos">{fmtUsd(curve.maxSafeOrderStressedUsd, true)}</div>
            <div className="kpi-foot mono">Conservative active tick depth</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">One-Side Pool Depth</div>
            <div className="kpi-val mono">{fmtUsd(curve.effectiveOneSideDepthUsd, true)}</div>
            <div className="kpi-foot mono">Stressed: {fmtUsd(curve.stressedOneSideDepthUsd, true)}</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Empirical P95 Trade Size</div>
            <div className="kpi-val mono">{fmtUsd(of.p95TradeUsd)}</div>
            <div className="kpi-foot mono">Median: {fmtUsd(of.medianTradeUsd)} · Max: {fmtUsd(of.largestTradeUsd)}</div>
          </div>
        </div>

        <div style={{ marginBottom: 14 }}>
          <ImpactBarChart
            budgetBps={maxSlippageBudgetBps}
            points={curve.points.map((p) => ({
              label: p.orderSizeUsd >= 1000 ? `$${p.orderSizeUsd / 1000}k` : `$${p.orderSizeUsd}`,
              baselineBps: p.totalCostBps,
              stressedBps: p.stressedTotalCostBps,
            }))}
          />
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Order Size</th>
                <th>AMM Impact</th>
                <th>Stressed Impact</th>
                <th>DEX + Priority Fee</th>
                <th>Total Cost (Base)</th>
                <th>Total Cost (Stressed)</th>
                <th>Est. Stressed Loss</th>
                <th>Guard Status</th>
              </tr>
            </thead>
            <tbody className="mono">
              {curve.points.map((pt) => {
                const badgeCls =
                  pt.riskTier === 'safe'
                    ? 'pill-emerald'
                    : pt.riskTier === 'caution'
                      ? 'pill-cyan'
                      : pt.riskTier === 'warning'
                        ? 'pill-amber'
                        : 'pill-red';
                return (
                  <tr key={pt.orderSizeUsd}>
                    <td>{fmtUsd(pt.orderSizeUsd)}</td>
                    <td>{pt.ammPriceImpactBps.toFixed(1)} bps</td>
                    <td>{pt.stressedClmmImpactBps.toFixed(1)} bps</td>
                    <td>{(pt.dexFeeBps + pt.priorityFeeBps).toFixed(1)} bps</td>
                    <td>{pt.totalCostBps.toFixed(1)} bps</td>
                    <td className={pt.stressedTotalCostBps > maxSlippageBudgetBps ? 'text-neg' : 'text-pos'}>
                      {pt.stressedTotalCostBps.toFixed(1)} bps
                    </td>
                    <td>{fmtUsd(pt.stressedSlippageUsd)}</td>
                    <td>
                      <span className={`pill ${badgeCls}`} style={{ padding: '2px 8px', fontSize: 10 }}>
                        {pt.riskTier.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Solana Actions / Blink Pre-Trade Risk Guard */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Zap size={15} color="#a78bfa" />
              Live Solana Action / Dialect Blink Pre-Trade Risk Guard
            </h3>
            <div className="card-sub">
              Spec-compliant Solana Actions endpoint (<code>/actions.json</code> + <code>/api/actions/risk-check</code>) enforcing CoinGecko slippage guardrails before swap execution
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              className="input mono"
              style={{ width: 120 }}
              type="number"
              min={50}
              step={500}
              value={blinkOrderUsd}
              onChange={(e) => setBlinkOrderUsd(Math.max(50, Number(e.target.value) || 1000))}
            />
            <button className="btn btn-primary btn-sm" onClick={handleRunBlinkGuard} disabled={blinkLoading}>
              <Shield size={13} />
              {blinkLoading ? 'Testing Blink…' : 'Test Live Solana Action'}
            </button>
          </div>
        </div>

        {blinkOutput ? (
          <div className="two-col">
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary)' }}>
                GET /api/actions/risk-check (Solana Action Metadata)
              </div>
              <div className="code-block">{JSON.stringify(blinkOutput.actionMeta, null, 2)}</div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary)' }}>
                POST /api/actions/risk-check (Pre-Trade Guard Verdict)
              </div>
              <div className="code-block">{JSON.stringify(blinkOutput.guardResult, null, 2)}</div>
            </div>
          </div>
        ) : (
          <div className="code-block">
            {`Solana Action Manifest: GET /actions.json\nAction Endpoint:        GET /api/actions/risk-check?pool=${pool.address}&budgetBps=${maxSlippageBudgetBps}\nClick "Test Live Solana Action" to inspect the live spec-compliant Blink payload & risk verdict.`}
          </div>
        )}
      </div>

      {/* Real Recent On-Chain Pool Swaps (Orderflow Analysis) */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Live Pool Orderflow &amp; Recent On-Chain Swaps ({of.sampleTrades} trades)</h3>
            <div className="card-sub">
              Buy Volume: {fmtUsd(of.buyVolumeUsd, true)} ({of.buyRatioPct.toFixed(1)}%) · Sell Volume:{' '}
              {fmtUsd(of.sellVolumeUsd, true)} · Unique Wallets: {of.uniqueTraders} · Anomalous Flags:{' '}
              {of.anomalousCount}
            </div>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time (UTC)</th>
                <th>Side</th>
                <th>Size (USD)</th>
                <th>Exec Price</th>
                <th>Wallet</th>
                <th>Flag</th>
                <th>Solscan</th>
              </tr>
            </thead>
            <tbody className="mono">
              {trades.slice(0, 18).map((t, idx) => (
                <tr key={`${t.txHash}-${idx}`}>
                  <td>{t.timestamp ? t.timestamp.replace('T', ' ').slice(5, 19) : '—'}</td>
                  <td className={t.kind === 'buy' ? 'text-pos' : 'text-neg'}>{t.kind.toUpperCase()}</td>
                  <td>{fmtUsd(t.volumeUsd)}</td>
                  <td>{fmtUsd(t.priceUsd)}</td>
                  <td>{shortAddr(t.traderAddress)}</td>
                  <td>
                    {t.isAnomalous ? (
                      <span className="pill pill-red" style={{ padding: '1px 6px', fontSize: 10 }}>ANOMALOUS</span>
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>Normal</span>
                    )}
                  </td>
                  <td>
                    {t.txHash ? (
                      <a
                        href={`https://solscan.io/tx/${t.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: 'var(--accent-cyan)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        {shortAddr(t.txHash)} <ExternalLink size={10} />
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
