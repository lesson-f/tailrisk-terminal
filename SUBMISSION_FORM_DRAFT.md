# Superteam Earn Submission Copy-Paste Draft

**Track:** Long Tail: Trading & Financial Markets with CoinGecko Data  
**Submission URL:** https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data

---

## Project Title
`TailRisk Terminal`

## One-Line Tagline
`Solana Long-Tail Liquidity, CLMM LP Stress-Test, Slippage-Aware Backtester & Treasury Exit-Risk Terminal powered by CoinGecko API.`

## Full Submission Description (Copy-Paste)
TailRisk Terminal helps Solana traders, liquidity providers, and DAO treasuries quantify hidden tail risks before sizing a trade or entering a pool — where every number is backed by live CoinGecko Onchain API data and Solana Mainnet RPC verification, with all fee, range, and slippage assumptions displayed transparently.

**What it does (4 live quantitative workflows):**
1. **CLMM & Full-Range LP Stress-Test + Cross-DEX Pool Comparator:** Replays real CoinGecko historical pool OHLCV candles through exact constant-product (x·y=k) and concentrated liquidity ([P_low, P_high]) equations, accruing fees strictly during in-range price overlap and comparing Net LP Equity vs. Ex-Fee LP vs. 50/50 HODL. Compares competing Raydium, Orca, Meteora, and PumpSwap pools for the same token in one click.
2. **Execution Slippage Curve & Live Solana Actions / Blink Pre-Trade Guard:** Computes baseline AMM and stressed CLMM price impact across $500–$250k order sizes, solves the closed-form Max Safe Order Size for a given slippage budget, audits 300 live on-chain swaps (orderflow split, P95 trade size, anomalous swaps), and exposes spec-compliant Solana Actions endpoints (`/actions.json`, `/api/actions/risk-check`) that warn or block high-slippage trades before routing to Jupiter.
3. **Survivorship-Honest, Slippage-Aware Strategy Backtester:** Evaluates causal EMA Crossover, RSI Mean-Reversion, and Donchian Breakout + Trailing Stop strategies on real Solana pool OHLCV (including declining/thin long-tail pools), plotting Paper Gross Equity vs. Net Executable Equity after DEX fees, size-dependent AMM price impact, and Solana priority fees — with 1-click JSON Audit Log export.
4. **Solana Wallet & DAO Treasury Exit-Liquidity Auditor:** Connects Phantom/Solflare or inspects any public Solana wallet/multisig via live Solana Mainnet RPC (`getBalance` + `getParsedTokenAccountsByOwner` for SPL Token and Token-2022), prices holdings in batch via CoinGecko Onchain API, and calculates HHI concentration, weighted exit slippage (bps), and estimated full-exit liquidation loss.

**How CoinGecko API is used (8 endpoints, zero-key public default + seamless Analyst/Pro `.env` upgrade):**
- `/simple/price` (SOL/USDC benchmark)
- `/onchain/networks/solana/trending_pools` & `/onchain/search/pools` (crypto + tokenized stocks/RWAs)
- `/onchain/networks/solana/pools/{address}` & `/tokens/{address}/pools` (TVL, FDV, cross-DEX comparator)
- `/onchain/networks/solana/pools/{address}/ohlcv/{timeframe}` (7D hourly & 90D daily LP + backtest candles)
- `/onchain/networks/solana/pools/{address}/trades` (300 live swaps orderflow & anomaly audit)
- `/onchain/simple/networks/solana/token_price/{addresses}` (batch SPL portfolio valuation)

**How Solana is used:**
- Live Solana Mainnet RPC `getAccountInfo` (`jsonParsed`) to audit SPL Mint Authority & Freeze Authority on every selected pool.
- Live wallet/treasury reader supporting both SPL Token & Token-2022 programs + Phantom/Solflare wallet connection.
- Spec-compliant Solana Actions / Dialect Blink endpoints (`/actions.json`, `GET/POST /api/actions/risk-check` with `X-Action-Version: 2.1.3` & `X-Blockchain-Ids` headers).

**Verification:** 9/9 quantitative math unit tests pass (`npm test`), strict TypeScript production build passes (`npm run build`), runs out-of-the-box with zero API key needed, and cleanly supports CoinGecko Analyst/Pro keys via `.env` (no keys committed).

---

## Optional X / Twitter Launch Post (Build-in-Public)
> Just shipped **TailRisk Terminal** for the @coingecko_api × @superteam Long Tail Hackathon (Trading & Financial Markets track) 🛠️📊
>
> Before sizing a Solana swap or entering a CLMM LP, see the real math:
> • Exact CLMM in-range fees vs. IL on real CoinGecko pool OHLCV
> • Stressed AMM price-impact curve + live Solana Blink pre-trade risk guard
> • Slippage-aware backtester exposing hidden fee/slippage drag
> • Live Solana RPC Mint/Freeze authority & treasury exit-liquidity audit
>
> Demo + open-source repo 👇
> Live: <YOUR_DEPLOYED_URL>
> Repo: <YOUR_GITHUB_REPO_URL>
