import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, ExternalLink, ShieldAlert } from 'lucide-react';
import type { DataProvenance, PoolRiskAudit, PoolSummary, SolanaMintAudit } from '../../shared/types';
import { fmtPct, fmtUsd, shortAddr } from '../api';

interface RiskAuditCardProps {
  pool: PoolSummary;
  mintAudit: SolanaMintAudit;
  riskAudit: PoolRiskAudit;
  provenance: DataProvenance;
}

export const RiskAuditCard: React.FC<RiskAuditCardProps> = ({
  pool,
  mintAudit,
  riskAudit,
  provenance,
}) => {
  const [expanded, setExpanded] = useState(false);

  const turnover = pool.reserveUsd > 0 ? pool.volume24hUsd / pool.reserveUsd : 0;
  const fdvRatio = pool.fdvUsd && pool.reserveUsd > 0 ? pool.fdvUsd / pool.reserveUsd : null;

  return (
    <section className="card">
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>
              {pool.name}
            </h2>
            <span className="pill pill-violet">{pool.dexName}</span>
            <span className="pill mono">Est. Fee {(pool.estimatedFeeBps / 100).toFixed(2)}%</span>
            <a
              className="pill"
              href={`https://solscan.io/account/${pool.address}`}
              target="_blank"
              rel="noreferrer"
              style={{ textDecoration: 'none' }}
            >
              <span className="mono">Pool {shortAddr(pool.address)}</span>
              <ExternalLink size={11} />
            </a>
            <a
              className="pill"
              href={`https://jup.ag/swap/${pool.quoteToken.address}-${pool.baseToken.address}`}
              target="_blank"
              rel="noreferrer"
              style={{ textDecoration: 'none', color: '#34d399' }}
            >
              <span>Jupiter Route</span>
              <ExternalLink size={11} />
            </a>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }} className="mono">
            Base Mint: {pool.baseToken.address} · Source: {provenance.source} · Updated{' '}
            {new Date(provenance.fetchedAt).toLocaleTimeString()}
          </div>
        </div>

        <div className="grade-box">
          <div className={`grade-letter grade-${riskAudit.grade}`}>{riskAudit.grade}</div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700 }}>{riskAudit.label}</div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              Risk Score: {riskAudit.overallScore}/100
            </div>
          </div>
          <button
            className="btn btn-sm"
            onClick={() => setExpanded((e) => !e)}
            style={{ marginLeft: 4 }}
          >
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {expanded ? 'Hide Factors' : 'Audit Factors'}
          </button>
        </div>
      </div>

      {/* Headline Metrics + Live Solana On-Chain SPL Authorities */}
      <div className="kpi-grid">
        <div className="kpi-box">
          <div className="kpi-label">Spot Price (USD)</div>
          <div className="kpi-val mono">{fmtUsd(pool.priceUsd)}</div>
          <div className={`kpi-foot mono ${pool.priceChange24hPct >= 0 ? 'text-pos' : 'text-neg'}`}>
            24h: {fmtPct(pool.priceChange24hPct)} · 1h: {fmtPct(pool.priceChange1hPct)}
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">Pool Liquidity (TVL)</div>
          <div className="kpi-val mono">{fmtUsd(pool.reserveUsd, true)}</div>
          <div className="kpi-foot mono">
            FDV/TVL: {fdvRatio ? `${fdvRatio.toFixed(1)}x` : 'N/A'}
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">24h DEX Volume</div>
          <div className="kpi-val mono">{fmtUsd(pool.volume24hUsd, true)}</div>
          <div className="kpi-foot mono">
            Vol/TVL Turnover: {turnover.toFixed(2)}x/day
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">Solana Mint Authority</div>
          <div className="kpi-val" style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            {mintAudit.verifiedOnChain ? (
              mintAudit.mintAuthority ? (
                <span className="text-warn" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <AlertTriangle size={15} /> Active
                </span>
              ) : (
                <span className="text-pos" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <CheckCircle2 size={15} /> Renounced
                </span>
              )
            ) : (
              <span style={{ color: 'var(--text-muted)' }}>RPC Unverified</span>
            )}
          </div>
          <div className="kpi-foot mono">
            {mintAudit.verifiedOnChain
              ? mintAudit.mintAuthority
                ? shortAddr(mintAudit.mintAuthority)
                : 'Fixed supply (null)'
              : mintAudit.error || 'Solana RPC'}
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">Solana Freeze Authority</div>
          <div className="kpi-val" style={{ fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            {mintAudit.verifiedOnChain ? (
              mintAudit.freezeAuthority ? (
                <span className="text-neg" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <ShieldAlert size={15} /> ACTIVE
                </span>
              ) : (
                <span className="text-pos" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <CheckCircle2 size={15} /> Renounced
                </span>
              )
            ) : (
              <span style={{ color: 'var(--text-muted)' }}>RPC Unverified</span>
            )}
          </div>
          <div className="kpi-foot mono">
            {mintAudit.verifiedOnChain && mintAudit.decimals !== null
              ? `Decimals: ${mintAudit.decimals} · On-chain RPC`
              : 'Live Solana check'}
          </div>
        </div>
      </div>

      {expanded && (
        <div className="factor-grid">
          {riskAudit.factors.map((f) => {
            const pillCls =
              f.severity === 'critical'
                ? 'pill-red'
                : f.severity === 'high'
                  ? 'pill-amber'
                  : f.severity === 'medium'
                    ? 'pill-cyan'
                    : 'pill-emerald';
            return (
              <div className="factor-card" key={f.id}>
                <div className="factor-head">
                  <strong>{f.label}</strong>
                  <span className={`pill ${pillCls}`} style={{ padding: '1px 7px', fontSize: 10 }}>
                    +{f.scoreImpact} pts · {f.severity.toUpperCase()}
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 12, color: 'var(--text-primary)', marginBottom: 4 }}>
                  {f.valueDisplay}
                </div>
                <div style={{ color: 'var(--text-secondary)', lineHeight: 1.4 }}>{f.explanation}</div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
