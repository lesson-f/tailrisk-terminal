import React, { useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { PoolSummary } from '../../shared/types';
import { fmtPct, fmtUsd } from '../api';

interface PoolSidebarProps {
  pools: PoolSummary[];
  selectedAddress: string | null;
  loading: boolean;
  activeQuery: string;
  onSelectPool: (address: string) => void;
  onSearch: (query: string) => void;
  onRefreshTrending: () => void;
}

const PRESETS = [
  { label: 'Trending', q: '' },
  { label: 'SOL', q: 'SOL' },
  { label: 'JUP', q: 'JUP' },
  { label: 'BONK', q: 'BONK' },
  { label: 'RWA / Stocks', q: 'x' },
];

export const PoolSidebar: React.FC<PoolSidebarProps> = ({
  pools,
  selectedAddress,
  loading,
  activeQuery,
  onSelectPool,
  onSearch,
  onRefreshTrending,
}) => {
  const [input, setInput] = useState(activeQuery);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch(input.trim());
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '0.04em' }}>
            SOLANA POOL SCANNER
          </span>
          <button
            className="btn btn-sm"
            onClick={() => {
              setInput('');
              onRefreshTrending();
            }}
            disabled={loading}
            title="Reload live trending Solana pools from CoinGecko"
          >
            <RefreshCw size={11} />
            Live
          </button>
        </div>

        <form className="search-box" onSubmit={handleSubmit}>
          <input
            className="input"
            placeholder="Search symbol, pool, or mint…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button className="btn" type="submit" disabled={loading} aria-label="Search pools">
            <Search size={13} />
          </button>
        </form>

        <div className="chip-row">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className={`chip ${activeQuery === p.q ? 'active' : ''}`}
              onClick={() => {
                setInput(p.q);
                if (p.q === '') onRefreshTrending();
                else onSearch(p.q);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="pool-list">
        {loading && pools.length === 0 ? (
          <div style={{ padding: 16, fontSize: 12, color: 'var(--text-muted)' }}>
            Fetching live Solana pools from CoinGecko API…
          </div>
        ) : pools.length === 0 ? (
          <div style={{ padding: 16, fontSize: 12, color: 'var(--text-muted)' }}>
            No Solana pools matched that query. Try another symbol or mint address.
          </div>
        ) : (
          pools.map((pool) => {
            const selected = pool.address === selectedAddress;
            const chg = pool.priceChange24hPct;
            return (
              <button
                key={pool.address}
                type="button"
                className={`pool-item ${selected ? 'selected' : ''}`}
                onClick={() => onSelectPool(pool.address)}
              >
                <div className="pool-item-top">
                  <span className="pool-name" title={pool.name}>
                    {pool.name}
                  </span>
                  <span className="pool-dex">{pool.dexId.replace(/-/g, ' ')}</span>
                </div>
                <div className="pool-item-meta mono">
                  <span>{fmtUsd(pool.priceUsd)}</span>
                  <span className={chg >= 0 ? 'text-pos' : 'text-neg'}>{fmtPct(chg, 1)}</span>
                </div>
                <div className="pool-item-meta mono" style={{ marginTop: 2, fontSize: 10.5, color: 'var(--text-muted)' }}>
                  <span>TVL {fmtUsd(pool.reserveUsd, true)}</span>
                  <span>24h {fmtUsd(pool.volume24hUsd, true)}</span>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div
        style={{
          padding: '8px 12px',
          borderTop: '1px solid var(--border)',
          fontSize: 10.5,
          color: 'var(--text-muted)',
          display: 'flex',
          justifyContent: 'space-between',
        }}
      >
        <span>Data by CoinGecko API</span>
        <span className="mono">{pools.length} pools</span>
      </div>
    </aside>
  );
};
