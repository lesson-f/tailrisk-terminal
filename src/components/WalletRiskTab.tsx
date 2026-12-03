import React, { useState } from 'react';
import { Search, ShieldAlert, Wallet } from 'lucide-react';
import type { WalletRiskReport } from '../../shared/types';
import { fetchWalletRisk, fmtUsd, shortAddr } from '../api';

interface WalletRiskTabProps {
  connectedWallet: string | null;
  onConnectWallet: () => void;
  onJumpToPool: (poolAddress: string) => void;
}

// Well-known public Solana addresses for zero-wallet instant demonstration
const SAMPLE_ADDRESSES = [
  {
    label: 'Jupiter Fee Vault',
    address: 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',
  },
  {
    label: 'Toly (.sol)',
    address: '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY',
  },
  {
    label: 'Raydium Authority',
    address: '5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1',
  },
];

export const WalletRiskTab: React.FC<WalletRiskTabProps> = ({
  connectedWallet,
  onConnectWallet,
  onJumpToPool,
}) => {
  const [address, setAddress] = useState(connectedWallet || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<WalletRiskReport | null>(null);

  React.useEffect(() => {
    if (connectedWallet && !address) {
      setAddress(connectedWallet);
    }
  }, [connectedWallet, address]);

  const runInspection = async (target: string) => {
    const clean = target.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWalletRisk(clean);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wallet risk inspection failed');
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Wallet size={15} color="#a78bfa" />
              Solana Wallet &amp; DAO Treasury Exit-Liquidity Risk Auditor
            </h3>
            <div className="card-sub">
              Reads live SOL + SPL &amp; Token-2022 balances via Solana Mainnet RPC, prices holdings via CoinGecko batch onchain prices, and stress-tests full-exit slippage
            </div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={onConnectWallet}>
            <Wallet size={13} />
            {connectedWallet ? `Connected: ${shortAddr(connectedWallet)}` : 'Connect Phantom / Solflare'}
          </button>
        </div>

        <form
          style={{ display: 'flex', gap: 8, marginBottom: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            runInspection(address);
          }}
        >
          <input
            className="input mono"
            placeholder="Paste any Solana wallet or multisig treasury address (base58)…"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <button className="btn btn-primary" type="submit" disabled={loading || !address.trim()}>
            <Search size={13} />
            {loading ? 'Auditing…' : 'Audit Exit Risk'}
          </button>
        </form>

        <div className="chip-row" style={{ marginBottom: 12 }}>
          <span style={{ fontSize: 11, color: 'var(--text-muted)', alignSelf: 'center' }}>Quick public addresses:</span>
          {SAMPLE_ADDRESSES.map((s) => (
            <button
              key={s.address}
              type="button"
              className="chip"
              onClick={() => {
                setAddress(s.address);
                runInspection(s.address);
              }}
            >
              {s.label} ({shortAddr(s.address)})
            </button>
          ))}
        </div>

        {error && (
          <div className="pill pill-red" style={{ borderRadius: 8, padding: '8px 12px', display: 'flex', gap: 8 }}>
            <ShieldAlert size={14} />
            <span>{error}</span>
          </div>
        )}

        {report && (
          <>
            <div className="kpi-grid" style={{ marginBottom: 14 }}>
              <div className="kpi-box">
                <div className="kpi-label">Total Priced Portfolio</div>
                <div className="kpi-val mono">{fmtUsd(report.totalValueUsd, true)}</div>
                <div className="kpi-foot mono">
                  {report.solBalance.toFixed(3)} SOL · {report.pricedTokenCount} priced / {report.unpricedTokenCount} unpriced
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Concentration (HHI)</div>
                <div
                  className={`kpi-val mono ${report.hhiConcentration > 5000 ? 'text-neg' : report.hhiConcentration > 2500 ? 'text-warn' : 'text-pos'}`}
                >
                  {report.hhiConcentration.toLocaleString()}
                </div>
                <div className="kpi-foot mono">
                  Largest asset: {report.largestHoldingPct.toFixed(1)}% (10,000 = single asset)
                </div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Weighted Exit Cost</div>
                <div className={`kpi-val mono ${report.weightedExitCostBps > 200 ? 'text-neg' : 'text-cyan'}`}>
                  {report.weightedExitCostBps.toFixed(1)} bps
                </div>
                <div className="kpi-foot mono">Est. full-exit loss: {fmtUsd(report.estimatedFullExitLossUsd)}</div>
              </div>

              <div className="kpi-box">
                <div className="kpi-label">Illiquid / Unpriced Tail</div>
                <div className={`kpi-val mono ${report.illiquidExposurePct > 20 ? 'text-neg' : 'text-pos'}`}>
                  {report.illiquidExposurePct.toFixed(1)}%
                </div>
                <div className="kpi-foot mono">Assets with &gt;250 bps exit impact</div>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Balance</th>
                    <th>Price (CG)</th>
                    <th>Value (USD)</th>
                    <th>Weight</th>
                    <th>Deepest Solana Pool</th>
                    <th>Est. Exit Cost</th>
                    <th>Tier</th>
                  </tr>
                </thead>
                <tbody className="mono">
                  {report.holdings.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 14 }}>
                        No positive SOL or SPL balances found for this address.
                      </td>
                    </tr>
                  ) : (
                    report.holdings.map((h) => {
                      const tierCls =
                        h.liquidityTier === 'liquid'
                          ? 'pill-emerald'
                          : h.liquidityTier === 'moderate'
                            ? 'pill-cyan'
                            : h.liquidityTier === 'illiquid'
                              ? 'pill-red'
                              : 'pill-amber';
                      return (
                        <tr
                          key={h.mint}
                          className={h.topPoolAddress ? 'clickable' : undefined}
                          onClick={() => h.topPoolAddress && onJumpToPool(h.topPoolAddress)}
                        >
                          <td style={{ fontFamily: 'var(--font-sans)', fontWeight: 600 }}>
                            {h.symbol}{' '}
                            <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                              {shortAddr(h.mint)}
                            </span>
                          </td>
                          <td>{h.balanceUi.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
                          <td>{fmtUsd(h.priceUsd)}</td>
                          <td>{fmtUsd(h.valueUsd)}</td>
                          <td>{h.allocationPct.toFixed(1)}%</td>
                          <td style={{ fontFamily: 'var(--font-sans)' }}>
                            {h.topPoolName ? (
                              <span>
                                {h.topPoolName}{' '}
                                <span className="mono" style={{ color: 'var(--text-muted)' }}>
                                  ({fmtUsd(h.topPoolReserveUsd, true)})
                                </span>
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className={h.estimatedExitCostBps && h.estimatedExitCostBps > 200 ? 'text-neg' : ''}>
                            {h.estimatedExitCostBps !== null
                              ? `${h.estimatedExitCostBps.toFixed(1)} bps (${fmtUsd(h.estimatedExitLossUsd)})`
                              : '—'}
                          </td>
                          <td>
                            <span className={`pill ${tierCls}`} style={{ padding: '2px 7px', fontSize: 10 }}>
                              {h.liquidityTier.toUpperCase()}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
