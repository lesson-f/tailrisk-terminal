import { describe, expect, it } from 'vitest';
import {
  computeCandleRangeOverlap,
  computeConstantProductImpactRatio,
  computeCpmmImpermanentLossRatio,
  computePoolRisk,
  inferFeeTierBps,
  runSlippageBacktest,
  simulateExecutionCurve,
  simulateLPPosition,
  summarizeWalletExitRisk,
} from '../shared/quant.js';
import type { OhlcvCandle, PoolSummary, PoolTrade, SolanaMintAudit, WalletTokenHolding } from '../shared/types.js';

function makeMockPool(overrides: Partial<PoolSummary> = {}): PoolSummary {
  return {
    id: 'solana_testpool',
    address: 'TestPool11111111111111111111111111111111111',
    name: 'TEST / USDC 0.25%',
    dexId: 'raydium-clmm',
    dexName: 'Raydium CLMM',
    baseToken: { address: 'MintBase1111111111111111111111111111111111', symbol: 'TEST', name: 'Test Token', priceUsd: 10 },
    quoteToken: { address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', priceUsd: 1 },
    priceUsd: 10,
    priceNative: 10,
    reserveUsd: 500_000,
    fdvUsd: 5_000_000,
    marketCapUsd: 5_000_000,
    volume24hUsd: 250_000,
    volume6hUsd: 60_000,
    volume1hUsd: 10_000,
    priceChange24hPct: 5,
    priceChange1hPct: 0.5,
    txns24h: { buys: 300, sells: 280, buyers: 120, sellers: 115 },
    poolCreatedAt: '2025-01-01T00:00:00Z',
    estimatedFeeBps: 25,
    ...overrides,
  };
}

function makeCandles(prices: number[], volPerBar = 10_000): OhlcvCandle[] {
  const start = 1790000000;
  return prices.map((p, idx) => ({
    timestamp: start + idx * 3600,
    open: idx === 0 ? p : prices[idx - 1],
    high: Math.max(p, idx === 0 ? p : prices[idx - 1]) * 1.01,
    low: Math.min(p, idx === 0 ? p : prices[idx - 1]) * 0.99,
    close: p,
    volumeUsd: volPerBar,
  }));
}

describe('Core AMM & CLMM Financial Mathematics', () => {
  it('computes exact CPMM impermanent loss identities', () => {
    expect(computeCpmmImpermanentLossRatio(1)).toBeCloseTo(0, 10);
    // 2x price move => 2*sqrt(2)/3 - 1 = -0.0571909584
    expect(computeCpmmImpermanentLossRatio(2)).toBeCloseTo(-0.0571909584, 7);
    // 4x price move => 4/5 - 1 = -0.20 exactly
    expect(computeCpmmImpermanentLossRatio(4)).toBeCloseTo(-0.2, 10);
    // Exact symmetry: IL(r) === IL(1/r)
    expect(computeCpmmImpermanentLossRatio(0.25)).toBeCloseTo(computeCpmmImpermanentLossRatio(4), 10);
    expect(computeCpmmImpermanentLossRatio(0.5)).toBeCloseTo(computeCpmmImpermanentLossRatio(2), 10);
  });

  it('infers fee tier bps from pool names and DEX IDs', () => {
    expect(inferFeeTierBps('raydium-clmm', 'SOL / USDC 0.04%')).toBe(4);
    expect(inferFeeTierBps('orca', 'BONK / SOL 0.3%')).toBe(30);
    expect(inferFeeTierBps('meteora', 'JUP / USDC')).toBe(20);
    expect(inferFeeTierBps('raydium', 'WIF / SOL')).toBe(25);
  });

  it('computes exact candle range overlap fractions', () => {
    expect(computeCandleRangeOverlap(90, 110, 80, 120)).toBeCloseTo(1, 10);
    expect(computeCandleRangeOverlap(50, 70, 80, 120)).toBe(0);
    expect(computeCandleRangeOverlap(130, 150, 80, 120)).toBe(0);
    expect(computeCandleRangeOverlap(100, 140, 80, 120)).toBeCloseTo(0.5, 10);
    expect(computeCandleRangeOverlap(100, 100, 80, 120)).toBe(1);
  });

  it('matches exact CPMM IL when running full-range LP simulation with zero volume', () => {
    const pool = makeMockPool({ reserveUsd: 1_000_000 });
    const candles = makeCandles([10, 20, 40], 0);
    const res = simulateLPPosition(pool, candles, {
      depositUsd: 10_000,
      mode: 'full_range',
      rangeLowerPct: -20,
      rangeUpperPct: 20,
      feeTierBps: 25,
      avgPoolConcentration: 1,
    });

    // At 4x price: LP value = 10000 * sqrt(4) = 20000; 50/50 HODL = 10000 * (1+4)/2 = 25000; IL = -20%
    expect(res.totalFeesEarnedUsd).toBe(0);
    expect(res.finalLpValueExFeesUsd).toBeCloseTo(20_000, 6);
    expect(res.finalHodl50Usd).toBeCloseTo(25_000, 6);
    expect(res.impermanentLossPct).toBeCloseTo(-20, 6);
    expect(res.inRangePct).toBe(100);
    expect(res.capitalEfficiency).toBeCloseTo(1, 8);
  });

  it('converts CLMM position 100% into quote above range and 100% into base below range with zero out-of-range fees', () => {
    const pool = makeMockPool({ reserveUsd: 200_000 });
    // Entry = 100, range [80, 120]. Candle 1 jumps to 150 (completely out of range), Candle 2 stays at 160
    const candles: OhlcvCandle[] = [
      { timestamp: 1000, open: 100, high: 100, low: 100, close: 100, volumeUsd: 0 },
      { timestamp: 4600, open: 150, high: 160, low: 140, close: 155, volumeUsd: 500_000 },
    ];
    const above = simulateLPPosition(pool, candles, {
      depositUsd: 10_000,
      mode: 'clmm',
      rangeLowerPct: -20,
      rangeUpperPct: 20,
      feeTierBps: 30,
      avgPoolConcentration: 3,
    });

    expect(above.capitalEfficiency).toBeGreaterThan(5);
    expect(above.finalBaseTokens).toBe(0);
    expect(above.finalQuoteUsd).toBeGreaterThan(10_000);
    // Out-of-range candle earned zero fees!
    expect(above.totalFeesEarnedUsd).toBe(0);

    // Below range test: jumps to 50
    const candlesDown: OhlcvCandle[] = [
      { timestamp: 1000, open: 100, high: 100, low: 100, close: 100, volumeUsd: 0 },
      { timestamp: 4600, open: 50, high: 60, low: 45, close: 50, volumeUsd: 500_000 },
    ];
    const below = simulateLPPosition(pool, candlesDown, {
      depositUsd: 10_000,
      mode: 'clmm',
      rangeLowerPct: -20,
      rangeUpperPct: 20,
      feeTierBps: 30,
      avgPoolConcentration: 3,
    });
    expect(below.finalQuoteUsd).toBe(0);
    expect(below.finalBaseTokens).toBeGreaterThan(0);
    expect(below.totalFeesEarnedUsd).toBe(0);
  });
});

describe('Execution Price Impact & Slippage Curve', () => {
  it('produces strictly monotonic slippage with order size and accurate closed-form max safe size', () => {
    const curve = simulateExecutionCurve(400_000, 25, 100, 0.05, 0.5);
    for (let i = 1; i < curve.points.length; i++) {
      expect(curve.points[i].ammPriceImpactBps).toBeGreaterThan(curve.points[i - 1].ammPriceImpactBps);
      expect(curve.points[i].stressedClmmImpactBps).toBeGreaterThan(curve.points[i].ammPriceImpactBps);
    }

    // Verify closed-form maxSafeOrderUsd yields exactly budget (100 bps - 25 bps fee = 75 bps impact)
    const impactAtMax = computeConstantProductImpactRatio(
      curve.maxSafeOrderUsd,
      curve.effectiveOneSideDepthUsd,
    );
    expect(impactAtMax * 10_000 + curve.feeTierBps).toBeCloseTo(100, 6);
    expect(curve.maxSafeOrderStressedUsd).toBeCloseTo(curve.maxSafeOrderUsd * 0.5, 6);
  });
});

describe('Slippage-Aware Strategy Backtester', () => {
  it('exposes fee and slippage drag so net return is strictly below gross return whenever trades occur', () => {
    // Oscillating price series that triggers EMA crossover trades
    const prices = [
      10, 9.8, 9.5, 9.2, 9.0, 9.3, 9.8, 10.5, 11.4, 12.2,
      12.8, 12.5, 11.8, 11.0, 10.2, 9.6, 9.4, 9.9, 10.8, 11.9,
      12.6, 13.0, 12.4, 11.5, 10.5, 10.0,
    ];
    const pool = makeMockPool({ reserveUsd: 80_000 }); // thin long-tail pool!
    const candles = makeCandles(prices, 25_000);

    const res = runSlippageBacktest(pool, candles, {
      strategy: 'ema_crossover',
      initialCapitalUsd: 10_000,
      orderSizePct: 100,
      feeTierBps: 30,
      activeDepthRatio: 0.5,
      priorityFeeUsd: 0.1,
      fastPeriod: 3,
      slowPeriod: 6,
      rsiPeriod: 14,
      rsiBuy: 30,
      rsiSell: 70,
      breakoutWindow: 5,
      trailingStopPct: 8,
    });

    expect(res.tradeCount).toBeGreaterThan(0);
    expect(res.totalFeesPaidUsd).toBeGreaterThan(0);
    expect(res.totalSlippagePaidUsd).toBeGreaterThan(0);
    expect(res.netReturnPct).toBeLessThan(res.grossReturnPct);
    expect(res.slippageAndFeeDragPct).toBeGreaterThan(0);
    expect(res.series.length).toBe(candles.length);
  });
});

describe('On-Chain Pool Risk Audit & Wallet Exit-Risk Summary', () => {
  it('penalizes active freeze authority, thin liquidity, and anomalous swaps', () => {
    const riskyPool = makeMockPool({
      reserveUsd: 15_000,
      fdvUsd: 3_000_000,
      priceChange24hPct: -55,
      poolCreatedAt: new Date(Date.now() - 86_400_000).toISOString(),
    });
    const activeAuthMint: SolanaMintAudit = {
      mintAddress: riskyPool.baseToken.address,
      verifiedOnChain: true,
      rpcEndpoint: 'https://api.mainnet-beta.solana.com',
      programOwner: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      mintAuthority: 'Auth111111111111111111111111111111111111111',
      freezeAuthority: 'Frz1111111111111111111111111111111111111111',
      decimals: 6,
      supplyRaw: '1000000000',
      supplyUi: 1000,
      isInitialized: true,
      fetchedAt: new Date().toISOString(),
    };
    const trades: PoolTrade[] = [
      {
        blockNumber: 1,
        timestamp: new Date().toISOString(),
        txHash: 'tx1',
        traderAddress: 'traderA',
        kind: 'sell',
        fromTokenAddress: 'a',
        toTokenAddress: 'b',
        fromAmount: 100,
        toAmount: 500,
        priceUsd: 5,
        volumeUsd: 500,
        isAnomalous: true,
      },
    ];

    const audit = computePoolRisk(riskyPool, trades, activeAuthMint);
    expect(audit.overallScore).toBeGreaterThanOrEqual(75);
    expect(['D', 'F']).toContain(audit.grade);
    expect(audit.factors.some((f) => f.id === 'solana_freeze_authority' && f.severity === 'critical')).toBe(true);
  });

  it('computes HHI concentration and weighted exit slippage across wallet holdings', () => {
    const holdings: WalletTokenHolding[] = [
      {
        mint: 'm1',
        symbol: 'SOL',
        name: 'Solana',
        balanceUi: 100,
        priceUsd: 70,
        valueUsd: 7_000,
        allocationPct: 0,
        topPoolAddress: null,
        topPoolName: 'SOL/USDC',
        topPoolReserveUsd: 100_000_000,
        estimatedExitCostBps: 15,
        estimatedExitLossUsd: 10.5,
        liquidityTier: 'liquid',
      },
      {
        mint: 'm2',
        symbol: 'TAIL',
        name: 'Long Tail',
        balanceUi: 3000,
        priceUsd: 1,
        valueUsd: 3_000,
        allocationPct: 0,
        topPoolAddress: 'p2',
        topPoolName: 'TAIL/SOL',
        topPoolReserveUsd: 40_000,
        estimatedExitCostBps: 1350,
        estimatedExitLossUsd: 405,
        liquidityTier: 'illiquid',
      },
    ];

    const summary = summarizeWalletExitRisk(holdings);
    expect(summary.totalValueUsd).toBe(10_000);
    // HHI = 70^2 + 30^2 = 4900 + 900 = 5800
    expect(summary.hhiConcentration).toBe(5800);
    expect(summary.largestHoldingPct).toBeCloseTo(70, 6);
    expect(summary.illiquidExposurePct).toBeCloseTo(30, 6);
    expect(summary.estimatedFullExitLossUsd).toBeCloseTo(415.5, 6);
    expect(summary.weightedExitCostBps).toBeCloseTo(0.7 * 15 + 0.3 * 1350, 6);
  });
});
