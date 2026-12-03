import type {
  DataProvenance,
  DataTier,
  ExecutionCurveResult,
  OhlcvCandle,
  PoolRiskAudit,
  PoolSummary,
  PoolTrade,
  SolanaMintAudit,
  WalletRiskReport,
} from '../shared/types';

export interface HealthResponse {
  status: string;
  dataTier: DataTier;
  hasApiKey: boolean;
  solanaRpc: string;
  benchmark?: {
    solUsd: number;
    solChange24h: number;
    usdcUsd: number;
    provenance: DataProvenance;
  };
  error?: string;
}

export interface PoolBundleResponse {
  pool: PoolSummary;
  candles: OhlcvCandle[];
  trades: PoolTrade[];
  comparablePools: PoolSummary[];
  mintAudit: SolanaMintAudit;
  riskAudit: PoolRiskAudit;
  defaultExecution: ExecutionCurveResult;
  provenance: {
    pool: DataProvenance;
    ohlcv: DataProvenance;
    trades: DataProvenance;
    comparablePools: DataProvenance;
  };
}

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || data?.message || `HTTP ${res.status}`);
  }
  return data as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return apiGet<HealthResponse>('/api/health');
}

export function fetchTrendingPools(): Promise<{ pools: PoolSummary[]; provenance: DataProvenance }> {
  return apiGet('/api/pools/trending');
}

export function searchPools(q: string): Promise<{ pools: PoolSummary[]; provenance: DataProvenance }> {
  return apiGet(`/api/pools/search?q=${encodeURIComponent(q)}`);
}

export function fetchPoolBundle(
  address: string,
  timeframe: 'hour' | 'day' | 'minute' = 'hour',
  limit = 168,
  aggregate = 1,
): Promise<PoolBundleResponse> {
  return apiGet(
    `/api/pools/${encodeURIComponent(address)}/bundle?timeframe=${timeframe}&limit=${limit}&aggregate=${aggregate}`,
  );
}

export function fetchWalletRisk(address: string): Promise<WalletRiskReport> {
  return apiGet(`/api/wallet/${encodeURIComponent(address)}`);
}

export async function testSolanaAction(poolAddress: string, amountUsd: number): Promise<{
  manifest: unknown;
  actionMeta: unknown;
  guardResult: unknown;
}> {
  const [manifest, actionMeta, guardRes] = await Promise.all([
    apiGet('/actions.json'),
    apiGet(`/api/actions/risk-check?pool=${encodeURIComponent(poolAddress)}&budgetBps=100`),
    fetch(
      `/api/actions/risk-check?pool=${encodeURIComponent(poolAddress)}&amountUsd=${encodeURIComponent(String(amountUsd))}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: 'BlinkInspectorDemoAccount' }),
      },
    ).then((r) => r.json()),
  ]);
  return { manifest, actionMeta, guardResult: guardRes };
}

export function fmtUsd(v: number | null | undefined, compact = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const neg = v < 0 ? '-' : '';
  const abs = Math.abs(v);
  if (compact) {
    if (abs >= 1e9) return `${neg}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${neg}$${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${neg}$${(abs / 1e3).toFixed(1)}K`;
  }
  if (abs > 0 && abs < 0.0001) return `${neg}$${abs.toExponential(2)}`;
  if (abs > 0 && abs < 0.01) return `${neg}$${abs.toFixed(6)}`;
  if (abs > 0 && abs < 1) return `${neg}$${abs.toFixed(4)}`;
  return `${neg}$${abs.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtPct(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)}%`;
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 5)}…${addr.slice(-4)}`;
}
