import React, { useCallback, useEffect, useState } from 'react';
import { Gauge, Layers, TrendingUp, Wallet } from 'lucide-react';
import type { PoolSummary } from '../shared/types';
import {
  fetchHealth,
  fetchPoolBundle,
  fetchTrendingPools,
  searchPools,
  type HealthResponse,
  type PoolBundleResponse,
} from './api';
import { Header } from './components/Header';
import { PoolSidebar } from './components/PoolSidebar';
import { RiskAuditCard } from './components/RiskAuditCard';
import { LPPlannerTab } from './components/LPPlannerTab';
import { ExecutionTab } from './components/ExecutionTab';
import { BacktestTab } from './components/BacktestTab';
import { WalletRiskTab } from './components/WalletRiskTab';

type TabKey = 'lp' | 'execution' | 'backtest' | 'wallet';

interface SolanaProvider {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey: { toString: () => string } }>;
}

declare global {
  interface Window {
    solana?: SolanaProvider;
    phantom?: { solana?: SolanaProvider };
    solflare?: SolanaProvider;
  }
}

export const App: React.FC = () => {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [pools, setPools] = useState<PoolSummary[]>([]);
  const [poolsLoading, setPoolsLoading] = useState(true);
  const [activeQuery, setActiveQuery] = useState('');

  const [selectedAddress, setSelectedAddress] = useState<string | null>(null);
  const [timeframe, setTimeframe] = useState<'hour' | 'day'>('hour');
  const [bundle, setBundle] = useState<PoolBundleResponse | null>(null);
  const [bundleLoading, setBundleLoading] = useState(false);
  const [bundleError, setBundleError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('lp');
  const [connectedWallet, setConnectedWallet] = useState<string | null>(null);

  const loadTrending = useCallback(async () => {
    setPoolsLoading(true);
    setActiveQuery('');
    try {
      const res = await fetchTrendingPools();
      setPools(res.pools);
      if (!selectedAddress && res.pools.length > 0) {
        // Prefer a mature, liquid Solana pool (> $500k TVL & bounded 24h swing) for clean initial demo visualization
        const preferred =
          res.pools.find((p) => p.reserveUsd >= 500_000 && Math.abs(p.priceChange24hPct) < 50) ||
          res.pools.find((p) => p.reserveUsd >= 100_000) ||
          res.pools[0];
        setSelectedAddress(preferred.address);
      }
    } catch (err) {
      setBundleError(err instanceof Error ? err.message : 'Failed to load Solana trending pools');
    } finally {
      setPoolsLoading(false);
    }
  }, [selectedAddress]);

  const handleSearch = async (query: string) => {
    setPoolsLoading(true);
    setActiveQuery(query);
    try {
      const res = await searchPools(query);
      setPools(res.pools);
      if (res.pools.length > 0) {
        setSelectedAddress(res.pools[0].address);
      }
    } catch (err) {
      setBundleError(err instanceof Error ? err.message : 'Pool search failed');
    } finally {
      setPoolsLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth().then(setHealth).catch(() => null);
    loadTrending();
  }, []);

  useEffect(() => {
    if (!selectedAddress) return;
    let cancelled = false;
    setBundleLoading(true);
    setBundleError(null);

    const limit = timeframe === 'hour' ? 168 : 90;
    fetchPoolBundle(selectedAddress, timeframe, limit, 1)
      .then((res) => {
        if (!cancelled) setBundle(res);
      })
      .catch((err) => {
        if (!cancelled) setBundleError(err instanceof Error ? err.message : 'Failed to load pool data');
      })
      .finally(() => {
        if (!cancelled) setBundleLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedAddress, timeframe]);

  const handleConnectWallet = async () => {
    const provider = window.phantom?.solana || window.solana || window.solflare;
    if (provider) {
      try {
        const res = await provider.connect();
        setConnectedWallet(res.publicKey.toString());
        setActiveTab('wallet');
        return;
      } catch {
        // User declined or wallet locked -> fall through to wallet tab manual inspector
      }
    }
    setActiveTab('wallet');
  };

  return (
    <div className="app-shell">
      <Header
        health={health}
        connectedWallet={connectedWallet}
        onConnectWallet={handleConnectWallet}
        onOpenWalletTab={() => setActiveTab('wallet')}
      />

      <div className="workspace">
        <PoolSidebar
          pools={pools}
          selectedAddress={selectedAddress}
          loading={poolsLoading}
          activeQuery={activeQuery}
          onSelectPool={(addr) => {
            setSelectedAddress(addr);
            if (activeTab === 'wallet') setActiveTab('lp');
          }}
          onSearch={handleSearch}
          onRefreshTrending={loadTrending}
        />

        <main className="main-content">
          {bundleError && (
            <div className="pill pill-red" style={{ borderRadius: 8, padding: '10px 14px' }}>
              Error fetching live pool data: {bundleError}
            </div>
          )}

          {bundleLoading && !bundle ? (
            <div className="card" style={{ padding: 36, textAlign: 'center', color: 'var(--text-secondary)' }}>
              Loading live CoinGecko pool OHLCV, recent swaps, cross-DEX pools, and Solana Mainnet SPL mint authorities…
            </div>
          ) : null}

          {bundle && (
            <RiskAuditCard
              pool={bundle.pool}
              mintAudit={bundle.mintAudit}
              riskAudit={bundle.riskAudit}
              provenance={bundle.provenance.pool}
            />
          )}

          <nav className="tab-bar" role="tablist">
            <button
              className={`tab-btn ${activeTab === 'lp' ? 'active' : ''}`}
              onClick={() => setActiveTab('lp')}
            >
              <Layers size={14} />
              LP Stress-Test &amp; Pool Compare
            </button>
            <button
              className={`tab-btn ${activeTab === 'execution' ? 'active' : ''}`}
              onClick={() => setActiveTab('execution')}
            >
              <Gauge size={14} />
              Execution Slippage &amp; Blink Guard
            </button>
            <button
              className={`tab-btn ${activeTab === 'backtest' ? 'active' : ''}`}
              onClick={() => setActiveTab('backtest')}
            >
              <TrendingUp size={14} />
              Slippage-Aware Backtester
            </button>
            <button
              className={`tab-btn ${activeTab === 'wallet' ? 'active' : ''}`}
              onClick={() => setActiveTab('wallet')}
            >
              <Wallet size={14} />
              Solana Wallet / Treasury Exit-Risk
            </button>
          </nav>

          {activeTab === 'lp' && bundle && (
            <LPPlannerTab
              pool={bundle.pool}
              candles={bundle.candles}
              comparablePools={bundle.comparablePools}
              timeframe={timeframe}
              onChangeTimeframe={setTimeframe}
              onSelectPool={(addr) => setSelectedAddress(addr)}
            />
          )}

          {activeTab === 'execution' && bundle && (
            <ExecutionTab
              pool={bundle.pool}
              trades={bundle.trades}
              riskAudit={bundle.riskAudit}
            />
          )}

          {activeTab === 'backtest' && bundle && (
            <BacktestTab
              pool={bundle.pool}
              candles={bundle.candles}
              timeframe={timeframe}
              onChangeTimeframe={setTimeframe}
            />
          )}

          {activeTab === 'wallet' && (
            <WalletRiskTab
              connectedWallet={connectedWallet}
              onConnectWallet={handleConnectWallet}
              onJumpToPool={(addr) => {
                setSelectedAddress(addr);
                setActiveTab('lp');
              }}
            />
          )}
        </main>
      </div>

      <footer className="footer-bar">
        <div>
          <strong>TailRisk Terminal</strong> — Built for the Solana Long Tail Hackathon (Trading &amp; Financial Markets Track)
        </div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>
            Market &amp; Onchain Pool Data by{' '}
            <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
              CoinGecko API
            </a>
          </span>
          <span>·</span>
          <span>On-chain verification via Solana Mainnet RPC</span>
          <span>·</span>
          <a href="/actions.json" target="_blank" rel="noreferrer">
            Solana Actions Manifest
          </a>
        </div>
      </footer>
    </div>
  );
};
