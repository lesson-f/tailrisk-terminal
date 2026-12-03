import React from 'react';
import { Activity, ShieldCheck, Wallet } from 'lucide-react';
import type { HealthResponse } from '../api';
import { fmtPct, fmtUsd, shortAddr } from '../api';

interface HeaderProps {
  health: HealthResponse | null;
  connectedWallet: string | null;
  onConnectWallet: () => void;
  onOpenWalletTab: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  health,
  connectedWallet,
  onConnectWallet,
  onOpenWalletTab,
}) => {
  const solUsd = health?.benchmark?.solUsd;
  const solChg = health?.benchmark?.solChange24h;
  const tier = health?.dataTier || 'public';

  return (
    <header className="top-header">
      <div className="brand-group">
        <div className="brand-mark">TR</div>
        <div>
          <div className="brand-title">
            TailRisk Terminal
            <span className="pill pill-violet" style={{ padding: '2px 7px', fontSize: 10 }}>
              SOLANA DEX QUANT
            </span>
          </div>
          <div className="brand-sub">
            Long-Tail Liquidity, CLMM LP Stress-Test &amp; Slippage-Aware Execution Risk
          </div>
        </div>
      </div>

      <div className="header-metrics">
        {solUsd ? (
          <div className="pill mono">
            <Activity size={13} color="#38bdf8" />
            <span>SOL {fmtUsd(solUsd)}</span>
            <span className={solChg && solChg >= 0 ? 'text-pos' : 'text-neg'}>
              {fmtPct(solChg, 1)}
            </span>
          </div>
        ) : null}

        <div className={`pill ${tier === 'pro' ? 'pill-emerald' : 'pill-cyan'}`}>
          <ShieldCheck size={13} />
          <span>
            {tier === 'pro'
              ? 'CoinGecko Analyst/Pro API'
              : tier === 'demo'
                ? 'CoinGecko Demo + Onchain API'
                : 'CoinGecko Public Onchain API'}
          </span>
        </div>

        <button
          className={connectedWallet ? 'btn btn-sm' : 'btn btn-primary btn-sm'}
          onClick={connectedWallet ? onOpenWalletTab : onConnectWallet}
          title="Connect Phantom/Solflare or inspect a Solana treasury address"
        >
          <Wallet size={13} />
          <span className="mono">
            {connectedWallet ? shortAddr(connectedWallet) : 'Connect Solana Wallet'}
          </span>
        </button>
      </div>
    </header>
  );
};
