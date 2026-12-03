import type {
  DataProvenance,
  DataTier,
  OhlcvCandle,
  PoolSummary,
  PoolTrade,
  TokenRef,
} from '../shared/types.js';
import { inferFeeTierBps } from '../shared/quant.js';

interface CacheEntry<T> {
  value: T;
  fetchedAt: string;
  expiresAt: number;
  endpoint: string;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
let lastPublicRequestMs = 0;

export function getApiConfig(): { tier: DataTier; hasKey: boolean; onchainBase: string; marketBase: string } {
  const key = (process.env.COINGECKO_API_KEY || '').trim();
  const requestedTier = (process.env.COINGECKO_API_TIER || '').trim().toLowerCase();

  if (key && requestedTier === 'pro') {
    return {
      tier: 'pro',
      hasKey: true,
      onchainBase: 'https://pro-api.coingecko.com/api/v3/onchain',
      marketBase: 'https://pro-api.coingecko.com/api/v3',
    };
  }
  if (key && requestedTier === 'demo') {
    return {
      tier: 'demo',
      hasKey: true,
      onchainBase: 'https://api.geckoterminal.com/api/v2',
      marketBase: 'https://api.coingecko.com/api/v3',
    };
  }
  return {
    tier: 'public',
    hasKey: false,
    onchainBase: 'https://api.geckoterminal.com/api/v2',
    marketBase: 'https://api.coingecko.com/api/v3',
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithCache<T>(
  cacheKey: string,
  url: string,
  ttlMs: number,
  headers: Record<string, string>,
  isPublicThrottle: boolean,
): Promise<{ data: T; fetchedAt: string; cached: boolean; endpoint: string }> {
  const now = Date.now();
  const hit = cache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return {
      data: hit.value as T,
      fetchedAt: hit.fetchedAt,
      cached: true,
      endpoint: hit.endpoint,
    };
  }

  const existing = inflight.get(cacheKey);
  if (existing) {
    return (await existing) as { data: T; fetchedAt: string; cached: boolean; endpoint: string };
  }

  const work = (async () => {
    try {
      if (isPublicThrottle) {
        const elapsed = Date.now() - lastPublicRequestMs;
        if (elapsed < 600) {
          await sleep(600 - elapsed);
        }
        lastPublicRequestMs = Date.now();
      }

      let res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'TailRiskTerminal/1.0 (+https://github.com/tailrisk-terminal)',
          ...headers,
        },
      });

      if (res.status === 429) {
        const retryAfterSec = Number(res.headers.get('retry-after') || '2');
        await sleep(Math.min(5000, Math.max(1200, retryAfterSec * 1000)));
        lastPublicRequestMs = Date.now();
        res = await fetch(url, {
          headers: {
            Accept: 'application/json',
            'User-Agent': 'TailRiskTerminal/1.0',
            ...headers,
          },
        });
      }

      if (!res.ok) {
        if (hit) {
          return {
            data: hit.value as T,
            fetchedAt: hit.fetchedAt,
            cached: true,
            endpoint: hit.endpoint,
          };
        }
        const text = await res.text().catch(() => '');
        throw new Error(`CoinGecko API HTTP ${res.status}: ${text.slice(0, 180)}`);
      }

      const json = (await res.json()) as T;
      const fetchedAt = new Date().toISOString();
      cache.set(cacheKey, {
        value: json,
        fetchedAt,
        expiresAt: Date.now() + ttlMs,
        endpoint: url.replace(/\?.*$/, ''),
      });

      return {
        data: json,
        fetchedAt,
        cached: false,
        endpoint: url.replace(/\?.*$/, ''),
      };
    } finally {
      inflight.delete(cacheKey);
    }
  })();

  inflight.set(cacheKey, work);
  return work;
}

function buildOnchainHeaders(): Record<string, string> {
  const cfg = getApiConfig();
  const key = (process.env.COINGECKO_API_KEY || '').trim();
  if (cfg.tier === 'pro' && key) {
    return { 'x-cg-pro-api-key': key };
  }
  return {};
}

function buildMarketHeaders(): Record<string, string> {
  const cfg = getApiConfig();
  const key = (process.env.COINGECKO_API_KEY || '').trim();
  if (cfg.tier === 'pro' && key) return { 'x-cg-pro-api-key': key };
  if (cfg.tier === 'demo' && key) return { 'x-cg-demo-api-key': key };
  return {};
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function nullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

interface RawIncludedItem {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
}

interface RawPoolItem {
  id: string;
  attributes?: Record<string, unknown>;
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

function parsePoolsPayload(payload: { data?: RawPoolItem | RawPoolItem[]; included?: RawIncludedItem[] }): PoolSummary[] {
  const includedMap = new Map<string, RawIncludedItem>();
  for (const item of payload.included || []) {
    includedMap.set(`${item.type}:${item.id}`, item);
  }

  const rawList = Array.isArray(payload.data)
    ? payload.data
    : payload.data
      ? [payload.data]
      : [];

  return rawList
    .filter((p) => p && p.attributes)
    .map((p) => {
      const a = p.attributes || {};
      const baseId = p.relationships?.base_token?.data?.id || '';
      const quoteId = p.relationships?.quote_token?.data?.id || '';
      const dexId = p.relationships?.dex?.data?.id || 'solana-dex';

      const baseInc = includedMap.get(`token:${baseId}`)?.attributes || {};
      const quoteInc = includedMap.get(`token:${quoteId}`)?.attributes || {};
      const dexInc = includedMap.get(`dex:${dexId}`)?.attributes || {};

      const name = String(a.name || 'UNKNOWN / UNKNOWN');
      const [symA, symB] = name.split('/').map((s) => s.trim().split(' ')[0]);

      const baseToken: TokenRef = {
        address: String(baseInc.address || baseId.replace(/^solana_/, '')),
        symbol: String(baseInc.symbol || symA || 'BASE'),
        name: String(baseInc.name || symA || 'Base Token'),
        priceUsd: num(a.base_token_price_usd),
        imageUrl: typeof baseInc.image_url === 'string' && !baseInc.image_url.includes('missing.png')
          ? baseInc.image_url
          : undefined,
      };

      const quoteToken: TokenRef = {
        address: String(quoteInc.address || quoteId.replace(/^solana_/, '')),
        symbol: String(quoteInc.symbol || symB || 'QUOTE'),
        name: String(quoteInc.name || symB || 'Quote Token'),
        priceUsd: num(a.quote_token_price_usd),
        imageUrl: typeof quoteInc.image_url === 'string' && !quoteInc.image_url.includes('missing.png')
          ? quoteInc.image_url
          : undefined,
      };

      const vol = (a.volume_usd as Record<string, unknown>) || {};
      const pct = (a.price_change_percentage as Record<string, unknown>) || {};
      const txnsH24 = ((a.transactions as Record<string, unknown>)?.h24 as Record<string, unknown>) || {};

      return {
        id: p.id,
        address: String(a.address || p.id.replace(/^solana_/, '')),
        name,
        dexId,
        dexName: String(dexInc.name || dexId),
        baseToken,
        quoteToken,
        priceUsd: num(a.base_token_price_usd),
        priceNative: num(a.base_token_price_native_currency),
        reserveUsd: num(a.reserve_in_usd),
        fdvUsd: nullableNum(a.fdv_usd),
        marketCapUsd: nullableNum(a.market_cap_usd),
        volume24hUsd: num(vol.h24),
        volume6hUsd: num(vol.h6),
        volume1hUsd: num(vol.h1),
        priceChange24hPct: num(pct.h24),
        priceChange1hPct: num(pct.h1),
        txns24h: {
          buys: num(txnsH24.buys),
          sells: num(txnsH24.sells),
          buyers: nullableNum(txnsH24.buyers),
          sellers: nullableNum(txnsH24.sellers),
        },
        poolCreatedAt: typeof a.pool_created_at === 'string' ? a.pool_created_at : null,
        estimatedFeeBps: inferFeeTierBps(dexId, name),
      };
    });
}

function makeProvenance(
  kind: 'onchain' | 'market',
  endpoint: string,
  fetchedAt: string,
  cached: boolean,
): DataProvenance {
  const cfg = getApiConfig();
  return {
    source:
      kind === 'market'
        ? 'CoinGecko Market API'
        : cfg.tier === 'pro'
          ? 'CoinGecko Onchain API (Pro/Analyst)'
          : 'CoinGecko Onchain API (Public)',
    endpoint,
    fetchedAt,
    cached,
  };
}

export async function getMarketBenchmark(): Promise<{
  solUsd: number;
  solChange24h: number;
  usdcUsd: number;
  provenance: DataProvenance;
}> {
  const cfg = getApiConfig();
  const url = `${cfg.marketBase}/simple/price?ids=solana,usd-coin&vs_currencies=usd&include_24hr_change=true`;
  const res = await fetchJsonWithCache<Record<string, { usd?: number; usd_24h_change?: number }>>(
    'cg:market:sol_usdc',
    url,
    60_000,
    buildMarketHeaders(),
    cfg.tier !== 'pro',
  );
  return {
    solUsd: num(res.data?.solana?.usd, 0),
    solChange24h: num(res.data?.solana?.usd_24h_change, 0),
    usdcUsd: num(res.data?.['usd-coin']?.usd, 1),
    provenance: makeProvenance('market', res.endpoint, res.fetchedAt, res.cached),
  };
}

export async function getTrendingSolanaPools(page = 1): Promise<{
  pools: PoolSummary[];
  provenance: DataProvenance;
}> {
  const cfg = getApiConfig();
  const url = `${cfg.onchainBase}/networks/solana/trending_pools?include=base_token,quote_token,dex&page=${page}`;
  const res = await fetchJsonWithCache<{ data?: RawPoolItem[]; included?: RawIncludedItem[] }>(
    `cg:solana:trending:${page}`,
    url,
    90_000,
    buildOnchainHeaders(),
    cfg.tier !== 'pro',
  );
  return {
    pools: parsePoolsPayload(res.data),
    provenance: makeProvenance('onchain', res.endpoint, res.fetchedAt, res.cached),
  };
}

export async function searchSolanaPools(query: string): Promise<{
  pools: PoolSummary[];
  provenance: DataProvenance;
}> {
  const q = query.trim();
  if (!q) return getTrendingSolanaPools(1);
  const cfg = getApiConfig();
  const url = `${cfg.onchainBase}/search/pools?query=${encodeURIComponent(q)}&network=solana&include=base_token,quote_token,dex&page=1`;
  const res = await fetchJsonWithCache<{ data?: RawPoolItem[]; included?: RawIncludedItem[] }>(
    `cg:solana:search:${q.toLowerCase()}`,
    url,
    90_000,
    buildOnchainHeaders(),
    cfg.tier !== 'pro',
  );
  return {
    pools: parsePoolsPayload(res.data),
    provenance: makeProvenance('onchain', res.endpoint, res.fetchedAt, res.cached),
  };
}

export async function getPoolByAddress(poolAddress: string): Promise<{
  pool: PoolSummary;
  provenance: DataProvenance;
}> {
  const cfg = getApiConfig();
  const url = `${cfg.onchainBase}/networks/solana/pools/${encodeURIComponent(poolAddress)}?include=base_token,quote_token,dex`;
  const res = await fetchJsonWithCache<{ data?: RawPoolItem; included?: RawIncludedItem[] }>(
    `cg:solana:pool:${poolAddress}`,
    url,
    60_000,
    buildOnchainHeaders(),
    cfg.tier !== 'pro',
  );
  const parsed = parsePoolsPayload(res.data);
  if (!parsed.length) {
    throw new Error(`Pool not found on Solana: ${poolAddress}`);
  }
  return {
    pool: parsed[0],
    provenance: makeProvenance('onchain', res.endpoint, res.fetchedAt, res.cached),
  };
}

export async function getTokenTopPools(tokenAddress: string): Promise<{
  pools: PoolSummary[];
  provenance: DataProvenance;
}> {
  const cfg = getApiConfig();
  const url = `${cfg.onchainBase}/networks/solana/tokens/${encodeURIComponent(tokenAddress)}/pools?include=base_token,quote_token,dex&page=1`;
  const res = await fetchJsonWithCache<{ data?: RawPoolItem[]; included?: RawIncludedItem[] }>(
    `cg:solana:tokenpools:${tokenAddress}`,
    url,
    90_000,
    buildOnchainHeaders(),
    cfg.tier !== 'pro',
  );
  return {
    pools: parsePoolsPayload(res.data),
    provenance: makeProvenance('onchain', res.endpoint, res.fetchedAt, res.cached),
  };
}

export async function getPoolOhlcv(
  poolAddress: string,
  timeframe: 'hour' | 'day' | 'minute' = 'hour',
  aggregate = 1,
  limit = 168,
): Promise<{
  candles: OhlcvCandle[];
  provenance: DataProvenance;
}> {
  const cfg = getApiConfig();
  const safeLimit = Math.min(1000, Math.max(24, limit));
  const url = `${cfg.onchainBase}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${safeLimit}&currency=usd`;
  const res = await fetchJsonWithCache<{
    data?: { attributes?: { ohlcv_list?: number[][] } };
  }>(
    `cg:solana:ohlcv:${poolAddress}:${timeframe}:${aggregate}:${safeLimit}`,
    url,
    120_000,
    buildOnchainHeaders(),
    cfg.tier !== 'pro',
  );

  const rawList = res.data?.data?.attributes?.ohlcv_list || [];
  const candles: OhlcvCandle[] = rawList
    .filter((row) => Array.isArray(row) && row.length >= 6)
    .map((row) => ({
      timestamp: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volumeUsd: Number(row[5]),
    }))
    .filter((c) => c.timestamp > 0 && c.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp);

  return {
    candles,
    provenance: makeProvenance('onchain', res.endpoint, res.fetchedAt, res.cached),
  };
}

export async function getPoolTrades(poolAddress: string): Promise<{
  trades: PoolTrade[];
  provenance: DataProvenance;
}> {
  const cfg = getApiConfig();
  const url = `${cfg.onchainBase}/networks/solana/pools/${encodeURIComponent(poolAddress)}/trades`;
  const res = await fetchJsonWithCache<{
    data?: Array<{ attributes?: Record<string, unknown> }>;
  }>(
    `cg:solana:trades:${poolAddress}`,
    url,
    60_000,
    buildOnchainHeaders(),
    cfg.tier !== 'pro',
  );

  const trades: PoolTrade[] = (res.data?.data || [])
    .filter((item) => item && item.attributes)
    .map((item) => {
      const a = item.attributes || {};
      const kind = a.kind === 'sell' ? 'sell' : 'buy';
      return {
        blockNumber: num(a.block_number),
        timestamp: String(a.block_timestamp || ''),
        txHash: String(a.tx_hash || ''),
        traderAddress: String(a.tx_from_address || ''),
        kind,
        fromTokenAddress: String(a.from_token_address || ''),
        toTokenAddress: String(a.to_token_address || ''),
        fromAmount: num(a.from_token_amount),
        toAmount: num(a.to_token_amount),
        priceUsd: kind === 'buy' ? num(a.price_to_in_usd) : num(a.price_from_in_usd),
        volumeUsd: num(a.volume_in_usd),
        isAnomalous: Boolean(a.is_anomalous),
      };
    });

  return {
    trades,
    provenance: makeProvenance('onchain', res.endpoint, res.fetchedAt, res.cached),
  };
}

export async function getBatchTokenPrices(mintAddresses: string[]): Promise<{
  prices: Record<string, number>;
  provenance: DataProvenance;
}> {
  const clean = Array.from(new Set(mintAddresses.map((m) => m.trim()).filter(Boolean))).slice(0, 30);
  if (!clean.length) {
    return {
      prices: {},
      provenance: makeProvenance('onchain', '/simple/networks/solana/token_price', new Date().toISOString(), true),
    };
  }
  const cfg = getApiConfig();
  const joined = clean.join(',');
  const url = `${cfg.onchainBase}/simple/networks/solana/token_price/${encodeURIComponent(joined)}`;
  const res = await fetchJsonWithCache<{
    data?: { attributes?: { token_prices?: Record<string, string | number | null> } };
  }>(
    `cg:solana:batchprice:${clean.sort().join(',')}`,
    url,
    60_000,
    buildOnchainHeaders(),
    cfg.tier !== 'pro',
  );

  const rawMap = res.data?.data?.attributes?.token_prices || {};
  const prices: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawMap)) {
    const val = num(v, NaN);
    if (Number.isFinite(val) && val > 0) {
      prices[k] = val;
    }
  }

  return {
    prices,
    provenance: makeProvenance('onchain', res.endpoint, res.fetchedAt, res.cached),
  };
}
