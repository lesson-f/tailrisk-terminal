import type {
  BacktestEquityPoint,
  BacktestParams,
  BacktestResult,
  BacktestTradeRecord,
  ExecutionCurveResult,
  ExecutionPoint,
  LPSimulationParams,
  LPSimulationResult,
  LPTimePoint,
  OhlcvCandle,
  PoolRiskAudit,
  PoolSummary,
  PoolTrade,
  RiskFactor,
  SolanaMintAudit,
  WalletTokenHolding,
} from './types.js';

/**
 * Infer realistic DEX fee tier (in basis points) from CoinGecko pool metadata & DEX ID.
 * Transparently surfaced in UI and editable by user.
 */
export function inferFeeTierBps(dexId: string, poolName: string): number {
  const pctMatch = poolName.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    const bps = Math.round(parseFloat(pctMatch[1]) * 100);
    if (bps >= 1 && bps <= 1000) return bps;
  }
  const d = dexId.toLowerCase();
  if (d.includes('raydium-clmm')) return 25;
  if (d.includes('raydium')) return 25;
  if (d.includes('orca')) return 30;
  if (d.includes('meteora')) return 20;
  if (d.includes('pumpswap')) return 25;
  if (d.includes('phoenix') || d.includes('openbook')) return 5;
  return 30;
}

/**
 * Exact Constant-Product AMM Impermanent Loss ratio: 2*sqrt(r)/(1+r) - 1
 */
export function computeCpmmImpermanentLossRatio(priceRatio: number): number {
  if (priceRatio <= 0 || !Number.isFinite(priceRatio)) return 0;
  return (2 * Math.sqrt(priceRatio)) / (1 + priceRatio) - 1;
}

/**
 * Exact constant-product price impact ratio Q / (R_one_side + Q).
 */
export function computeConstantProductImpactRatio(orderSizeUsd: number, oneSideReserveUsd: number): number {
  if (orderSizeUsd <= 0) return 0;
  if (oneSideReserveUsd <= 0) return 1;
  return orderSizeUsd / (oneSideReserveUsd + orderSizeUsd);
}

/**
 * Overlap fraction [0, 1] of candle [low, high] with CLMM range [lower, upper].
 */
export function computeCandleRangeOverlap(
  low: number,
  high: number,
  priceLower: number,
  priceUpper: number,
): number {
  if (priceUpper <= priceLower) return 0;
  if (high < priceLower || low > priceUpper) return 0;
  const span = high - low;
  if (span <= 0) {
    return low >= priceLower && low <= priceUpper ? 1 : 0;
  }
  const overlapLow = Math.max(low, priceLower);
  const overlapHigh = Math.min(high, priceUpper);
  if (overlapHigh <= overlapLow) return 0;
  return Math.max(0, Math.min(1, (overlapHigh - overlapLow) / span));
}

/**
 * Quantitative LP Position Planner (Full-Range CPMM & Concentrated Liquidity CLMM)
 * driven by real historical CoinGecko pool OHLCV candles.
 */
export function simulateLPPosition(
  pool: PoolSummary,
  rawCandles: OhlcvCandle[],
  params: LPSimulationParams,
): LPSimulationResult {
  const candles = [...rawCandles]
    .filter((c) => c.close > 0 && c.high > 0 && c.low > 0)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (candles.length < 2) {
    throw new Error('At least 2 valid OHLCV candles are required to run the LP simulation.');
  }

  const depositUsd = Math.max(10, params.depositUsd);
  const entryPrice = candles[0].open > 0 ? candles[0].open : candles[0].close;
  const exitPrice = candles[candles.length - 1].close;
  const feeRate = Math.max(0, params.feeTierBps) / 10_000;
  const tvlUsd = Math.max(1, pool.reserveUsd);

  const isClmm = params.mode === 'clmm';
  const lowerFactor = Math.max(0.05, 1 + params.rangeLowerPct / 100);
  const upperFactor = Math.max(lowerFactor + 0.05, 1 + params.rangeUpperPct / 100);
  const priceLower = isClmm ? entryPrice * lowerFactor : 0;
  const priceUpper = isClmm ? entryPrice * upperFactor : Number.POSITIVE_INFINITY;

  let initialBaseTokens: number;
  let initialQuoteUsd: number;
  let L: number;
  let capitalEfficiency: number;

  if (!isClmm) {
    initialBaseTokens = (depositUsd * 0.5) / entryPrice;
    initialQuoteUsd = depositUsd * 0.5;
    L = depositUsd / (2 * Math.sqrt(entryPrice));
    capitalEfficiency = 1;
  } else {
    const s0 = Math.sqrt(entryPrice);
    const sa = Math.sqrt(priceLower);
    const sb = Math.sqrt(priceUpper);
    const denom = 2 * s0 - entryPrice / sb - sa;
    L = depositUsd / Math.max(1e-12, denom);
    initialBaseTokens = L * (1 / s0 - 1 / sb);
    initialQuoteUsd = L * (s0 - sa);
    const lFull = depositUsd / (2 * s0);
    capitalEfficiency = L / Math.max(1e-12, lFull);
  }

  const avgPoolConc = isClmm ? Math.max(1, params.avgPoolConcentration) : 1;
  // Dimensionally consistent bounded fee share vs competing pool LPs:
  // Full-range (E=1, avgConc=1) => V0 / (TVL + V0)
  // CLMM => (V0 * E) / (TVL * avgConc + V0 * E)
  const effectiveFeeShare =
    (depositUsd * capitalEfficiency) / (tvlUsd * avgPoolConc + depositUsd * capitalEfficiency);

  const hodl50Base = (depositUsd * 0.5) / entryPrice;
  const hodl50Quote = depositUsd * 0.5;
  const hodlBaseUnits = depositUsd / entryPrice;

  const evalPositionAtPrice = (price: number): { base: number; quote: number; valueUsd: number } => {
    if (!isClmm) {
      const r = price / entryPrice;
      const valueUsd = depositUsd * Math.sqrt(r);
      return {
        base: (valueUsd * 0.5) / price,
        quote: valueUsd * 0.5,
        valueUsd,
      };
    }
    const sa = Math.sqrt(priceLower);
    const sb = Math.sqrt(priceUpper);
    if (price <= priceLower) {
      const base = L * (1 / sa - 1 / sb);
      return { base, quote: 0, valueUsd: base * price };
    }
    if (price >= priceUpper) {
      const quote = L * (sb - sa);
      return { base: 0, quote, valueUsd: quote };
    }
    const st = Math.sqrt(price);
    const base = L * (1 / st - 1 / sb);
    const quote = L * (st - sa);
    return { base, quote, valueUsd: base * price + quote };
  };

  let cumulativeFeesUsd = 0;
  let inRangeFractionSum = 0;
  let peakTotal = depositUsd;
  let maxDrawdownPct = 0;

  const series: LPTimePoint[] = [];

  for (const c of candles) {
    const inRangeFrac = isClmm
      ? computeCandleRangeOverlap(c.low, c.high, priceLower, priceUpper)
      : 1;
    inRangeFractionSum += inRangeFrac;

    const candleFeeUsd = Math.max(0, c.volumeUsd) * feeRate * effectiveFeeShare * inRangeFrac;
    cumulativeFeesUsd += candleFeeUsd;

    const pos = evalPositionAtPrice(c.close);
    const lpTotalValueUsd = pos.valueUsd + cumulativeFeesUsd;
    const hodl50ValueUsd = hodl50Base * c.close + hodl50Quote;
    const hodlBaseValueUsd = hodlBaseUnits * c.close;

    // Position IL relative to matching initial token mix HODL
    const initialMixHodl = initialBaseTokens * c.close + initialQuoteUsd;
    const ilPct = initialMixHodl > 0 ? ((pos.valueUsd - initialMixHodl) / initialMixHodl) * 100 : 0;

    if (lpTotalValueUsd > peakTotal) peakTotal = lpTotalValueUsd;
    const dd = peakTotal > 0 ? ((peakTotal - lpTotalValueUsd) / peakTotal) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;

    series.push({
      timestamp: c.timestamp,
      price: c.close,
      inRangeFraction: inRangeFrac,
      lpValueExFeesUsd: pos.valueUsd,
      cumulativeFeesUsd,
      lpTotalValueUsd,
      hodl50ValueUsd,
      hodlBaseValueUsd,
      ilPct,
    });
  }

  const finalPos = evalPositionAtPrice(exitPrice);
  const finalLpValueExFeesUsd = finalPos.valueUsd;
  const finalLpTotalUsd = finalLpValueExFeesUsd + cumulativeFeesUsd;
  const finalHodl50Usd = hodl50Base * exitPrice + hodl50Quote;
  const finalHodlBaseUsd = hodlBaseUnits * exitPrice;
  const finalInitialMixHodl = initialBaseTokens * exitPrice + initialQuoteUsd;

  const impermanentLossUsd = finalLpValueExFeesUsd - finalInitialMixHodl;
  const impermanentLossPct =
    finalInitialMixHodl > 0 ? (impermanentLossUsd / finalInitialMixHodl) * 100 : 0;

  const netPnlUsd = finalLpTotalUsd - depositUsd;
  const netPnlPct = (netPnlUsd / depositUsd) * 100;
  const netVsHodl50Usd = finalLpTotalUsd - finalHodl50Usd;
  const netVsHodl50Pct = finalHodl50Usd > 0 ? (netVsHodl50Usd / finalHodl50Usd) * 100 : 0;

  const durationSeconds = Math.max(
    3600,
    candles[candles.length - 1].timestamp - candles[0].timestamp,
  );
  const durationHours = durationSeconds / 3600;
  const durationDays = durationHours / 24;
  const annualizedFeeAprPct =
    durationDays > 0 ? (cumulativeFeesUsd / depositUsd) * (365 / durationDays) * 100 : 0;

  const dailyFeesUsd = durationDays > 0 ? cumulativeFeesUsd / durationDays : 0;
  const ilAbsLossUsd = Math.max(0, -impermanentLossUsd);
  const breakevenDays =
    ilAbsLossUsd === 0 ? 0 : dailyFeesUsd > 0 ? ilAbsLossUsd / dailyFeesUsd : null;

  const inRangePct = (inRangeFractionSum / candles.length) * 100;

  const assumptions: string[] = [
    `Pool Fee Tier: ${(params.feeTierBps / 100).toFixed(2)}% (${params.feeTierBps} bps) applied to real CoinGecko historical OHLCV USD volume.`,
    `Liquidity Mode: ${isClmm ? `Concentrated CLMM [${params.rangeLowerPct}%, +${params.rangeUpperPct}%] (Capital Efficiency ${capitalEfficiency.toFixed(2)}x vs full-range).` : 'Full-Range Constant Product (x·y = k, Capital Efficiency 1.00x).'}`,
    `Fee Share Formula: (Deposit × E) / (Pool TVL × AvgPoolConc + Deposit × E) = ${(effectiveFeeShare * 100).toFixed(4)}% using AvgPoolConc=${avgPoolConc.toFixed(1)}x and TVL=$${Math.round(tvlUsd).toLocaleString()}.`,
    isClmm
      ? `Out-of-Range Accounting: Fees accrue ONLY during candle price overlap inside [$${priceLower.toPrecision(5)}, $${priceUpper.toPrecision(5)}] (${inRangePct.toFixed(1)}% in-range). Zero fees outside range.`
      : 'Full-Range Accounting: Position stays 100% active across all prices; IL follows exact 2√r/(1+r) - 1.',
    'Fees are modeled as uncompounded accrued quote cash; gas/rebalancing costs are excluded unless you rebalance manually.',
  ];

  return {
    params,
    entryPrice,
    exitPrice,
    priceLower,
    priceUpper,
    capitalEfficiency,
    effectiveFeeSharePct: effectiveFeeShare * 100,
    durationHours,
    inRangePct,
    initialBaseTokens,
    initialQuoteUsd,
    finalBaseTokens: finalPos.base,
    finalQuoteUsd: finalPos.quote,
    finalLpValueExFeesUsd,
    totalFeesEarnedUsd: cumulativeFeesUsd,
    finalLpTotalUsd,
    finalHodl50Usd,
    finalHodlBaseUsd,
    netPnlUsd,
    netPnlPct,
    netVsHodl50Usd,
    netVsHodl50Pct,
    impermanentLossUsd,
    impermanentLossPct,
    annualizedFeeAprPct,
    maxDrawdownPct,
    breakevenDays,
    assumptions,
    series,
  };
}

/**
 * Compute AMM Execution Size & Price-Impact Curve plus Max Safe Order Size.
 */
export function simulateExecutionCurve(
  reserveUsd: number,
  feeTierBps: number,
  maxSlippageBudgetBps = 100,
  priorityFeeUsd = 0.05,
  stressedDepthFraction = 0.45,
): ExecutionCurveResult {
  const safeReserve = Math.max(100, reserveUsd);
  const effectiveOneSideDepthUsd = safeReserve * 0.5;
  const stressedOneSideDepthUsd = effectiveOneSideDepthUsd * Math.max(0.1, Math.min(1, stressedDepthFraction));

  const sizes = [500, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000];
  const points: ExecutionPoint[] = sizes.map((orderSizeUsd) => {
    const ammImpactRatio = computeConstantProductImpactRatio(orderSizeUsd, effectiveOneSideDepthUsd);
    const stressedImpactRatio = computeConstantProductImpactRatio(orderSizeUsd, stressedOneSideDepthUsd);
    const ammPriceImpactBps = ammImpactRatio * 10_000;
    const stressedClmmImpactBps = stressedImpactRatio * 10_000;
    const priorityFeeBps = (priorityFeeUsd / orderSizeUsd) * 10_000;
    const totalCostBps = ammPriceImpactBps + feeTierBps + priorityFeeBps;
    const stressedTotalCostBps = stressedClmmImpactBps + feeTierBps + priorityFeeBps;

    const riskTier: ExecutionPoint['riskTier'] =
      stressedTotalCostBps <= 50
        ? 'safe'
        : stressedTotalCostBps <= 150
          ? 'caution'
          : stressedTotalCostBps <= 400
            ? 'warning'
            : 'danger';

    return {
      orderSizeUsd,
      ammPriceImpactBps,
      stressedClmmImpactBps,
      dexFeeBps: feeTierBps,
      priorityFeeBps,
      totalCostBps,
      stressedTotalCostBps,
      expectedSlippageUsd: (orderSizeUsd * totalCostBps) / 10_000,
      stressedSlippageUsd: (orderSizeUsd * stressedTotalCostBps) / 10_000,
      riskTier,
    };
  });

  // Closed-form max order size so (impactBps + feeTierBps) <= maxSlippageBudgetBps
  const netImpactBudget = Math.max(0, (maxSlippageBudgetBps - feeTierBps) / 10_000);
  const clampedBudget = Math.min(0.95, netImpactBudget);
  const maxSafeOrderUsd =
    clampedBudget > 0 ? effectiveOneSideDepthUsd * (clampedBudget / (1 - clampedBudget)) : 0;
  const maxSafeOrderStressedUsd =
    clampedBudget > 0 ? stressedOneSideDepthUsd * (clampedBudget / (1 - clampedBudget)) : 0;

  return {
    reserveUsd: safeReserve,
    effectiveOneSideDepthUsd,
    stressedOneSideDepthUsd,
    feeTierBps,
    priorityFeeUsd,
    maxSlippageBudgetBps,
    maxSafeOrderUsd,
    maxSafeOrderStressedUsd,
    points,
  };
}

/**
 * Multi-factor Transparent Pool + Solana On-Chain Risk Audit.
 */
export function computePoolRisk(
  pool: PoolSummary,
  trades: PoolTrade[],
  mintAudit: SolanaMintAudit | null,
): PoolRiskAudit {
  const factors: RiskFactor[] = [];

  // 1. Liquidity Depth
  const tvl = pool.reserveUsd;
  if (tvl < 25_000) {
    factors.push({
      id: 'liquidity_depth',
      label: 'Pool Liquidity Depth',
      severity: 'critical',
      scoreImpact: 28,
      valueDisplay: `$${Math.round(tvl).toLocaleString()}`,
      explanation: 'Very thin liquidity (<$25k). Moderate orders incur severe AMM slippage and rug/manipulation vulnerability.',
    });
  } else if (tvl < 150_000) {
    factors.push({
      id: 'liquidity_depth',
      label: 'Pool Liquidity Depth',
      severity: 'high',
      scoreImpact: 18,
      valueDisplay: `$${Math.round(tvl).toLocaleString()}`,
      explanation: 'Shallow long-tail liquidity ($25k–$150k). Size orders strictly using the execution curve.',
    });
  } else if (tvl < 1_000_000) {
    factors.push({
      id: 'liquidity_depth',
      label: 'Pool Liquidity Depth',
      severity: 'medium',
      scoreImpact: 8,
      valueDisplay: `$${Math.round(tvl).toLocaleString()}`,
      explanation: 'Mid-tier Solana DEX liquidity. Suitable for retail/mid sizing; watch concentrated tick cliffs.',
    });
  } else {
    factors.push({
      id: 'liquidity_depth',
      label: 'Pool Liquidity Depth',
      severity: 'low',
      scoreImpact: 2,
      valueDisplay: `$${Math.round(tvl).toLocaleString()}`,
      explanation: 'Deep pool liquidity (>$1M TVL) supports larger execution sizes with lower slippage.',
    });
  }

  // 2. FDV / Liquidity Ratio
  const fdv = pool.fdvUsd ?? pool.marketCapUsd;
  if (fdv && tvl > 0) {
    const ratio = fdv / tvl;
    if (ratio > 100) {
      factors.push({
        id: 'fdv_liquidity_ratio',
        label: 'FDV / Liquidity Ratio',
        severity: 'high',
        scoreImpact: 18,
        valueDisplay: `${ratio.toFixed(1)}x`,
        explanation: 'Extreme valuation relative to on-chain liquidity (>100x). Unlock/whale exits can cascade price rapidly.',
      });
    } else if (ratio > 25) {
      factors.push({
        id: 'fdv_liquidity_ratio',
        label: 'FDV / Liquidity Ratio',
        severity: 'medium',
        scoreImpact: 10,
        valueDisplay: `${ratio.toFixed(1)}x`,
        explanation: 'Elevated FDV-to-TVL ratio (25x–100x). Exit liquidity is thin compared to headline market cap.',
      });
    } else {
      factors.push({
        id: 'fdv_liquidity_ratio',
        label: 'FDV / Liquidity Ratio',
        severity: 'low',
        scoreImpact: 3,
        valueDisplay: `${ratio.toFixed(1)}x`,
        explanation: 'Healthy balance between circulating/fully diluted valuation and pool depth.',
      });
    }
  }

  // 3. 24h Volatility / Price Swing
  const absChange = Math.abs(pool.priceChange24hPct);
  if (absChange > 45) {
    factors.push({
      id: 'volatility_24h',
      label: '24h Price Volatility',
      severity: 'high',
      scoreImpact: 16,
      valueDisplay: `${pool.priceChange24hPct >= 0 ? '+' : ''}${pool.priceChange24hPct.toFixed(1)}%`,
      explanation: 'Extreme 24h move (>45%). Tight CLMM ranges face immediate out-of-range risk and elevated IL.',
    });
  } else if (absChange > 18) {
    factors.push({
      id: 'volatility_24h',
      label: '24h Price Volatility',
      severity: 'medium',
      scoreImpact: 9,
      valueDisplay: `${pool.priceChange24hPct >= 0 ? '+' : ''}${pool.priceChange24hPct.toFixed(1)}%`,
      explanation: 'High 24h volatility (18%–45%). Use wider CLMM bands or active rebalancing rules.',
    });
  } else {
    factors.push({
      id: 'volatility_24h',
      label: '24h Price Volatility',
      severity: 'low',
      scoreImpact: 2,
      valueDisplay: `${pool.priceChange24hPct >= 0 ? '+' : ''}${pool.priceChange24hPct.toFixed(1)}%`,
      explanation: 'Contained 24h price volatility (<18%).',
    });
  }

  // 4. Solana On-Chain SPL Mint & Freeze Authority
  if (mintAudit && mintAudit.verifiedOnChain) {
    if (mintAudit.freezeAuthority) {
      factors.push({
        id: 'solana_freeze_authority',
        label: 'Solana Freeze Authority',
        severity: 'critical',
        scoreImpact: 24,
        valueDisplay: `ACTIVE (${mintAudit.freezeAuthority.slice(0, 6)}…)`,
        explanation: 'On-chain SPL freeze authority is still active! Token accounts can be frozen by the authority (honeypot risk).',
      });
    } else {
      factors.push({
        id: 'solana_freeze_authority',
        label: 'Solana Freeze Authority',
        severity: 'low',
        scoreImpact: 0,
        valueDisplay: 'Renounced (None)',
        explanation: 'Verified via Solana Mainnet RPC: freeze authority is permanently revoked.',
      });
    }

    if (mintAudit.mintAuthority) {
      factors.push({
        id: 'solana_mint_authority',
        label: 'Solana Mint Authority',
        severity: 'high',
        scoreImpact: 15,
        valueDisplay: `ACTIVE (${mintAudit.mintAuthority.slice(0, 6)}…)`,
        explanation: 'On-chain SPL mint authority is active — additional supply can be minted (expected for regulated RWAs/stablecoins, risky for unbacked tokens).',
      });
    } else {
      factors.push({
        id: 'solana_mint_authority',
        label: 'Solana Mint Authority',
        severity: 'low',
        scoreImpact: 0,
        valueDisplay: 'Renounced (Fixed Supply)',
        explanation: 'Verified via Solana Mainnet RPC: mint authority is null (no further dilution possible).',
      });
    }
  }

  // 5. Orderflow & Empirical Trade Structure (from real CoinGecko Pool Trades)
  let buyVolumeUsd = 0;
  let sellVolumeUsd = 0;
  let anomalousCount = 0;
  const sizes: number[] = [];
  const traders = new Set<string>();

  for (const t of trades) {
    if (t.kind === 'buy') buyVolumeUsd += t.volumeUsd;
    else sellVolumeUsd += t.volumeUsd;
    if (t.isAnomalous) anomalousCount += 1;
    if (t.volumeUsd > 0) sizes.push(t.volumeUsd);
    if (t.traderAddress) traders.add(t.traderAddress);
  }

  sizes.sort((a, b) => a - b);
  const totalVol = buyVolumeUsd + sellVolumeUsd;
  const buyRatioPct = totalVol > 0 ? (buyVolumeUsd / totalVol) * 100 : 50;
  const medianTradeUsd = sizes.length > 0 ? sizes[Math.floor(sizes.length / 2)] : 0;
  const p95TradeUsd = sizes.length > 0 ? sizes[Math.min(sizes.length - 1, Math.floor(sizes.length * 0.95))] : 0;
  const largestTradeUsd = sizes.length > 0 ? sizes[sizes.length - 1] : 0;

  if (anomalousCount > 0) {
    factors.push({
      id: 'anomalous_trades',
      label: 'Anomalous Swaps Detected',
      severity: anomalousCount >= 5 ? 'high' : 'medium',
      scoreImpact: Math.min(14, 4 + anomalousCount * 2),
      valueDisplay: `${anomalousCount} / ${trades.length} swaps`,
      explanation: 'CoinGecko trade feed flagged price/volume outlier swaps in recent pool history (possible MEV sandwich or thin-tick spike).',
    });
  }

  // Pool Age check
  if (pool.poolCreatedAt) {
    const ageDays = (Date.now() - new Date(pool.poolCreatedAt).getTime()) / (1000 * 3600 * 24);
    if (Number.isFinite(ageDays) && ageDays < 14) {
      factors.push({
        id: 'pool_age',
        label: 'Pool Maturity',
        severity: ageDays < 3 ? 'high' : 'medium',
        scoreImpact: ageDays < 3 ? 14 : 7,
        valueDisplay: `${Math.max(0, ageDays).toFixed(1)} days`,
        explanation: 'Newly deployed pool (<14 days). Limited price-discovery history increases tail risk.',
      });
    }
  }

  const rawScore = factors.reduce((acc, f) => acc + f.scoreImpact, 0);
  const overallScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  let grade: PoolRiskAudit['grade'];
  let label: PoolRiskAudit['label'];
  if (overallScore <= 18) {
    grade = 'A';
    label = 'Low Risk';
  } else if (overallScore <= 36) {
    grade = 'B';
    label = 'Moderate Risk';
  } else if (overallScore <= 55) {
    grade = 'C';
    label = 'Elevated Risk';
  } else if (overallScore <= 75) {
    grade = 'D';
    label = 'High Risk';
  } else {
    grade = 'F';
    label = 'Extreme Tail Risk';
  }

  return {
    overallScore,
    grade,
    label,
    factors,
    orderflow: {
      sampleTrades: trades.length,
      buyVolumeUsd,
      sellVolumeUsd,
      buyRatioPct,
      medianTradeUsd,
      p95TradeUsd,
      largestTradeUsd,
      uniqueTraders: traders.size,
      anomalousCount,
    },
  };
}

function computeEmaSeries(values: number[], period: number): number[] {
  const k = 2 / (Math.max(1, period) + 1);
  const out: number[] = new Array(values.length);
  out[0] = values[0];
  for (let i = 1; i < values.length; i++) {
    out[i] = values[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

function computeRsiSeries(values: number[], period: number): number[] {
  const n = Math.max(2, period);
  const out: number[] = new Array(values.length).fill(50);
  if (values.length <= n) return out;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= n; i++) {
    const delta = values[i] - values[i - 1];
    if (delta >= 0) avgGain += delta;
    else avgLoss += -delta;
  }
  avgGain /= n;
  avgLoss /= n;
  out[n] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = n + 1; i < values.length; i++) {
    const delta = values[i] - values[i - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (n - 1) + gain) / n;
    avgLoss = (avgLoss * (n - 1) + loss) / n;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

/**
 * Slippage-Aware, Survivorship-Honest DEX Strategy Backtester.
 * Runs strictly causally on real CoinGecko pool OHLCV candles, tracking Gross vs Net returns
 * after explicit DEX fee + size-dependent AMM price impact + Solana tx priority fee.
 */
export function runSlippageBacktest(
  pool: PoolSummary,
  rawCandles: OhlcvCandle[],
  params: BacktestParams,
): BacktestResult {
  const candles = [...rawCandles]
    .filter((c) => c.close > 0 && c.high > 0 && c.low > 0)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (candles.length < 15) {
    throw new Error('At least 15 OHLCV candles are required to run the strategy backtest.');
  }

  const closes = candles.map((c) => c.close);
  const fastEma = computeEmaSeries(closes, Math.max(2, params.fastPeriod));
  const slowEma = computeEmaSeries(closes, Math.max(params.fastPeriod + 1, params.slowPeriod));
  const rsi = computeRsiSeries(closes, Math.max(2, params.rsiPeriod));

  const initialCap = Math.max(100, params.initialCapitalUsd);
  const deployFrac = Math.max(0.05, Math.min(1, params.orderSizePct / 100));
  const feeRate = Math.max(0, params.feeTierBps) / 10_000;
  const oneSideDepth = Math.max(100, pool.reserveUsd * 0.5 * Math.max(0.1, Math.min(1, params.activeDepthRatio)));
  const priorityFeeUsd = Math.max(0, params.priorityFeeUsd);

  let grossCash = initialCap;
  let grossTokens = 0;
  let netCash = initialCap;
  let netTokens = 0;

  let inPosition = false;
  let entryTime = 0;
  let entryPrice = 0;
  let entrySizeNetUsd = 0;
  let entryFeeUsd = 0;
  let entrySlippageUsd = 0;
  let peakSinceEntry = 0;

  let totalFeesPaidUsd = 0;
  let totalSlippagePaidUsd = 0;

  const trades: BacktestTradeRecord[] = [];
  const series: BacktestEquityPoint[] = [];

  const buyHoldUnits = initialCap / closes[0];
  let peakNetEq = initialCap;
  let maxDrawdownNetPct = 0;

  const warmup = Math.max(
    params.strategy === 'ema_crossover'
      ? params.slowPeriod
      : params.strategy === 'rsi_mean_reversion'
        ? params.rsiPeriod + 1
        : params.breakoutWindow,
    5,
  );

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const price = c.close;

    let buySignal = false;
    let sellSignal = false;
    let exitReason = 'signal';

    if (i >= warmup) {
      if (params.strategy === 'ema_crossover') {
        buySignal = fastEma[i] > slowEma[i] && fastEma[i - 1] <= slowEma[i - 1];
        sellSignal = fastEma[i] < slowEma[i] && fastEma[i - 1] >= slowEma[i - 1];
        exitReason = 'EMA bearish cross';
      } else if (params.strategy === 'rsi_mean_reversion') {
        buySignal = rsi[i] <= params.rsiBuy;
        sellSignal = rsi[i] >= params.rsiSell;
        exitReason = `RSI >= ${params.rsiSell}`;
      } else {
        // Donchian breakout + trailing stop
        const winStart = Math.max(0, i - Math.max(2, params.breakoutWindow));
        let prevHigh = 0;
        for (let j = winStart; j < i; j++) {
          if (candles[j].high > prevHigh) prevHigh = candles[j].high;
        }
        buySignal = price > prevHigh;
        if (inPosition) {
          if (price > peakSinceEntry) peakSinceEntry = price;
          const stopLevel = peakSinceEntry * (1 - Math.max(1, params.trailingStopPct) / 100);
          if (price <= stopLevel) {
            sellSignal = true;
            exitReason = `Trailing stop (-${params.trailingStopPct}%)`;
          }
        }
      }
    }

    const isLastBar = i === candles.length - 1;

    if (!inPosition && buySignal && !isLastBar) {
      // Gross entry
      const grossAlloc = grossCash * deployFrac;
      grossCash -= grossAlloc;
      grossTokens += grossAlloc / price;

      // Net entry with explicit fee + AMM slippage + Solana priority fee
      const netAlloc = netCash * deployFrac;
      const impactRatio = computeConstantProductImpactRatio(netAlloc, oneSideDepth);
      const feeUsd = netAlloc * feeRate + priorityFeeUsd;
      const slippageUsd = netAlloc * impactRatio;
      const effectiveExecPrice = price * (1 + impactRatio);
      const netSpendAfterFee = Math.max(0, netAlloc - feeUsd);

      netCash -= netAlloc;
      netTokens += netSpendAfterFee / effectiveExecPrice;
      totalFeesPaidUsd += feeUsd;
      totalSlippagePaidUsd += slippageUsd;

      inPosition = true;
      entryTime = c.timestamp;
      entryPrice = price;
      entrySizeNetUsd = netAlloc;
      entryFeeUsd = feeUsd;
      entrySlippageUsd = slippageUsd;
      peakSinceEntry = price;
    } else if (inPosition && (sellSignal || isLastBar)) {
      const reason = isLastBar && !sellSignal ? 'End-of-window mark-to-market exit' : exitReason;

      // Gross exit
      const grossProceeds = grossTokens * price;
      grossCash += grossProceeds;
      grossTokens = 0;

      // Net exit with explicit fee + AMM slippage + Solana priority fee
      const rawExitValueUsd = netTokens * price;
      const impactRatio = computeConstantProductImpactRatio(rawExitValueUsd, oneSideDepth);
      const exitSlippageUsd = rawExitValueUsd * impactRatio;
      const afterImpactUsd = rawExitValueUsd - exitSlippageUsd;
      const exitFeeUsd = afterImpactUsd * feeRate + priorityFeeUsd;
      const netProceeds = Math.max(0, afterImpactUsd - exitFeeUsd);

      netCash += netProceeds;
      netTokens = 0;
      totalFeesPaidUsd += exitFeeUsd;
      totalSlippagePaidUsd += exitSlippageUsd;

      const grossReturnPct = ((price - entryPrice) / entryPrice) * 100;
      const netPnlUsd = netProceeds - entrySizeNetUsd;
      const netReturnPct = entrySizeNetUsd > 0 ? (netPnlUsd / entrySizeNetUsd) * 100 : 0;

      trades.push({
        id: trades.length + 1,
        entryTime,
        exitTime: c.timestamp,
        entryPrice,
        exitPrice: price,
        sizeUsd: entrySizeNetUsd,
        grossReturnPct,
        feeCostUsd: entryFeeUsd + exitFeeUsd,
        slippageCostUsd: entrySlippageUsd + exitSlippageUsd,
        netReturnPct,
        netPnlUsd,
        exitReason: reason,
      });

      inPosition = false;
    }

    const grossEq = grossCash + grossTokens * price;
    const netEq = netCash + netTokens * price;
    const buyHoldEq = buyHoldUnits * price;

    if (netEq > peakNetEq) peakNetEq = netEq;
    const dd = peakNetEq > 0 ? ((peakNetEq - netEq) / peakNetEq) * 100 : 0;
    if (dd > maxDrawdownNetPct) maxDrawdownNetPct = dd;

    series.push({
      timestamp: c.timestamp,
      price,
      grossEquityUsd: grossEq,
      netEquityUsd: netEq,
      buyHoldEquityUsd: buyHoldEq,
      inPosition,
    });
  }

  const finalGross = series[series.length - 1].grossEquityUsd;
  const finalNet = series[series.length - 1].netEquityUsd;
  const finalBuyHold = series[series.length - 1].buyHoldEquityUsd;

  const grossReturnPct = ((finalGross - initialCap) / initialCap) * 100;
  const netReturnPct = ((finalNet - initialCap) / initialCap) * 100;
  const buyHoldReturnPct = ((finalBuyHold - initialCap) / initialCap) * 100;
  const slippageAndFeeDragPct = grossReturnPct - netReturnPct;

  const wins = trades.filter((t) => t.netPnlUsd > 0);
  const losses = trades.filter((t) => t.netPnlUsd <= 0);
  const winRatePct = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
  const grossWinSum = wins.reduce((s, t) => s + t.netPnlUsd, 0);
  const grossLossSum = Math.abs(losses.reduce((s, t) => s + t.netPnlUsd, 0));
  const profitFactor = grossLossSum > 0 ? grossWinSum / grossLossSum : grossWinSum > 0 ? 99 : null;

  // Annualized Sharpe on net bar returns
  const barReturns: number[] = [];
  for (let i = 1; i < series.length; i++) {
    const prev = series[i - 1].netEquityUsd;
    if (prev > 0) barReturns.push((series[i].netEquityUsd - prev) / prev);
  }
  const avgBarSec =
    candles.length > 1
      ? Math.max(60, (candles[candles.length - 1].timestamp - candles[0].timestamp) / (candles.length - 1))
      : 3600;
  const barsPerYear = (365 * 24 * 3600) / avgBarSec;
  const meanRet = barReturns.length > 0 ? barReturns.reduce((a, b) => a + b, 0) / barReturns.length : 0;
  const variance =
    barReturns.length > 1
      ? barReturns.reduce((s, r) => s + (r - meanRet) ** 2, 0) / (barReturns.length - 1)
      : 0;
  const stdRet = Math.sqrt(variance);
  const sharpeNet = stdRet > 1e-12 ? (meanRet / stdRet) * Math.sqrt(barsPerYear) : 0;

  const durationHours = Math.max(
    1,
    (candles[candles.length - 1].timestamp - candles[0].timestamp) / 3600,
  );

  const assumptions = [
    `Execution Model: Strictly causal close-bar execution (zero lookahead). Each buy/sell pays ${params.feeTierBps} bps DEX fee + size-dependent AMM price impact Q/(R_eff + Q) + $${priorityFeeUsd.toFixed(2)} Solana priority fee.`,
    `Effective One-Side Depth: $${Math.round(oneSideDepth).toLocaleString()} (${(params.activeDepthRatio * 100).toFixed(0)}% of current half-reserve $${Math.round(pool.reserveUsd * 0.5).toLocaleString()}).`,
    'Survivorship-Bias Transparency: Works identically on declining or thin long-tail pools from CoinGecko historical pool OHLCV, exposing fee & slippage drag side-by-side.',
  ];

  return {
    params,
    candlesUsed: candles.length,
    durationHours,
    grossReturnPct,
    netReturnPct,
    buyHoldReturnPct,
    slippageAndFeeDragPct,
    totalFeesPaidUsd,
    totalSlippagePaidUsd,
    tradeCount: trades.length,
    winRatePct,
    profitFactor,
    maxDrawdownNetPct,
    sharpeNet,
    trades,
    series,
    assumptions,
  };
}

/**
 * Portfolio / Treasury Concentration (HHI) and Exit-Liquidity Stress Test
 */
export function summarizeWalletExitRisk(holdings: WalletTokenHolding[]): {
  totalValueUsd: number;
  hhiConcentration: number;
  largestHoldingPct: number;
  weightedExitCostBps: number;
  estimatedFullExitLossUsd: number;
  illiquidExposurePct: number;
} {
  const totalValueUsd = holdings.reduce((s, h) => s + Math.max(0, h.valueUsd), 0);
  if (totalValueUsd <= 0) {
    return {
      totalValueUsd: 0,
      hhiConcentration: 0,
      largestHoldingPct: 0,
      weightedExitCostBps: 0,
      estimatedFullExitLossUsd: 0,
      illiquidExposurePct: 0,
    };
  }

  let hhi = 0;
  let largestHoldingPct = 0;
  let weightedExitCostBps = 0;
  let estimatedFullExitLossUsd = 0;
  let illiquidValueUsd = 0;

  for (const h of holdings) {
    const pct = (h.valueUsd / totalValueUsd) * 100;
    h.allocationPct = pct;
    hhi += pct * pct;
    if (pct > largestHoldingPct) largestHoldingPct = pct;
    if (h.estimatedExitCostBps !== null) {
      weightedExitCostBps += (h.valueUsd / totalValueUsd) * h.estimatedExitCostBps;
    }
    if (h.estimatedExitLossUsd !== null) {
      estimatedFullExitLossUsd += h.estimatedExitLossUsd;
    }
    if (h.liquidityTier === 'illiquid' || h.liquidityTier === 'unpriced') {
      illiquidValueUsd += h.valueUsd;
    }
  }

  return {
    totalValueUsd,
    hhiConcentration: Math.round(hhi),
    largestHoldingPct,
    weightedExitCostBps,
    estimatedFullExitLossUsd,
    illiquidExposurePct: (illiquidValueUsd / totalValueUsd) * 100,
  };
}
