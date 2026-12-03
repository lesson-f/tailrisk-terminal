import type { SolanaMintAudit, WalletRiskReport, WalletTokenHolding } from '../shared/types.js';
import { computeConstantProductImpactRatio, summarizeWalletExitRisk } from '../shared/quant.js';
import { getBatchTokenPrices, getMarketBenchmark, getTokenTopPools } from './coingecko.js';

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SPL_TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const SPL_TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';

const KNOWN_SYMBOLS: Record<string, { symbol: string; name: string }> = {
  [WRAPPED_SOL_MINT]: { symbol: 'SOL', name: 'Solana' },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: 'USDC', name: 'USD Coin' },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: 'USDT', name: 'Tether USD' },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { symbol: 'JUP', name: 'Jupiter' },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { symbol: 'BONK', name: 'Bonk' },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: { symbol: 'WIF', name: 'dogwifhat' },
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': { symbol: 'RAY', name: 'Raydium' },
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: { symbol: 'ORCA', name: 'Orca' },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { symbol: 'mSOL', name: 'Marinade Staked SOL' },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: { symbol: 'JitoSOL', name: 'Jito Staked SOL' },
};

const mintCache = new Map<string, { audit: SolanaMintAudit; expiresAt: number }>();

export function getSolanaRpcUrl(): string {
  return (process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com').trim();
}

export function isValidSolanaAddress(addr: string): boolean {
  return BASE58_RE.test(addr.trim());
}

async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const url = getSolanaRpcUrl();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });

  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }
  const json = (await res.json()) as { result?: T; error?: { message?: string } };
  if (json.error) {
    throw new Error(`Solana RPC error: ${json.error.message || 'unknown'}`);
  }
  return json.result as T;
}

export async function auditSplMint(mintAddress: string): Promise<SolanaMintAudit> {
  const clean = mintAddress.trim();
  const now = Date.now();
  const cached = mintCache.get(clean);
  if (cached && cached.expiresAt > now) {
    return cached.audit;
  }

  const rpcEndpoint = getSolanaRpcUrl();
  if (!isValidSolanaAddress(clean)) {
    return {
      mintAddress: clean,
      verifiedOnChain: false,
      rpcEndpoint,
      programOwner: null,
      mintAuthority: null,
      freezeAuthority: null,
      decimals: null,
      supplyRaw: null,
      supplyUi: null,
      isInitialized: null,
      fetchedAt: new Date().toISOString(),
      error: 'Invalid Solana base58 mint address',
    };
  }

  try {
    const result = await rpcCall<{
      value?: {
        owner?: string;
        data?: {
          parsed?: {
            info?: {
              mintAuthority?: string | null;
              freezeAuthority?: string | null;
              decimals?: number;
              supply?: string;
              isInitialized?: boolean;
            };
          };
        };
      };
    }>('getAccountInfo', [clean, { encoding: 'jsonParsed' }]);

    const info = result?.value?.data?.parsed?.info;
    const owner = result?.value?.owner || null;
    if (!info) {
      throw new Error('Account is not a parsed SPL Mint');
    }

    const decimals = typeof info.decimals === 'number' ? info.decimals : null;
    const supplyRaw = typeof info.supply === 'string' ? info.supply : null;
    const supplyUi =
      supplyRaw !== null && decimals !== null ? Number(supplyRaw) / 10 ** decimals : null;

    const audit: SolanaMintAudit = {
      mintAddress: clean,
      verifiedOnChain: true,
      rpcEndpoint,
      programOwner: owner,
      mintAuthority: info.mintAuthority ?? null,
      freezeAuthority: info.freezeAuthority ?? null,
      decimals,
      supplyRaw,
      supplyUi,
      isInitialized: typeof info.isInitialized === 'boolean' ? info.isInitialized : null,
      fetchedAt: new Date().toISOString(),
    };
    mintCache.set(clean, { audit, expiresAt: now + 300_000 });
    return audit;
  } catch (err) {
    return {
      mintAddress: clean,
      verifiedOnChain: false,
      rpcEndpoint,
      programOwner: null,
      mintAuthority: null,
      freezeAuthority: null,
      decimals: null,
      supplyRaw: null,
      supplyUi: null,
      isInitialized: null,
      fetchedAt: new Date().toISOString(),
      error: err instanceof Error ? err.message : 'RPC call failed',
    };
  }
}

interface ParsedTokenAccountEntry {
  account?: {
    data?: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: {
            uiAmount?: number | null;
            uiAmountString?: string;
          };
        };
      };
    };
  };
}

export async function inspectSolanaWalletRisk(walletAddress: string): Promise<WalletRiskReport> {
  const clean = walletAddress.trim();
  if (!isValidSolanaAddress(clean)) {
    throw new Error('Invalid Solana wallet address. Please enter a valid base58 public key.');
  }

  // Fetch SOL balance + both SPL Token & Token-2022 accounts concurrently
  const [balRes, splRes, spl22Res, benchmark] = await Promise.all([
    rpcCall<{ value?: number }>('getBalance', [clean]),
    rpcCall<{ value?: ParsedTokenAccountEntry[] }>('getParsedTokenAccountsByOwner', [
      clean,
      { programId: SPL_TOKEN_PROGRAM },
      { encoding: 'jsonParsed' },
    ]).catch(() => ({ value: [] as ParsedTokenAccountEntry[] })),
    rpcCall<{ value?: ParsedTokenAccountEntry[] }>('getParsedTokenAccountsByOwner', [
      clean,
      { programId: SPL_TOKEN_2022_PROGRAM },
      { encoding: 'jsonParsed' },
    ]).catch(() => ({ value: [] as ParsedTokenAccountEntry[] })),
    getMarketBenchmark(),
  ]);

  const solBalance = (balRes?.value ?? 0) / 1e9;
  const rawBalances = new Map<string, number>();

  for (const entry of [...(splRes?.value || []), ...(spl22Res?.value || [])]) {
    const info = entry.account?.data?.parsed?.info;
    const mint = info?.mint;
    const uiAmount =
      typeof info?.tokenAmount?.uiAmount === 'number'
        ? info.tokenAmount.uiAmount
        : Number(info?.tokenAmount?.uiAmountString || '0');
    if (mint && Number.isFinite(uiAmount) && uiAmount > 1e-9) {
      rawBalances.set(mint, (rawBalances.get(mint) || 0) + uiAmount);
    }
  }

  const mintList = Array.from(rawBalances.keys()).slice(0, 28);
  const priceResult =
    mintList.length > 0 ? await getBatchTokenPrices(mintList) : { prices: {} as Record<string, number> };

  const holdings: WalletTokenHolding[] = [];

  // Add native SOL position if > 0
  if (solBalance > 1e-6) {
    const valUsd = solBalance * benchmark.solUsd;
    holdings.push({
      mint: WRAPPED_SOL_MINT,
      symbol: 'SOL',
      name: 'Solana (Native)',
      balanceUi: solBalance,
      priceUsd: benchmark.solUsd,
      valueUsd: valUsd,
      allocationPct: 0,
      topPoolAddress: null,
      topPoolName: 'Deep Major Liquidity (SOL/USDC)',
      topPoolReserveUsd: 150_000_000,
      estimatedExitCostBps: 10 + computeConstantProductImpactRatio(valUsd, 75_000_000) * 10_000,
      estimatedExitLossUsd:
        (valUsd * (10 + computeConstantProductImpactRatio(valUsd, 75_000_000) * 10_000)) / 10_000,
      liquidityTier: 'liquid',
    });
  }

  for (const mint of mintList) {
    const bal = rawBalances.get(mint) || 0;
    const p = priceResult.prices[mint] ?? null;
    const valueUsd = p !== null ? bal * p : 0;
    const meta = KNOWN_SYMBOLS[mint];

    holdings.push({
      mint,
      symbol: meta?.symbol || `${mint.slice(0, 4)}…${mint.slice(-4)}`,
      name: meta?.name || `SPL Token (${mint.slice(0, 8)}…)`,
      balanceUi: bal,
      priceUsd: p,
      valueUsd,
      allocationPct: 0,
      topPoolAddress: null,
      topPoolName: null,
      topPoolReserveUsd: null,
      estimatedExitCostBps: null,
      estimatedExitLossUsd: null,
      liquidityTier: p === null ? 'unpriced' : 'moderate',
    });
  }

  // Sort by USD value desc
  holdings.sort((a, b) => b.valueUsd - a.valueUsd);

  // Enrich top 4 non-SOL priced SPL holdings with real CoinGecko top-pool liquidity to compute exact exit slippage!
  const enrichTargets = holdings
    .filter((h) => h.mint !== WRAPPED_SOL_MINT && h.priceUsd !== null && h.valueUsd >= 1)
    .slice(0, 4);

  for (const h of enrichTargets) {
    try {
      const { pools } = await getTokenTopPools(h.mint);
      if (pools.length > 0) {
        const best = [...pools].sort((a, b) => b.reserveUsd - a.reserveUsd)[0];
        h.topPoolAddress = best.address;
        h.topPoolName = `${best.name} (${best.dexName})`;
        h.topPoolReserveUsd = best.reserveUsd;
        if (!KNOWN_SYMBOLS[h.mint]) {
          const matchedToken =
            best.baseToken.address === h.mint
              ? best.baseToken
              : best.quoteToken.address === h.mint
                ? best.quoteToken
                : null;
          if (matchedToken) {
            h.symbol = matchedToken.symbol;
            h.name = matchedToken.name;
          }
        }
        const oneSideDepth = Math.max(100, best.reserveUsd * 0.5);
        const impactBps = computeConstantProductImpactRatio(h.valueUsd, oneSideDepth) * 10_000;
        const totalBps = impactBps + best.estimatedFeeBps;
        h.estimatedExitCostBps = totalBps;
        h.estimatedExitLossUsd = (h.valueUsd * totalBps) / 10_000;
        h.liquidityTier =
          totalBps <= 75 ? 'liquid' : totalBps <= 250 ? 'moderate' : 'illiquid';
      }
    } catch {
      // Keep graceful degradation if rate limited
    }
  }

  const summary = summarizeWalletExitRisk(holdings);

  return {
    walletAddress: clean,
    solBalance,
    solPriceUsd: benchmark.solUsd,
    totalValueUsd: summary.totalValueUsd,
    pricedTokenCount: holdings.filter((h) => h.priceUsd !== null).length,
    unpricedTokenCount: holdings.filter((h) => h.priceUsd === null).length,
    hhiConcentration: summary.hhiConcentration,
    largestHoldingPct: summary.largestHoldingPct,
    weightedExitCostBps: summary.weightedExitCostBps,
    estimatedFullExitLossUsd: summary.estimatedFullExitLossUsd,
    illiquidExposurePct: summary.illiquidExposurePct,
    holdings: holdings.slice(0, 25),
    fetchedAt: new Date().toISOString(),
  };
}
