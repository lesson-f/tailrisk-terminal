export type DataTier = 'pro' | 'demo' | 'public';

export interface DataProvenance {
  source: 'CoinGecko Onchain API (Pro/Analyst)' | 'CoinGecko Onchain API (Public)' | 'CoinGecko Market API' | 'Solana Mainnet RPC';
  endpoint: string;
  fetchedAt: string;
  cached: boolean;
}

export interface TokenRef {
  address: string;
  symbol: string;
  name: string;
  priceUsd: number;
  imageUrl?: string;
}

export interface PoolSummary {
  id: string;
  address: string;
  name: string;
  dexId: string;
  dexName: string;
  baseToken: TokenRef;
  quoteToken: TokenRef;
  priceUsd: number;
  priceNative: number;
  reserveUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number;
  volume6hUsd: number;
  volume1hUsd: number;
  priceChange24hPct: number;
  priceChange1hPct: number;
  txns24h: {
    buys: number;
    sells: number;
    buyers: number | null;
    sellers: number | null;
  };
  poolCreatedAt: string | null;
  estimatedFeeBps: number;
}

export interface OhlcvCandle {
  timestamp: number; // Unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export interface PoolTrade {
  blockNumber: number;
  timestamp: string;
  txHash: string;
  traderAddress: string;
  kind: 'buy' | 'sell';
  fromTokenAddress: string;
  toTokenAddress: string;
  fromAmount: number;
  toAmount: number;
  priceUsd: number;
  volumeUsd: number;
  isAnomalous: boolean;
}

export interface SolanaMintAudit {
  mintAddress: string;
  verifiedOnChain: boolean;
  rpcEndpoint: string;
  programOwner: string | null;
  mintAuthority: string | null; // null => renounced (safer)
  freezeAuthority: string | null; // null => renounced (safer)
  decimals: number | null;
  supplyRaw: string | null;
  supplyUi: number | null;
  isInitialized: boolean | null;
  fetchedAt: string;
  error?: string;
}

export interface RiskFactor {
  id: string;
  label: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  scoreImpact: number; // 0..30 risk points
  valueDisplay: string;
  explanation: string;
}

export interface PoolRiskAudit {
  overallScore: number; // 0 (safest) .. 100 (highest risk)
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  label: 'Low Risk' | 'Moderate Risk' | 'Elevated Risk' | 'High Risk' | 'Extreme Tail Risk';
  factors: RiskFactor[];
  orderflow: {
    sampleTrades: number;
    buyVolumeUsd: number;
    sellVolumeUsd: number;
    buyRatioPct: number;
    medianTradeUsd: number;
    p95TradeUsd: number;
    largestTradeUsd: number;
    uniqueTraders: number;
    anomalousCount: number;
  };
}

export interface LPSimulationParams {
  depositUsd: number;
  mode: 'full_range' | 'clmm';
  rangeLowerPct: number; // e.g., -20 means 0.80 * P0
  rangeUpperPct: number; // e.g., +20 means 1.20 * P0
  feeTierBps: number; // e.g., 25 bps (0.25%)
  avgPoolConcentration: number; // competing LPs concentration multiplier (default 3.0 for CLMM, 1.0 for CPMM)
}

export interface LPTimePoint {
  timestamp: number;
  price: number;
  inRangeFraction: number;
  lpValueExFeesUsd: number;
  cumulativeFeesUsd: number;
  lpTotalValueUsd: number;
  hodl50ValueUsd: number;
  hodlBaseValueUsd: number;
  ilPct: number;
}

export interface LPSimulationResult {
  params: LPSimulationParams;
  entryPrice: number;
  exitPrice: number;
  priceLower: number;
  priceUpper: number;
  capitalEfficiency: number;
  effectiveFeeSharePct: number;
  durationHours: number;
  inRangePct: number;
  initialBaseTokens: number;
  initialQuoteUsd: number;
  finalBaseTokens: number;
  finalQuoteUsd: number;
  finalLpValueExFeesUsd: number;
  totalFeesEarnedUsd: number;
  finalLpTotalUsd: number;
  finalHodl50Usd: number;
  finalHodlBaseUsd: number;
  netPnlUsd: number;
  netPnlPct: number;
  netVsHodl50Usd: number;
  netVsHodl50Pct: number;
  impermanentLossUsd: number;
  impermanentLossPct: number;
  annualizedFeeAprPct: number;
  maxDrawdownPct: number;
  breakevenDays: number | null;
  assumptions: string[];
  series: LPTimePoint[];
}

export interface ExecutionPoint {
  orderSizeUsd: number;
  ammPriceImpactBps: number;
  stressedClmmImpactBps: number;
  dexFeeBps: number;
  priorityFeeBps: number;
  totalCostBps: number;
  stressedTotalCostBps: number;
  expectedSlippageUsd: number;
  stressedSlippageUsd: number;
  riskTier: 'safe' | 'caution' | 'warning' | 'danger';
}

export interface ExecutionCurveResult {
  reserveUsd: number;
  effectiveOneSideDepthUsd: number;
  stressedOneSideDepthUsd: number;
  feeTierBps: number;
  priorityFeeUsd: number;
  maxSlippageBudgetBps: number;
  maxSafeOrderUsd: number;
  maxSafeOrderStressedUsd: number;
  points: ExecutionPoint[];
}

export type BacktestStrategyId = 'ema_crossover' | 'rsi_mean_reversion' | 'breakout_trailing';

export interface BacktestParams {
  strategy: BacktestStrategyId;
  initialCapitalUsd: number;
  orderSizePct: number; // % of capital deployed per trade (e.g., 100)
  feeTierBps: number;
  activeDepthRatio: number; // fraction of reserve treated as active one-side depth (default 0.5)
  priorityFeeUsd: number;
  fastPeriod: number;
  slowPeriod: number;
  rsiPeriod: number;
  rsiBuy: number;
  rsiSell: number;
  breakoutWindow: number;
  trailingStopPct: number;
}

export interface BacktestTradeRecord {
  id: number;
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  sizeUsd: number;
  grossReturnPct: number;
  feeCostUsd: number;
  slippageCostUsd: number;
  netReturnPct: number;
  netPnlUsd: number;
  exitReason: string;
}

export interface BacktestEquityPoint {
  timestamp: number;
  price: number;
  grossEquityUsd: number;
  netEquityUsd: number;
  buyHoldEquityUsd: number;
  inPosition: boolean;
}

export interface BacktestResult {
  params: BacktestParams;
  candlesUsed: number;
  durationHours: number;
  grossReturnPct: number;
  netReturnPct: number;
  buyHoldReturnPct: number;
  slippageAndFeeDragPct: number;
  totalFeesPaidUsd: number;
  totalSlippagePaidUsd: number;
  tradeCount: number;
  winRatePct: number;
  profitFactor: number | null;
  maxDrawdownNetPct: number;
  sharpeNet: number;
  trades: BacktestTradeRecord[];
  series: BacktestEquityPoint[];
  assumptions: string[];
}

export interface WalletTokenHolding {
  mint: string;
  symbol: string;
  name: string;
  balanceUi: number;
  priceUsd: number | null;
  valueUsd: number;
  allocationPct: number;
  topPoolAddress: string | null;
  topPoolName: string | null;
  topPoolReserveUsd: number | null;
  estimatedExitCostBps: number | null;
  estimatedExitLossUsd: number | null;
  liquidityTier: 'liquid' | 'moderate' | 'illiquid' | 'unpriced';
}

export interface WalletRiskReport {
  walletAddress: string;
  solBalance: number;
  solPriceUsd: number;
  totalValueUsd: number;
  pricedTokenCount: number;
  unpricedTokenCount: number;
  hhiConcentration: number; // 0..10000 Herfindahl-Hirschman Index
  largestHoldingPct: number;
  weightedExitCostBps: number;
  estimatedFullExitLossUsd: number;
  illiquidExposurePct: number;
  holdings: WalletTokenHolding[];
  fetchedAt: string;
}
